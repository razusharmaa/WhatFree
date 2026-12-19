import { NextResponse, after } from "next/server";
import { getDb } from "@/server/db/mongo";
import { getSessionUser, requireRole } from "@/server/auth/session";
import { getAppConfig } from "@/server/config/app-config";
import { getBaseUrl } from "@/server/config/base-url";
import {
  dispatchInboundNotification,
  ensureVapidKeys,
  listPushLogs,
  parseDeviceLabel,
} from "@/server/notifications/notify";
import { sendTelegramAlert, sendWebhookAlert } from "@/server/notifications/channels";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Returns the VAPID public key (auto-generating keys once if unset), enrolled
// device count, and — for admins — device diagnostics + recent delivery logs.
export async function GET() {
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const [{ publicKey }, db] = await Promise.all([ensureVapidKeys(), getDb()]);
  const isAdmin = me.role === "admin";

  const [count, devices, logs] = await Promise.all([
    db.collection("wa_push_subs").countDocuments(),
    isAdmin
      ? db
          .collection("wa_push_subs")
          .find(
            {},
            {
              projection: {
                _id: 0,
                endpoint: 1,
                userId: 1,
                username: 1,
                deviceLabel: 1,
                updatedAt: 1,
                lastSuccessAt: 1,
                consecutiveFailures: 1,
                lastError: 1,
              },
            },
          )
          .sort({ updatedAt: -1 })
          .limit(100)
          .toArray()
      : Promise.resolve(undefined),
    isAdmin ? listPushLogs(db, 10) : Promise.resolve(undefined),
  ]);

  return NextResponse.json({
    key: publicKey,
    count,
    ...(isAdmin ? { devices, logs } : {}),
  });
}

export async function POST(req: Request) {
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as {
    action?: string;
    delaySec?: number;
    target?: "me" | "all";
    channel?: "telegram" | "webhook";
    botToken?: string;
    chatId?: string;
    url?: string;
    secret?: string;
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
  } | null;

  const db = await getDb();

  // Test external fallback channel directly (admin only).
  if (body?.action === "test-channel") {
    if (!(await requireRole("admin"))) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const [cfg, baseUrl] = await Promise.all([getAppConfig(), getBaseUrl().catch(() => "")]);
    const sample = {
      kind: "test" as const,
      title: "Test lock-screen alert",
      body: "External notification channel is connected and working.",
      url: baseUrl || "/",
      ts: Date.now(),
    };
    if (body.channel === "telegram") {
      const token = (body.botToken || "").trim() || cfg.notifyTelegramBotToken;
      const chatId = (body.chatId || "").trim() || cfg.notifyTelegramChatId;
      const r = await sendTelegramAlert(token, chatId, sample);
      return NextResponse.json(r);
    }
    if (body.channel === "webhook") {
      const url = (body.url || "").trim() || cfg.notifyWebhookUrl;
      const secret = (body.secret || "").trim() || cfg.notifyWebhookSecret;
      const r = await sendWebhookAlert(url, secret, sample);
      return NextResponse.json(r);
    }
    return NextResponse.json({ ok: false, error: "Unknown channel" }, { status: 400 });
  }

  // Diagnostic test push (supports 5s delay so you can lock your phone screen first!).
  if (body?.action === "test") {
    const delaySec = Math.min(15, Math.max(0, Math.round(Number(body.delaySec) || 0)));
    const targetUserId = body.target === "me" || me.role !== "admin" ? me.userId : undefined;
    const testPayload = {
      kind: "test" as const,
      title: delaySec > 0 ? "Lock-screen test succeeded" : "Instant notifications active",
      body:
        delaySec > 0
          ? "Your locked screen received this high-priority alert cleanly."
          : "Test alert — new WhatsApp customer messages will appear immediately.",
      tag: "wa-test",
      url: "/",
      badge: 1,
      targetUserId,
    };

    if (delaySec > 0) {
      after(async () => {
        await new Promise((r) => setTimeout(r, delaySec * 1000));
        await dispatchInboundNotification(db, testPayload).catch(() => {});
      });
      return NextResponse.json({ ok: true, scheduled: true, delaySec });
    }

    const result = await dispatchInboundNotification(db, testPayload);
    const anyChannelOk = result.sent > 0 || (result.channels || []).some((c) => c.ok);
    return NextResponse.json({ ok: anyChannelOk, ...result });
  }

  if (
    !body?.endpoint ||
    !/^https:\/\//i.test(body.endpoint) ||
    !body.keys?.p256dh ||
    !body.keys?.auth
  ) {
    return NextResponse.json({ error: "invalid subscription" }, { status: 400 });
  }

  const deviceLabel = parseDeviceLabel(req.headers.get("user-agent") || "");

  await db.collection("wa_push_subs").updateOne(
    { endpoint: body.endpoint },
    {
      $set: {
        endpoint: body.endpoint,
        keys: { p256dh: String(body.keys.p256dh), auth: String(body.keys.auth) },
        userId: me.userId,
        username: me.username,
        deviceLabel,
        consecutiveFailures: 0,
        updatedAt: new Date().toISOString(),
      },
      $unset: { lastError: "" },
    },
    { upsert: true },
  );
  return NextResponse.json({ ok: true, deviceLabel });
}

// Turn notifications off for one device (owner or admin only).
export async function DELETE(req: Request) {
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { endpoint } = (await req.json().catch(() => ({}))) as { endpoint?: string };
  if (!endpoint) return NextResponse.json({ error: "endpoint required" }, { status: 400 });
  const db = await getDb();
  const filter =
    me.role === "admin"
      ? { endpoint }
      : { endpoint, $or: [{ userId: me.userId }, { userId: { $exists: false } }] };
  await db.collection("wa_push_subs").deleteOne(filter);
  return NextResponse.json({ ok: true });
}
