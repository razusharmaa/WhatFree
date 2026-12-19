import type { Db } from "mongodb";

// Per-user notification preferences (stored in `wa_user_notify_prefs`, keyed by userId).
// Pure eligibility helpers are separated from DB reads so every routing and
// quiet-hours edge case is unit-tested without MongoDB.

export type NotifyScope = "all" | "mine" | "handoff";

export type UserNotifyPrefs = {
  scope: NotifyScope;
  quietOn: boolean;
  quietStart: string; // HH:MM (24h)
  quietEnd: string; // HH:MM (24h)
  urgentBypassQuiet: boolean; // human handoff always pierces quiet hours
};

export const DEFAULT_USER_NOTIFY_PREFS: UserNotifyPrefs = {
  scope: "all",
  quietOn: false,
  quietStart: "22:00",
  quietEnd: "08:00",
  urgentBypassQuiet: true,
};

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function sanitizeUserNotifyPrefs(
  input: Partial<UserNotifyPrefs> | null | undefined,
): UserNotifyPrefs {
  const scope: NotifyScope =
    input?.scope === "mine" || input?.scope === "handoff" ? input.scope : "all";
  const quietStart =
    typeof input?.quietStart === "string" && HHMM_RE.test(input.quietStart.trim())
      ? input.quietStart.trim()
      : DEFAULT_USER_NOTIFY_PREFS.quietStart;
  const quietEnd =
    typeof input?.quietEnd === "string" && HHMM_RE.test(input.quietEnd.trim())
      ? input.quietEnd.trim()
      : DEFAULT_USER_NOTIFY_PREFS.quietEnd;
  return {
    scope,
    quietOn: !!input?.quietOn,
    quietStart,
    quietEnd,
    urgentBypassQuiet: input?.urgentBypassQuiet !== false,
  };
}

/**
 * True when `now` falls inside the user's quiet-hours window in `tz`.
 * Supports overnight ranges (e.g. 22:00 → 08:00) and daytime ranges (13:00 → 14:00).
 */
export function isInQuietHours(prefs: UserNotifyPrefs, tz: string, now = new Date()): boolean {
  if (!prefs.quietOn) return false;
  let hhmm = "";
  try {
    hhmm = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz || "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
  } catch {
    hhmm = new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
  }
  // Intl can emit "24:00" at midnight in some runtimes — normalize to "00:00".
  if (hhmm.startsWith("24:")) hhmm = "00:" + hhmm.slice(3);
  const start = prefs.quietStart;
  const end = prefs.quietEnd;
  if (start === end) return false;
  return start > end ? hhmm >= start || hhmm < end : hhmm >= start && hhmm < end;
}

export type NotifyEligibilityCtx = {
  eventKind: "message" | "handoff" | "test";
  assignedTo?: string;
  username?: string;
  tz: string;
  now?: Date;
};

/** Decide whether a given team member should receive a push for this event. */
export function shouldNotifyUser(prefs: UserNotifyPrefs, ctx: NotifyEligibilityCtx): boolean {
  if (ctx.eventKind === "test") return true;

  // Scope filter:
  if (prefs.scope === "handoff" && ctx.eventKind !== "handoff") {
    return false;
  }
  if (prefs.scope === "mine" && ctx.eventKind !== "handoff") {
    const owner = (ctx.assignedTo || "").trim().toLowerCase();
    const me = (ctx.username || "").trim().toLowerCase();
    // Notify on chats owned by me OR still unassigned; skip chats owned by someone else.
    if (owner && me && owner !== me) return false;
  }

  // Quiet hours filter:
  if (isInQuietHours(prefs, ctx.tz, ctx.now)) {
    if (ctx.eventKind === "handoff" && prefs.urgentBypassQuiet) return true;
    return false;
  }

  return true;
}

export async function getUserNotifyPrefs(db: Db, userId: string): Promise<UserNotifyPrefs> {
  if (!userId) return { ...DEFAULT_USER_NOTIFY_PREFS };
  const doc = await db
    .collection("wa_user_notify_prefs")
    .findOne({ userId }, { projection: { _id: 0, userId: 0, updatedAt: 0 } });
  return sanitizeUserNotifyPrefs(doc as Partial<UserNotifyPrefs> | null);
}

export async function saveUserNotifyPrefs(
  db: Db,
  userId: string,
  input: Partial<UserNotifyPrefs>,
): Promise<UserNotifyPrefs> {
  const clean = sanitizeUserNotifyPrefs(input);
  await db
    .collection("wa_user_notify_prefs")
    .updateOne(
      { userId },
      { $set: { userId, ...clean, updatedAt: new Date().toISOString() } },
      { upsert: true },
    );
  return clean;
}

export async function getPrefsByUserIds(
  db: Db,
  userIds: string[],
): Promise<Map<string, UserNotifyPrefs>> {
  const map = new Map<string, UserNotifyPrefs>();
  if (userIds.length === 0) return map;
  const rows = await db
    .collection("wa_user_notify_prefs")
    .find({ userId: { $in: userIds } })
    .toArray();
  for (const r of rows) {
    map.set(String(r.userId), sanitizeUserNotifyPrefs(r as Partial<UserNotifyPrefs>));
  }
  return map;
}
