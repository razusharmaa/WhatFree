import { getDb } from "@/server/db/mongo";
import { getAppConfig } from "@/server/config/app-config";
import { sendPlainText } from "@/server/whatsapp/client";
import {
  sendInteractive,
  buttonsPayload,
  listPayload,
  MAX_BUTTONS,
  MAX_ROWS,
} from "@/server/whatsapp/send";
import {
  getBooking,
  findService,
  availableSlots,
  availableDays,
  slotsOnDay,
  createAppointment,
  createAppointmentDirect,
  isSlotFree,
  listAppointments,
  resolveForService,
  type BookingConfig,
  type BookingService,
} from "@/server/booking/booking";
import { formatSlot } from "@/server/booking/time";
import { getForm } from "@/server/forms/forms";
import { startForm } from "@/server/forms/form-engine";

// ---------------------------------------------------------------------------
// The booking conversation (#50).
//
//   "book"            → pick a service   (buttons ≤3, else a list)
//   bk:svc:<id>       → pick a time      (next free slots as a list)
//   bk:slot:<id>:<ms> → appointment created + confirmation
//
// State lives entirely in the tapped ids, so there's no session to expire or
// get stuck in — every message carries everything the next step needs.
// ---------------------------------------------------------------------------

export const BOOKING_PREFIX = "bk:";

const money = (n: number, currency: string) =>
  n > 0 ? ` · ${currency} ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "";

/** Log an outbound plain-text bot message into the chat. */
async function sendAndLog(phone: string, text: string) {
  const r = await sendPlainText(phone, text).catch(() => ({ ok: false, wamid: "" }));
  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone,
    name: "",
    direction: "out",
    by: "bot",
    author: "Booking",
    type: "text",
    mediaId: "",
    text,
    wamid: r.wamid || "",
    status: r.ok ? "sent" : "failed",
    statusRank: r.ok ? 1 : 4,
    createdAt: new Date().toISOString(),
  });
}

async function logNote(phone: string, text: string) {
  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone,
    name: "",
    direction: "out",
    by: "bot",
    type: "note",
    author: "Booking",
    mediaId: "",
    text,
    wamid: "",
    createdAt: new Date().toISOString(),
  });
}

// ---- message content ------------------------------------------------------
// Built once, used by BOTH the live bot and the admin preview, so what the
// preview shows can never drift from what a customer actually receives.

const serviceListBody = (cfg: BookingConfig) => cfg.intro || "What would you like to book?";

function serviceChoices(cfg: BookingConfig) {
  return cfg.services
    .filter((s) => s.active)
    .map((s) => ({
      id: `${BOOKING_PREFIX}svc:${s.id}`,
      title: s.name,
      description: `${s.durationMin} min${money(s.price, cfg.currency)}`,
    }));
}

const dayListBody = (service: BookingService) => `*${service.name}* — which day suits you?`;

const slotListBody = (service: BookingService, day?: string) =>
  day
    ? `*${service.name}* — ${day}. Pick a time:`
    : `*${service.name}* — pick a time that suits you:`;

/** "Today" / "Tomorrow" / "Mon 28 Jul" — friendlier than a bare date. */
function dayTitle(ms: number, tz: string, now = Date.now()): string {
  const day = (t: number) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(t));
  const target = day(ms);
  if (target === day(now)) return "Today";
  if (target === day(now + 86_400_000)) return "Tomorrow";
  return formatDay(ms, tz);
}

const formatDay = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(ms));

function dayChoices(
  service: BookingService,
  days: { date: string; count: number; firstMs: number }[],
  tz: string,
) {
  return days.map((d) => ({
    id: `${BOOKING_PREFIX}day:${service.id}:${d.date}`,
    title: dayTitle(d.firstMs, tz),
    description: `${d.count} time${d.count === 1 ? "" : "s"} free`,
  }));
}

function slotChoices(cfg: BookingConfig, service: BookingService, slots: number[], tz: string) {
  return slots.map((ms) => ({
    id: `${BOOKING_PREFIX}slot:${service.id}:${ms}`,
    title: formatSlot(ms, tz),
    description: `${service.durationMin} min${money(service.price, cfg.currency)}`,
  }));
}

const noSlotsBody = (service: BookingService, horizonDays: number) =>
  `😔 Sorry, there's nothing free for *${service.name}* in the next ${horizonDays} days. Reply here and we'll sort something out.`;

/** The service's own confirmation wins; otherwise the shop-wide one. */
const confirmedBody = (cfg: BookingConfig, service: BookingService, when: string) =>
  `✅ *${service.name}* booked for *${when}*.\n${service.confirmation || cfg.confirmation || ""}`.trim();

/** Step 1 — offer the services (or skip straight to times when there's only one). */
export async function startBooking(phone: string, cfg: BookingConfig): Promise<void> {
  const services = cfg.services.filter((s) => s.active);
  if (services.length === 0) return;
  if (services.length === 1) {
    await offerSlots(phone, cfg, services[0]);
    return;
  }

  const choices = serviceChoices(cfg);
  const body = serviceListBody(cfg);
  const payload =
    services.length <= MAX_BUTTONS
      ? buttonsPayload(phone, body, choices)
      : listPayload(phone, body, choices, { button: "Choose", sectionTitle: "Services" });
  await sendInteractive(phone, payload, body, {
    author: "Booking",
    ...(services.length <= MAX_BUTTONS ? { buttons: services.map((s) => s.name) } : {}),
  });
}

/**
 * Step 2 — pick a DAY first.
 *
 * WhatsApp lists cap at 10 rows, and a single 9–5 day already yields ~16 slots.
 * Offering raw times would therefore only ever show today, hiding the rest of
 * the booking horizon. Days first means the whole horizon is reachable in two
 * taps.
 */
export async function offerSlots(
  phone: string,
  cfg: BookingConfig,
  service: BookingService,
): Promise<void> {
  const tz = (await getAppConfig()).timezone || "UTC";
  const days = await availableDays(cfg, service, MAX_ROWS);
  if (days.length === 0) {
    // Quote the service's own horizon — it may differ from the shop default.
    const { horizonDays } = resolveForService(cfg, service);
    await sendAndLog(phone, noSlotsBody(service, horizonDays));
    return;
  }

  // One free day left? Skip a pointless tap and show its times directly.
  if (days.length === 1) {
    await offerTimesOnDay(phone, cfg, service, days[0].date);
    return;
  }

  const body = dayListBody(service);
  await sendInteractive(
    phone,
    listPayload(phone, body, dayChoices(service, days, tz), {
      button: "Pick a day",
      sectionTitle: "Available days",
    }),
    body,
    { author: "Booking" },
  );
}

/** Step 3 — the free times on the chosen day. */
export async function offerTimesOnDay(
  phone: string,
  cfg: BookingConfig,
  service: BookingService,
  date: string,
): Promise<void> {
  const tz = (await getAppConfig()).timezone || "UTC";
  const slots = await slotsOnDay(cfg, service, date, MAX_ROWS);
  if (slots.length === 0) {
    await sendAndLog(
      phone,
      `😔 That day just filled up. Here's what's still free for *${service.name}*:`,
    );
    await offerSlots(phone, cfg, service);
    return;
  }
  const body = slotListBody(service, formatDay(slots[0], tz));
  await sendInteractive(
    phone,
    listPayload(phone, body, slotChoices(cfg, service, slots, tz), {
      button: "Pick a time",
      sectionTitle: "Available times",
    }),
    body,
    { author: "Booking" },
  );
}

// ---- admin preview --------------------------------------------------------

export type PreviewStep =
  | { who: "customer"; text: string; tapped?: boolean }
  | { who: "bot"; text: string; choices?: string[]; as?: "buttons" | "list" };

/**
 * Replay the whole conversation without sending anything — powers the
 * "how booking starts" preview in Admin → Booking. Uses the real slot
 * computation, so if the schedule is misconfigured the preview shows exactly
 * the dead end a customer would hit.
 */
export async function previewConversation(cfg: BookingConfig): Promise<{
  ready: boolean;
  reason: string;
  steps: PreviewStep[];
}> {
  const services = cfg.services.filter((s) => s.active && s.name.trim());
  if (!cfg.trigger.trim()) return { ready: false, reason: "No trigger word set yet.", steps: [] };
  if (services.length === 0) return { ready: false, reason: "No active services yet.", steps: [] };

  const tz = (await getAppConfig()).timezone || "UTC";
  const steps: PreviewStep[] = [{ who: "customer", text: cfg.trigger }];

  // With one service the bot skips the menu and goes straight to times.
  const service = services[0];
  if (services.length > 1) {
    const choices = serviceChoices(cfg);
    steps.push({
      who: "bot",
      text: serviceListBody(cfg),
      choices: choices.map((c) => c.title),
      as: services.length <= MAX_BUTTONS ? "buttons" : "list",
    });
    steps.push({ who: "customer", text: service.name, tapped: true });
  }

  const days = await availableDays(cfg, service, MAX_ROWS);
  if (days.length === 0) {
    const { horizonDays } = resolveForService(cfg, service);
    steps.push({ who: "bot", text: noSlotsBody(service, horizonDays) });
    return {
      ready: false,
      reason: `No bookable times for “${service.name}” — check its schedule.`,
      steps,
    };
  }

  // With more than one free day the bot asks which day first (WhatsApp lists
  // only hold 10 rows, so raw times would never reach past today).
  if (days.length > 1) {
    const dayRows = dayChoices(service, days, tz);
    steps.push({
      who: "bot",
      text: dayListBody(service),
      choices: dayRows.map((c) => `${c.title} — ${c.description}`),
      as: "list",
    });
    steps.push({ who: "customer", text: dayRows[0].title, tapped: true });
  }

  const slots = await slotsOnDay(cfg, service, days[0].date, MAX_ROWS);
  const shown = slotChoices(cfg, service, slots, tz);
  steps.push({
    who: "bot",
    text: slotListBody(service, days.length > 1 ? formatDay(days[0].firstMs, tz) : undefined),
    choices: shown.map((c) => c.title),
    as: "list",
  });
  steps.push({ who: "customer", text: shown[0].title, tapped: true });
  steps.push({ who: "bot", text: confirmedBody(cfg, service, shown[0].title) });

  const followUpId =
    service.followUpFormId === NO_FOLLOW_UP ? "" : service.followUpFormId || cfg.followUpFormId;
  if (followUpId && followUpId !== NO_FOLLOW_UP) {
    const form = await getForm(followUpId);
    if (form?.active && form.fields.length > 0) {
      if (form.intro) steps.push({ who: "bot", text: form.intro });
      steps.push({ who: "bot", text: `(1/${form.fields.length}) ${form.fields[0].prompt}` });
    }
  }

  if (cfg.reminderHours > 0) {
    steps.push({
      who: "bot",
      text: `⏰ Reminder: your *${service.name}* appointment is coming up on *${shown[0].title}*. See you then!`,
    });
  }
  return { ready: true, reason: "", steps };
}

/** Step 3 — a slot was tapped: book it. */
async function confirmSlot(
  phone: string,
  cfg: BookingConfig,
  serviceId: string,
  startMs: number,
): Promise<void> {
  const service = findService(cfg, serviceId);
  if (!service) {
    await sendAndLog(phone, "😔 That service isn't available any more.");
    return;
  }

  const result = await createAppointment(phone, service, startMs, cfg);
  if (result === "taken" || result === "day-full") {
    await sendAndLog(
      phone,
      result === "day-full"
        ? "😔 That day is fully booked now. Here are the next available times:"
        : "😔 Someone just took that slot. Here are the next available times:",
    );
    await offerSlots(phone, cfg, service);
    return;
  }
  if (typeof result === "string") {
    await sendAndLog(phone, "😔 Sorry, that time is no longer available.");
    return;
  }

  const tz = (await getAppConfig()).timezone || "UTC";
  const when = formatSlot(new Date(result.startsAt).getTime(), tz);
  await sendAndLog(phone, confirmedBody(cfg, service, when));
  await logNote(phone, `📅 Appointment booked — ${service.name} · ${when}`);

  // Surface it to the team like a form completion does.
  const db = await getDb();
  await db
    .collection("wa_settings")
    .updateOne({ phone }, { $set: { phone, status: "open" } }, { upsert: true });
  await db
    .collection("wa_reads")
    .updateOne({ phone }, { $set: { phone, readAt: "" } }, { upsert: true });

  await runFollowUpForm(phone, cfg, service);
}

/**
 * An appointment only knows phone + service + time. Anything else the business
 * needs (full name, address, car reg, symptoms…) is collected by running a
 * normal chat form straight after the confirmation.
 */
/** Sentinel: this service deliberately asks nothing, even if the shop default does. */
export const NO_FOLLOW_UP = "none";

async function runFollowUpForm(
  phone: string,
  cfg: BookingConfig,
  service?: BookingService,
): Promise<void> {
  // The service's own choice wins; "" means inherit the shop-wide form.
  if (service?.followUpFormId === NO_FOLLOW_UP) return;
  const formId = service?.followUpFormId || cfg.followUpFormId;
  if (!formId || formId === NO_FOLLOW_UP) return;
  const form = await getForm(formId);
  if (!form || !form.active || form.fields.length === 0) return;
  await startForm(phone, form).catch(() => {});
}

/**
 * Route a booking tap. Returns true when the message was handled.
 * Ids look like "bk:svc:<serviceId>" or "bk:slot:<serviceId>:<epochMs>".
 */
export async function handleBookingTap(phone: string, tappedId: string): Promise<boolean> {
  if (!tappedId.startsWith(BOOKING_PREFIX)) return false;
  const cfg = await getBooking();
  if (!cfg.active) return false;

  const [, kind, serviceId, arg] = tappedId.split(":");
  if (kind === "svc") {
    const service = findService(cfg, serviceId);
    if (service) await offerSlots(phone, cfg, service);
    else await sendAndLog(phone, "😔 That service isn't available any more.");
    return true;
  }
  if (kind === "day") {
    const service = findService(cfg, serviceId);
    if (service) await offerTimesOnDay(phone, cfg, service, arg);
    else await sendAndLog(phone, "😔 That service isn't available any more.");
    return true;
  }
  if (kind === "slot") {
    await confirmSlot(phone, cfg, serviceId, parseInt(arg, 10));
    return true;
  }
  return false;
}

/**
 * Book on the customer's behalf (Admin → Booking → Add appointment).
 *
 * Unlike the chat flow this does NOT have to land on an offered slot — an agent
 * taking a phone call needs to be able to say "come at 6:40 on Sunday" even if
 * that's outside the normal grid. Conflicts are still reported, and `force`
 * lets the agent double-book knowingly.
 */
export async function bookManually(input: {
  phone: string;
  serviceId: string;
  startMs: number;
  notify?: boolean;
  force?: boolean;
}): Promise<{ error: string } | { ok: true; when: string }> {
  const phone = String(input.phone || "").replace(/[^\d]/g, "");
  if (phone.length < 8) return { error: "Enter a valid WhatsApp number" };
  if (!Number.isFinite(input.startMs)) return { error: "Pick a date and time" };
  if (input.startMs < Date.now() - 60_000) return { error: "That time is in the past" };

  const cfg = await getBooking();
  const service = cfg.services.find((s) => s.id === input.serviceId);
  if (!service) return { error: "Pick a service" };

  if (!input.force && !(await isSlotFree(input.startMs, service.durationMin, cfg, service))) {
    return { error: "That time clashes with another appointment. Tick “book anyway” to override." };
  }

  const created = await createAppointmentDirect(phone, service, input.startMs);
  if (typeof created === "string") return { error: created };

  const tz = (await getAppConfig()).timezone || "UTC";
  const when = formatSlot(new Date(created.startsAt).getTime(), tz);
  await logNote(phone, `📅 Appointment added by the team — ${service.name} · ${when}`);

  // Telling the customer is opt-in: the agent may already be on the phone with
  // them, and WhatsApp's 24-hour window may have closed anyway.
  if (input.notify !== false) {
    await sendAndLog(phone, confirmedBody(cfg, service, when));
    await runFollowUpForm(phone, cfg, service);
  }
  return { ok: true, when };
}

// ---- reminders ------------------------------------------------------------

/**
 * Message anyone whose appointment starts within the reminder window.
 * Each appointment is claimed atomically so two server processes can't both
 * send it.
 */
export async function sendDueReminders(now = Date.now()): Promise<number> {
  const cfg = await getBooking();
  if (!cfg.active || cfg.reminderHours <= 0) return 0;

  const db = await getDb();
  const windowEnd = new Date(now + cfg.reminderHours * 3_600_000).toISOString();
  const due = await db
    .collection("wa_appointments")
    .find({
      status: "booked",
      reminderSent: { $ne: true },
      startsAt: { $gt: new Date(now).toISOString(), $lte: windowEnd },
    })
    .limit(50)
    .toArray();

  const tz = (await getAppConfig()).timezone || "UTC";
  let sent = 0;
  for (const a of due) {
    // Atomic claim: only the process that flips the flag sends the message.
    const claimed = await db
      .collection("wa_appointments")
      .updateOne({ _id: a._id, reminderSent: { $ne: true } }, { $set: { reminderSent: true } });
    if (claimed.modifiedCount === 0) continue;

    const when = formatSlot(new Date(a.startsAt as string).getTime(), tz);
    await sendAndLog(
      a.phone as string,
      `⏰ Reminder: your *${a.serviceName}* appointment is coming up on *${when}*. See you then!`,
    );
    sent++;
  }
  return sent;
}

/** Cheap fire-and-forget due-check, at most once per 30s — mirrors the other ticks. */
let lastTick = 0;
export function tickDueReminders(): void {
  if (Date.now() - lastTick < 30_000) return;
  lastTick = Date.now();
  sendDueReminders().catch(() => {});
}

/** Upcoming appointments for a contact — used by the chat drawer/admin views. */
export const upcomingFor = (phone: string) =>
  listAppointments({ phone, status: "booked", upcoming: true });
