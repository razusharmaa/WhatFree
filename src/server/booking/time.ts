// Timezone-correct wall-clock maths, dependency-free.
//
// Booking is all about LOCAL time: "we open 9am Tuesday" means 9am in the
// shop's timezone, which is a different UTC instant in summer than in winter.
// Storing instants in UTC and converting through the IANA zone via Intl keeps
// that correct across DST without pulling in a date library.

export type LocalParts = {
  year: number;
  month: number;
  day: number; // month is 1-12
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday … 6 = Saturday
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** Break an instant into wall-clock parts in the given zone. */
export function localParts(ts: number, tz: string): LocalParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(ts));
  const m: Record<string, string> = {};
  for (const p of parts) m[p.type] = p.value;
  return {
    year: +m.year,
    month: +m.month,
    day: +m.day,
    // Intl gives "24" for midnight under hour12:false in some engines.
    hour: +m.hour % 24,
    minute: +m.minute,
    weekday: WEEKDAY_INDEX[m.weekday] ?? 0,
  };
}

/** The zone's UTC offset (ms) at a given instant. */
function offsetAt(ts: number, tz: string): number {
  const p = localParts(ts, tz);
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  // Seconds are dropped on both sides, so compare on the same minute boundary.
  return asIfUtc - Math.floor(ts / 60_000) * 60_000;
}

/**
 * Local wall-clock → UTC instant. Two passes: guess with a naive offset, then
 * correct using the offset that actually applies at that guess (this is what
 * makes DST boundaries land right).
 */
export function zonedToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  tz: string,
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const off1 = offsetAt(guess, tz);
  const corrected = guess - off1;
  const off2 = offsetAt(corrected, tz);
  return guess - off2;
}

/** "Mon 4 Aug, 2:30 pm" — what the customer sees in the slot picker. */
export function formatSlot(ts: number, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(ts))
    .replace(/ /g, " ");
}

/** "2:30 pm" — used when the day is already obvious from the section header. */
export function formatTime(ts: number, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(ts))
    .replace(/ /g, " ");
}

/** Parse "09:30" → minutes from midnight; null when malformed. */
export function parseHhMm(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "").trim());
  if (!m) return null;
  const h = +m[1],
    min = +m[2];
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export const toHhMm = (mins: number) =>
  `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
