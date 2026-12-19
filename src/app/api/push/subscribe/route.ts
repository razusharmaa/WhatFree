import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { ensureVapidKeys, sendPushNotification } from "@/server/notifications/notify";

export const dynamic = "force-dynamic";

// Returns the VAPID public key (auto-generating keys once if unset) and
// the count of currently enrolled devices.
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const [{ publicKey }, db] = await Promise.all([ensureVapidKeys(), getDb()]);
  const count = await db.collection("wa_push_subs").countDocuments();
  return NextResponse.json({ key: publicKey, count });
}

export async function POST(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as {
    action?: string;
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
  } | null;

  const db = await getDb();

  // Diagnostic test push (used by Admin → Notifications and Inbox verification).
  if (body?.action === "test") {
    const result = await sendPushNotification(db, {
      title: "Instant notifications active",
      body: "Test alert — new WhatsApp customer messages will appear immediately.",
      tag: "wa-test",
      url: "/",
    });
    return NextResponse.json({ ok: result.sent > 0, ...result });
  }

  if (
    !body?.endpoint ||
    !/^https:\/\//i.test(body.endpoint) ||
    !body.keys?.p256dh ||
    !body.keys?.auth
  ) {
    return NextResponse.json({ error: "invalid subscription" }, { status: 400 });
  }

  await db.collection("wa_push_subs").updateOne(
    { endpoint: body.endpoint },
    {
      $set: {
        endpoint: body.endpoint,
        keys: { p256dh: String(body.keys.p256dh), auth: String(body.keys.auth) },
        updatedAt: new Date().toISOString(),
      },
    },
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
