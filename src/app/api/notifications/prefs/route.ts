import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { getSessionUser } from "@/server/auth/session";
import {
  getUserNotifyPrefs,
  saveUserNotifyPrefs,
  type UserNotifyPrefs,
} from "@/server/notifications/prefs";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  const [prefs, devices] = await Promise.all([
    getUserNotifyPrefs(db, me.userId),
    db
      .collection("wa_push_subs")
      .find(
        { userId: me.userId },
        {
          projection: {
            _id: 0,
            endpoint: 1,
            deviceLabel: 1,
            updatedAt: 1,
            lastSuccessAt: 1,
            consecutiveFailures: 1,
          },
        },
      )
      .sort({ updatedAt: -1 })
      .limit(20)
      .toArray(),
  ]);
  return NextResponse.json({ prefs, devices });
}

export async function POST(req: Request) {
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Partial<UserNotifyPrefs>;
  const db = await getDb();
  const prefs = await saveUserNotifyPrefs(db, me.userId, body);
  return NextResponse.json({ ok: true, prefs });
}
