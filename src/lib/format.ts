// Small, pure formatting helpers shared across the inbox UI.
// No React and no I/O — safe to import anywhere on the client.

/** Two-letter avatar initials from a display name, falling back to the last 2 phone digits. */
export function initials(name: string, phone: string): string {
  const n = (name || "").trim();
  if (n)
    return n
      .split(/\s+/)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  return phone.slice(-2);
}

/** Compact timestamp for chat rows: clock time when it's today, otherwise a short "Mon 5" date. */
export function timeShort(iso: string): string {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { month: "short", day: "numeric" });
}

/** Day-separator label inside a conversation: "Today", "Yesterday", or a full date. */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" });
}

/** Matches http(s) URLs in free text, excluding common trailing punctuation. */
export const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])/g;

/** The first URL found in a string, or "" when there is none. */
export const firstUrl = (text: string): string => text.match(URL_RE)?.[0] || "";
