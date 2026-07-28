import { getDb } from "@/server/db/mongo";

// Brute-force + spam protection for login, stored in MongoDB so it works across
// serverless instances and restarts. Two independent guards:
//   • per-account (username)  — stops password-guessing a specific user
//   • per-IP                  — stops one host hammering many usernames / DoS
// Both use 5 free tries, then progressive backoff, auto-reset after 15 min idle.
const FREE = 5;
const RESET_MS = 15 * 60 * 1000;
const STEPS_MS = [60_000, 5 * 60_000, 15 * 60_000, 30 * 60_000, 60 * 60_000];

type Key = { kind: "user" | "ip"; id: string };

async function state(key: Key) {
  const db = await getDb();
  return db.collection("wa_login_guard").findOne({ _id: `${key.kind}:${key.id}` as never });
}

/** Throws-free check: returns { locked, retryInMs } for a key. */
export async function isLocked(key: Key): Promise<{ locked: boolean; retryInMs: number }> {
  const s = await state(key);
  if (s?.lockUntil && new Date(s.lockUntil).getTime() > Date.now()) {
    return { locked: true, retryInMs: new Date(s.lockUntil).getTime() - Date.now() };
  }
  return { locked: false, retryInMs: 0 };
}

/** Record a failed attempt; sets a progressive lock once over the free allowance. */
export async function recordFailure(key: Key) {
  const db = await getDb();
  const id = `${key.kind}:${key.id}`;
  const s = await db.collection("wa_login_guard").findOne({ _id: id as never });
  const now = Date.now();
  const stale = !s?.lastAt || now - new Date(s.lastAt).getTime() > RESET_MS;
  const attempts = (stale ? 0 : s?.attempts || 0) + 1;

  const set: Record<string, unknown> = { attempts, lastAt: new Date(now) };
  if (attempts > FREE) {
    const step = Math.min(attempts - FREE - 1, STEPS_MS.length - 1);
    set.lockUntil = new Date(now + STEPS_MS[step]);
  }
  await db
    .collection("wa_login_guard")
    .updateOne({ _id: id as never }, { $set: set }, { upsert: true });
}

/** Clear a key's counter (successful login). */
export async function clearGuard(key: Key) {
  const db = await getDb();
  await db.collection("wa_login_guard").deleteOne({ _id: `${key.kind}:${key.id}` as never });
}
