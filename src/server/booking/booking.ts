import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { getAppConfig } from "@/server/config/app-config";
import { localParts, zonedToUtc, parseHhMm, toHhMm } from "@/server/booking/time";

// ---------------------------------------------------------------------------
// Appointment booking (#50).
//
// The shop defines services (each with a duration) and weekly opening hours;
// the engine turns those into concrete bookable slots, skipping anything
// already taken, anything inside the notice period, and anything outside
// opening hours. Everything is stored as UTC instants and rendered in the
// business timezone (Settings → General).
// ---------------------------------------------------------------------------

/**
 * Per-service overrides. Any key left out inherits the shared setting, so a
 * service only carries what genuinely differs from the rest of the shop.
 */
export type ServiceRules = {
  slotMinutes?: number;
  bufferMin?: number;
  capacity?: number;
  leadHours?: number;
  horizonDays?: number;
};

export type BookingService = {
  id: string;
  name: string;
  durationMin: number;
  price: number;
  maxPerDay: number; // 0 = unlimited — cap on THIS service per day
  active: boolean;
  // e.g. "Home visit: Saturdays only, 2-hour slots, 24h notice" while the rest
  // of the shop runs Mon–Fri on 30-minute slots.
  useCustomHours: boolean;
  hours: DayHours[]; // 7 entries; only consulted when useCustomHours is true
  rules: ServiceRules;
  // Different services need different details — a home visit needs an address,
  // a consultation needs symptoms. "" = fall back to the shop-wide form.
  followUpFormId: string;
  // Per-service confirmation wording ("" = use the shop-wide one). A home visit
  // needs "we'll come to you"; an in-clinic visit needs "bring your documents".
  confirmation: string;
};

/** The settings actually in force for one service, after overrides. */
export type ResolvedRules = {
  hours: DayHours[];
  slotMinutes: number;
  bufferMin: number;
  capacity: number;
  leadHours: number;
  horizonDays: number;
};

export type DayHours = { day: number; closed: boolean; open: string; close: string };

export type BookingConfig = {
  active: boolean;
  trigger: string;
  matchMode: "contains" | "exact" | "starts";
  intro: string;
  confirmation: string;
  services: BookingService[];
  hours: DayHours[]; // always 7 entries, index = weekday (0 = Sunday)
  slotMinutes: number;
  leadHours: number; // minimum notice before the first bookable slot
  horizonDays: number; // how far ahead customers may book
  reminderHours: number; // 0 = no reminder
  bufferMin: number; // gap kept clear either side of an appointment
  capacity: number; // how many bookings may share one time (chairs/staff)
  maxPerDay: number; // 0 = unlimited — cap across ALL services per day
  blackoutDates: string[]; // "YYYY-MM-DD" in the business timezone — holidays
  currency: string;
  // Chat form (#49) to run right after a booking is confirmed, to collect
  // whatever the appointment itself doesn't capture (name, address, notes).
  followUpFormId: string;
};

export type Appointment = {
  id: string;
  phone: string;
  serviceId: string;
  serviceName: string;
  startsAt: string; // ISO, UTC
  endsAt: string;
  durationMin: number;
  status: "booked" | "cancelled" | "completed";
  reminderSent: boolean;
  createdAt: string;
};

const DEFAULT_HOURS: DayHours[] = Array.from({ length: 7 }, (_, day) => ({
  day,
  closed: day === 0, // Sunday closed by default
  open: "09:00",
  close: "17:00",
}));

export const DEFAULT_BOOKING: BookingConfig = {
  active: false, // opt-in: nothing happens until the shop sets it up
  trigger: "book",
  matchMode: "contains",
  intro: "Let's get you booked in 👇",
  confirmation: "You're booked! We'll send a reminder before your appointment.",
  services: [],
  hours: DEFAULT_HOURS,
  slotMinutes: 30,
  leadHours: 2,
  horizonDays: 14,
  reminderHours: 24,
  bufferMin: 0,
  capacity: 1,
  maxPerDay: 0,
  blackoutDates: [],
  currency: "Rs.",
  followUpFormId: "",
};

const MAX_SERVICES = 20;

function normalizeHours(raw: unknown): DayHours[] {
  const list = Array.isArray(raw) ? raw : [];
  return DEFAULT_HOURS.map((fallback) => {
    const found = list.find((h) => Number((h as DayHours)?.day) === fallback.day) as
      DayHours | undefined;
    if (!found) return { ...fallback };
    const open = parseHhMm(found.open) !== null ? found.open : fallback.open;
    const close = parseHhMm(found.close) !== null ? found.close : fallback.close;
    // A close-before-open window would silently produce zero slots; fall back.
    const valid = (parseHhMm(close) as number) > (parseHhMm(open) as number);
    return {
      day: fallback.day,
      closed: found.closed === true,
      open: valid ? open : fallback.open,
      close: valid ? close : fallback.close,
    };
  });
}

/** Keep only the overrides that are present AND in range — absent = inherit. */
function normalizeRules(raw: unknown): ServiceRules {
  const r = (raw || {}) as Record<string, unknown>;
  const out: ServiceRules = {};
  const put = (key: keyof ServiceRules, min: number, max: number) => {
    const v = r[key];
    if (v === undefined || v === null || v === "") return; // inherit
    const n = Number(v);
    if (!Number.isFinite(n)) return;
    out[key] = Math.min(Math.max(Math.round(n), min), max);
  };
  put("slotMinutes", 5, 240);
  put("bufferMin", 0, 240);
  put("capacity", 1, 50);
  put("leadHours", 0, 720);
  put("horizonDays", 1, 90);
  return out;
}

function normalizeServices(raw: unknown): BookingService[] {
  if (!Array.isArray(raw)) return [];
  const out: BookingService[] = [];
  const used = new Set<string>();
  for (const s of raw.slice(0, MAX_SERVICES)) {
    const rec = (s || {}) as Partial<BookingService>;
    const name = String(rec.name ?? "")
      .trim()
      .slice(0, 60);
    if (!name) continue;
    let id = String(rec.id ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 24);
    if (!id) id = `s${out.length + 1}`;
    while (used.has(id)) id = `${id}_${out.length + 1}`;
    used.add(id);
    const duration = Number(rec.durationMin);
    const price = Number(rec.price);
    const cap = Number(rec.maxPerDay);
    out.push({
      id,
      name,
      durationMin:
        Number.isFinite(duration) && duration > 0 ? Math.min(Math.round(duration), 8 * 60) : 30,
      price: Number.isFinite(price) && price >= 0 ? Math.round(price * 100) / 100 : 0,
      maxPerDay: Number.isFinite(cap) && cap > 0 ? Math.min(Math.round(cap), 200) : 0,
      active: rec.active !== false,
      useCustomHours: rec.useCustomHours === true,
      hours: normalizeHours(rec.hours),
      rules: normalizeRules(rec.rules),
      followUpFormId: String(rec.followUpFormId || "")
        .trim()
        .slice(0, 40),
      confirmation: String(rec.confirmation || "")
        .trim()
        .slice(0, 600),
    });
  }
  return out;
}

function docToConfig(d: Record<string, unknown> | null): BookingConfig {
  if (!d) return { ...DEFAULT_BOOKING, hours: DEFAULT_HOURS.map((h) => ({ ...h })) };
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), min), max) : fallback;
  };
  return {
    active: d.active === true,
    trigger: String(d.trigger || DEFAULT_BOOKING.trigger)
      .toLowerCase()
      .slice(0, 40),
    matchMode: (["contains", "exact", "starts"] as const).includes(d.matchMode as never)
      ? (d.matchMode as BookingConfig["matchMode"])
      : "contains",
    intro: String(d.intro ?? DEFAULT_BOOKING.intro).slice(0, 600),
    confirmation: String(d.confirmation ?? DEFAULT_BOOKING.confirmation).slice(0, 600),
    services: normalizeServices(d.services),
    hours: normalizeHours(d.hours),
    slotMinutes: num(d.slotMinutes, 30, 5, 240),
    leadHours: num(d.leadHours, 2, 0, 720),
    horizonDays: num(d.horizonDays, 14, 1, 90),
    reminderHours: num(d.reminderHours, 24, 0, 168),
    bufferMin: num(d.bufferMin, 0, 0, 240),
    capacity: num(d.capacity, 1, 1, 50),
    maxPerDay: num(d.maxPerDay, 0, 0, 500),
    blackoutDates: [
      ...new Set(
        (Array.isArray(d.blackoutDates) ? d.blackoutDates : [])
          .map((s) => String(s || "").trim())
          .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)),
      ),
    ]
      .sort()
      .slice(0, 200),
    currency: String(d.currency || "Rs.").slice(0, 8),
    followUpFormId: String(d.followUpFormId || "")
      .trim()
      .slice(0, 40),
  };
}

/** "YYYY-MM-DD" for an instant, in the business timezone. */
const isoDate = (p: { year: number; month: number; day: number }) =>
  `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;

export async function getBooking(): Promise<BookingConfig> {
  const db = await getDb();
  return docToConfig(await db.collection("wa_config").findOne({ _id: "booking" as never }));
}

export async function saveBooking(input: Partial<BookingConfig>): Promise<BookingConfig> {
  const current = await getBooking();
  const merged = docToConfig({ ...current, ...input } as Record<string, unknown>);
  const db = await getDb();
  await db
    .collection("wa_config")
    .updateOne(
      { _id: "booking" as never },
      { $set: { ...merged, updatedAt: new Date().toISOString() } },
      { upsert: true },
    );
  return merged;
}

export const findService = (cfg: BookingConfig, id: string) =>
  cfg.services.find((s) => s.id === id && s.active) || null;

/**
 * Fold a service's overrides over the shop-wide defaults. Everything that
 * generates or validates slots goes through this, so "shared" and "custom"
 * services can never drift apart in behaviour.
 */
export function resolveForService(cfg: BookingConfig, service: BookingService): ResolvedRules {
  const r = service.rules || {};
  return {
    hours: service.useCustomHours && service.hours?.length === 7 ? service.hours : cfg.hours,
    slotMinutes: r.slotMinutes ?? cfg.slotMinutes,
    bufferMin: r.bufferMin ?? cfg.bufferMin,
    capacity: r.capacity ?? cfg.capacity,
    leadHours: r.leadHours ?? cfg.leadHours,
    horizonDays: r.horizonDays ?? cfg.horizonDays,
  };
}

/** Does this message start the booking flow? */
export function matchesBookingTrigger(text: string, cfg: BookingConfig): boolean {
  if (!cfg.active || !cfg.trigger || cfg.services.filter((s) => s.active).length === 0)
    return false;
  const t = text.trim().toLowerCase();
  if (!t) return false;
  return cfg.matchMode === "exact"
    ? t === cfg.trigger
    : cfg.matchMode === "starts"
      ? t.startsWith(cfg.trigger)
      : t.includes(cfg.trigger);
}

// ---- slots ----------------------------------------------------------------

type DayCount = { total: number; byService: Record<string, number> };

/**
 * Booked appointments per LOCAL day, so daily caps ("max 8 a day", "max 3
 * haircuts a day") can be enforced. Keyed by "YYYY-MM-DD" in the business zone.
 */
async function bookedPerDay(
  fromMs: number,
  toMs: number,
  tz: string,
): Promise<Map<string, DayCount>> {
  const db = await getDb();
  const rows = await db
    .collection("wa_appointments")
    .find(
      {
        status: "booked",
        startsAt: { $gte: new Date(fromMs).toISOString(), $lte: new Date(toMs).toISOString() },
      },
      { projection: { startsAt: 1, serviceId: 1 } },
    )
    .toArray();

  const map = new Map<string, DayCount>();
  for (const r of rows) {
    const key = isoDate(localParts(new Date(r.startsAt as string).getTime(), tz));
    const entry = map.get(key) || { total: 0, byService: {} };
    entry.total += 1;
    const sid = (r.serviceId as string) || "";
    entry.byService[sid] = (entry.byService[sid] || 0) + 1;
    map.set(key, entry);
  }
  return map;
}

/** Has this local day already hit either daily cap? */
function dayIsFull(
  counts: DayCount | undefined,
  cfg: BookingConfig,
  service: BookingService,
): boolean {
  if (!counts) return false;
  if (cfg.maxPerDay > 0 && counts.total >= cfg.maxPerDay) return true;
  if (service.maxPerDay > 0 && (counts.byService[service.id] || 0) >= service.maxPerDay)
    return true;
  return false;
}

/** Appointments that could overlap the window, as [start, end) ms pairs. */
async function busyRanges(fromMs: number, toMs: number): Promise<[number, number][]> {
  const db = await getDb();
  const rows = await db
    .collection("wa_appointments")
    .find({
      status: "booked",
      startsAt: { $lt: new Date(toMs).toISOString() },
      endsAt: { $gt: new Date(fromMs).toISOString() },
    })
    .toArray();
  return rows.map((r) => [
    new Date(r.startsAt as string).getTime(),
    new Date(r.endsAt as string).getTime(),
  ]);
}

/**
 * Concrete bookable start times for a service, soonest first.
 * Honours opening hours, slot granularity, the notice period, the booking
 * horizon and anything already booked.
 */
/**
 * Walk the horizon day by day and collect bookable start times.
 *
 * `onlyDate` restricts the scan to one local day; `perDay` caps how many times
 * are kept per day; `maxDays` stops once that many days have something free.
 * Everything else (availableSlots / availableDays / slotsOnDay) is a thin view
 * over this, so they can never disagree about what's bookable.
 */
async function scanSlots(
  cfg: BookingConfig,
  service: BookingService,
  now: number,
  opts: { onlyDate?: string; perDay?: number; maxDays?: number; total?: number } = {},
): Promise<Map<string, number[]>> {
  const tz = (await getAppConfig()).timezone || "UTC";
  const rules = resolveForService(cfg, service);
  const earliest = now + rules.leadHours * 3_600_000;
  const horizonEnd = now + rules.horizonDays * 86_400_000;
  const buffer = rules.bufferMin * 60_000;
  const busy = await busyRanges(earliest - buffer, horizonEnd + buffer);
  const perDayCounts = await bookedPerDay(now - 86_400_000, horizonEnd + 86_400_000, tz);
  const blackout = new Set(cfg.blackoutDates);

  const byDay = new Map<string, number[]>();
  let total = 0;

  for (let dayOffset = 0; dayOffset <= rules.horizonDays; dayOffset++) {
    if (opts.maxDays && byDay.size >= opts.maxDays) break;
    if (opts.total && total >= opts.total) break;

    const p = localParts(now + dayOffset * 86_400_000, tz);
    const dayKey = isoDate(p);
    if (opts.onlyDate && dayKey !== opts.onlyDate) continue;
    if (blackout.has(dayKey)) continue;
    if (dayIsFull(perDayCounts.get(dayKey), cfg, service)) continue;

    const hours = rules.hours[p.weekday];
    if (!hours || hours.closed) continue;
    const openMin = parseHhMm(hours.open);
    const closeMin = parseHhMm(hours.close);
    if (openMin === null || closeMin === null) continue;

    const found: number[] = [];
    for (let m = openMin; m + service.durationMin <= closeMin; m += rules.slotMinutes) {
      if (opts.perDay && found.length >= opts.perDay) break;
      const start = zonedToUtc(p.year, p.month, p.day, Math.floor(m / 60), m % 60, tz);
      const end = start + service.durationMin * 60_000;
      if (start < earliest || start > horizonEnd) continue;
      // Capacity = how many bookings may share the time (chairs, staff). The
      // buffer widens each existing booking so back-to-backs keep a gap.
      const overlapping = busy.filter(
        ([bs, be]) => start < be + buffer && end + buffer > bs,
      ).length;
      if (overlapping >= rules.capacity) continue;
      found.push(start);
      total++;
      if (opts.total && total >= opts.total) break;
    }
    if (found.length > 0) byDay.set(dayKey, found);
    if (opts.onlyDate) break;
  }
  return byDay;
}

/** Days that have at least one free time, soonest first. */
export async function availableDays(
  cfg: BookingConfig,
  service: BookingService,
  limit = 10,
  now = Date.now(),
): Promise<{ date: string; count: number; firstMs: number }[]> {
  const byDay = await scanSlots(cfg, service, now, { maxDays: limit });
  return [...byDay.entries()]
    .map(([date, slots]) => ({ date, count: slots.length, firstMs: slots[0] }))
    .slice(0, limit);
}

/** Free times on one local day ("YYYY-MM-DD"). */
export async function slotsOnDay(
  cfg: BookingConfig,
  service: BookingService,
  date: string,
  limit = 10,
  now = Date.now(),
): Promise<number[]> {
  const byDay = await scanSlots(cfg, service, now, { onlyDate: date, perDay: limit });
  return byDay.get(date) || [];
}

export async function availableSlots(
  cfg: BookingConfig,
  service: BookingService,
  limit = 10,
  now = Date.now(),
): Promise<number[]> {
  const tz = (await getAppConfig()).timezone || "UTC";
  // Hours and timing rules may be overridden per service.
  const rules = resolveForService(cfg, service);
  const earliest = now + rules.leadHours * 3_600_000;
  const horizonEnd = now + rules.horizonDays * 86_400_000;
  const buffer = rules.bufferMin * 60_000;
  const busy = await busyRanges(earliest - buffer, horizonEnd + buffer);
  const perDay = await bookedPerDay(now - 86_400_000, horizonEnd + 86_400_000, tz);
  const blackout = new Set(cfg.blackoutDates);
  const out: number[] = [];

  for (let dayOffset = 0; dayOffset <= rules.horizonDays && out.length < limit; dayOffset++) {
    const dayAnchor = now + dayOffset * 86_400_000;
    const p = localParts(dayAnchor, tz);
    const dayKey = isoDate(p);
    if (blackout.has(dayKey)) continue; // holiday / day off (always shop-wide)
    // Daily caps take out the whole day, not just one slot.
    if (dayIsFull(perDay.get(dayKey), cfg, service)) continue;
    const hours = rules.hours[p.weekday];
    if (!hours || hours.closed) continue;

    const openMin = parseHhMm(hours.open);
    const closeMin = parseHhMm(hours.close);
    if (openMin === null || closeMin === null) continue;

    for (let m = openMin; m + service.durationMin <= closeMin; m += rules.slotMinutes) {
      const start = zonedToUtc(p.year, p.month, p.day, Math.floor(m / 60), m % 60, tz);
      const end = start + service.durationMin * 60_000;
      if (start < earliest || start > horizonEnd) continue;
      // Capacity = how many bookings may share the time (chairs, staff). The
      // buffer widens each existing booking so back-to-backs keep a gap.
      const overlapping = busy.filter(
        ([bs, be]) => start < be + buffer && end + buffer > bs,
      ).length;
      if (overlapping >= rules.capacity) continue;
      out.push(start);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/**
 * True when the slot still has room — re-checked at booking time.
 * Pass the service so its own buffer/capacity overrides apply.
 */
export async function isSlotFree(
  startMs: number,
  durationMin: number,
  cfg?: BookingConfig,
  service?: BookingService,
): Promise<boolean> {
  const c = cfg || (await getBooking());
  const rules = service
    ? resolveForService(c, service)
    : { bufferMin: c.bufferMin, capacity: c.capacity };
  const buffer = rules.bufferMin * 60_000;
  const end = startMs + durationMin * 60_000;
  const busy = await busyRanges(startMs - buffer, end + buffer);
  const overlapping = busy.filter(([bs, be]) => startMs < be + buffer && end + buffer > bs).length;
  return overlapping < rules.capacity;
}

// ---- appointments ---------------------------------------------------------

function docToAppointment(d: Record<string, unknown>): Appointment {
  return {
    id: String(d._id),
    phone: (d.phone as string) || "",
    serviceId: (d.serviceId as string) || "",
    serviceName: (d.serviceName as string) || "",
    startsAt: (d.startsAt as string) || "",
    endsAt: (d.endsAt as string) || "",
    durationMin: typeof d.durationMin === "number" ? d.durationMin : 0,
    status: (["booked", "cancelled", "completed"] as const).includes(d.status as never)
      ? (d.status as Appointment["status"])
      : "booked",
    reminderSent: d.reminderSent === true,
    createdAt: (d.createdAt as string) || "",
  };
}

/**
 * Book a slot. Re-checks availability first, so two customers racing for the
 * last slot can't both win.
 */
export async function createAppointment(
  phone: string,
  service: BookingService,
  startMs: number,
  cfg?: BookingConfig,
): Promise<string | Appointment> {
  if (!Number.isFinite(startMs)) return "That time is no longer available";
  const conf = cfg || (await getBooking());

  // Re-check the daily caps here too: the customer may be tapping a slot from a
  // list that was built before the day filled up.
  if (conf.maxPerDay > 0 || service.maxPerDay > 0) {
    const tz = (await getAppConfig()).timezone || "UTC";
    const dayKey = isoDate(localParts(startMs, tz));
    const perDay = await bookedPerDay(startMs - 86_400_000, startMs + 86_400_000, tz);
    if (dayIsFull(perDay.get(dayKey), conf, service)) return "day-full";
  }

  if (!(await isSlotFree(startMs, service.durationMin, conf, service))) return "taken";
  return createAppointmentDirect(phone, service, startMs);
}

/**
 * Insert with NO availability checks — for callers that have already decided,
 * i.e. an agent booking manually and knowingly overriding a clash.
 */
export async function createAppointmentDirect(
  phone: string,
  service: BookingService,
  startMs: number,
): Promise<string | Appointment> {
  if (!Number.isFinite(startMs)) return "Invalid time";
  const db = await getDb();
  const doc = {
    phone,
    serviceId: service.id,
    serviceName: service.name,
    startsAt: new Date(startMs).toISOString(),
    endsAt: new Date(startMs + service.durationMin * 60_000).toISOString(),
    durationMin: service.durationMin,
    status: "booked" as const,
    reminderSent: false,
    createdAt: new Date().toISOString(),
  };
  const r = await db.collection("wa_appointments").insertOne(doc);
  return docToAppointment({ _id: r.insertedId, ...doc });
}

export type AppointmentQuery = { status?: string; phone?: string; upcoming?: boolean };

export async function listAppointments(q: AppointmentQuery = {}): Promise<Appointment[]> {
  const db = await getDb();
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.phone) filter.phone = q.phone;
  if (q.upcoming) filter.startsAt = { $gte: new Date().toISOString() };
  const rows = await db
    .collection("wa_appointments")
    .find(filter)
    .sort({ startsAt: 1 })
    .limit(300)
    .toArray();
  return rows.map(docToAppointment);
}

export async function setAppointmentStatus(
  id: string,
  status: Appointment["status"],
): Promise<string | Appointment> {
  if (!ObjectId.isValid(id)) return "Invalid appointment";
  const db = await getDb();
  const r = await db
    .collection("wa_appointments")
    .findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: { status, updatedAt: new Date().toISOString() } },
      { returnDocument: "after" },
    );
  if (!r) return "Appointment not found";
  return docToAppointment(r as Record<string, unknown>);
}

export { toHhMm };
