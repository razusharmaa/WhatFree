import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { getAppConfig } from "@/server/config/app-config";

// Returns the VAPID public key and stores push subscriptions.
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { vapidPublicKey } = await getAppConfig();
  return NextResponse.json({ key: vapidPublicKey });
}

export async function POST(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sub = (await req.json().catch(() => null)) as {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
  } | null;
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
    return NextResponse.json({ error: "invalid subscription" }, { status: 400 });
  }
  const db = await getDb();
  await db
    .collection("wa_push_subs")
    .updateOne(
      { endpoint: sub.endpoint },
      { $set: { endpoint: sub.endpoint, keys: sub.keys, updatedAt: new Date().toISOString() } },
      { upsert: true },
    );
  return NextResponse.json({ ok: true });
}

// Turn notifications off for one device.
export async function DELETE(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { endpoint } = (await req.json().catch(() => ({}))) as { endpoint?: string };
  if (!endpoint) return NextResponse.json({ error: "endpoint required" }, { status: 400 });
  const db = await getDb();
  await db.collection("wa_push_subs").deleteOne({ endpoint });
  return NextResponse.json({ ok: true });
}
