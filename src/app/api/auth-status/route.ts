// Pre-login helper: after a failed sign-in, the login page asks whether the
// account/IP is currently rate-limited so it can show a specific "wait N minutes"
// message instead of a generic error. Locks are set for any failed attempt
// (existent or not), so this leaks no account-existence information.
import { NextResponse } from "next/server";
import { isLocked } from "@/server/auth/login-guard";
import { clientIp, limitOr429 } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const limited = await limitOr429(req, "auth-status", 20, 60_000);
  if (limited) return limited;

  const { username } = (await req.json().catch(() => ({}))) as { username?: string };
  const un = String(username || "")
    .trim()
    .toLowerCase();
  const ip = clientIp(req);

  const [u, i] = await Promise.all([
    un ? isLocked({ kind: "user", id: un }) : Promise.resolve({ locked: false, retryInMs: 0 }),
    isLocked({ kind: "ip", id: ip }),
  ]);
  const retryInMs = Math.max(u.retryInMs, i.retryInMs);
  return NextResponse.json({
    locked: u.locked || i.locked,
    retryMinutes: Math.max(1, Math.ceil(retryInMs / 60000)),
  });
}
