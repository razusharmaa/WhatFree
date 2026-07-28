// Lightweight fixed-window rate limiter backed by MongoDB, so it works across
// serverless instances (the login brute-force guard lives separately in
// server/auth/login-guard.ts). Approximate under high concurrency — that's fine
// for abuse throttling on send/fetch endpoints.
import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";

/** The caller's IP from the proxy header (Vercel sets x-forwarded-for). */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** Increment the window counter for `key`; returns whether the call is allowed. */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ ok: boolean; retryInMs: number }> {
  const db = await getDb();
  const now = Date.now();
  const doc = await db.collection("wa_rate").findOne({ _id: key as never });
  const start = doc ? new Date(doc.windowStart).getTime() : 0;
  if (!doc || now - start >= windowMs) {
    await db
      .collection("wa_rate")
      .updateOne(
        { _id: key as never },
        { $set: { windowStart: new Date(now), count: 1 } },
        { upsert: true },
      );
    return { ok: true, retryInMs: windowMs };
  }
  if ((doc.count || 0) >= limit) return { ok: false, retryInMs: windowMs - (now - start) };
  await db.collection("wa_rate").updateOne({ _id: key as never }, { $inc: { count: 1 } });
  return { ok: true, retryInMs: windowMs - (now - start) };
}

/**
 * Guard a route: returns a 429 response when the per-IP window is exhausted, else null.
 * Usage: `const limited = await limitOr429(req, "send", 30, 60_000); if (limited) return limited;`
 */
export async function limitOr429(
  req: Request,
  name: string,
  limit: number,
  windowMs: number,
  extraKey = "",
): Promise<NextResponse | null> {
  const key = `${name}:${clientIp(req)}${extraKey ? ":" + extraKey : ""}`;
  const r = await rateLimit(key, limit, windowMs);
  if (!r.ok) {
    return NextResponse.json(
      { error: "Too many requests — please slow down." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(r.retryInMs / 1000)) } },
    );
  }
  return null;
}
