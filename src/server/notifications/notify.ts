// Instant, lock-screen-reliable notification engine:
//   1. High-urgency Web Push + W3C/Safari Declarative Web Push (web_push: 8030)
//      with 24h TTL (Doze survival), bounded p-limit fan-out, transient retry,
//      per-user eligibility (active account, scope, quiet hours), and health log.
//   2. Optional external fallback channels (Telegram Bot, ntfy / generic webhook)
//      for 100% unkillable lock-screen wakeups across strict mobile OEMs.
//   3. In-process real-time EventEmitter for <10ms SSE delivery to open tabs.
import { EventEmitter } from "events";
import pLimit from "p-limit";
import webpush from "web-push";
import { ObjectId, type Db } from "mongodb";
import { getAppConfig, saveAppConfig } from "@/server/config/app-config";
import { getBaseUrl } from "@/server/config/base-url";
import { logError } from "@/server/observability/logger";
import {
  DEFAULT_USER_NOTIFY_PREFS,
  getPrefsByUserIds,
  shouldNotifyUser,
} from "@/server/notifications/prefs";
import {
  dispatchExternalChannels,
  type ExternalChannelResult,
} from "@/server/notifications/channels";

export type InboundEvent = {
  id: string;
  phone: string;
  name: string;
  text: string;
  muted: boolean;
  createdAt: string;
};

export type PushKind = "message" | "handoff" | "test";

export type PushPayload = {
  kind?: PushKind;
  title: string;
  body: string;
  phone?: string;
  tag?: string;
  url?: string;
  assignedTo?: string;
  badge?: number;
  /** Restrict delivery to a single user's devices (used by per-user test button). */
  targetUserId?: string;
};

export type PushResult = {
  sent: number;
  failed: number;
  pruned: number;
  skipped: number;
  total: number;
  errors: string[];
  channels?: ExternalChannelResult[];
  latencyMs?: number;
};

export type PushLogEntry = {
  id: string;
  kind: PushKind;
  title: string;
  sent: number;
  failed: number;
  pruned: number;
  skipped: number;
  channels: ExternalChannelResult[];
  latencyMs: number;
  errors: string[];
  createdAt: string;
};

const PUSH_TTL_SECONDS = 86_400; // 24h — survives deep Android Doze windows
const MAX_SUBS_PER_DISPATCH = 2000;
const PUSH_CONCURRENCY = 20;
const HARD_FAILURE_PRUNE_THRESHOLD = 5;
const LOG_RETENTION_MS = 7 * 86_400_000;

declare global {
  var _waInboundBus: EventEmitter | undefined;
}

function getBus(): EventEmitter {
  if (!global._waInboundBus) {
    global._waInboundBus = new EventEmitter();
    global._waInboundBus.setMaxListeners(200);
  }
  return global._waInboundBus;
}

/** Broadcast an inbound message to any connected SSE listeners on this instance. */
export function emitInboundEvent(ev: InboundEvent): void {
  getBus().emit("inbound", ev);
}

/** Subscribe to inbound message events; returns an unsubscribe callback. */
export function subscribeInboundEvents(fn: (ev: InboundEvent) => void): () => void {
  const bus = getBus();
  bus.on("inbound", fn);
  return () => bus.off("inbound", fn);
}

/**
 * Normalize the VAPID subject required by web-push (must be a valid mailto: or
 * https: URL, otherwise webpush.setVapidDetails throws and drops all pushes).
 */
export function normalizeWebPushContact(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "mailto:admin@example.com";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed)) return trimmed;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return `mailto:${trimmed}`;
  return "mailto:admin@example.com";
}

/** Classify push HTTP error codes into prune / retry / fail actions. */
export function classifyPushError(statusCode?: number): "prune" | "retry" | "fail" {
  if (statusCode === 401 || statusCode === 403 || statusCode === 404 || statusCode === 410) {
    return "prune";
  }
  if (
    statusCode === undefined ||
    statusCode === 408 ||
    statusCode === 429 ||
    (statusCode >= 500 && statusCode <= 599)
  ) {
    return "retry";
  }
  return "fail";
}

/** Parse a short human-readable device label from User-Agent (e.g. "Chrome · Android"). */
export function parseDeviceLabel(ua: string): string {
  const s = String(ua || "");
  if (!s) return "Unknown device";
  const browser = /EdgA?|EdgiOS/i.test(s)
    ? "Edge"
    : /OPR|Opera/i.test(s)
      ? "Opera"
      : /Brave/i.test(s)
        ? "Brave"
        : /Firefox|FxiOS/i.test(s)
          ? "Firefox"
          : /Chrome|CriOS/i.test(s)
            ? "Chrome"
            : /Safari/i.test(s)
              ? "Safari"
              : "Browser";
  const os = /iPhone|iPad|iPod/i.test(s)
    ? "iOS"
    : /Android/i.test(s)
      ? "Android"
      : /Windows/i.test(s)
        ? "Windows"
        : /Macintosh|Mac OS/i.test(s)
          ? "macOS"
          : /Linux/i.test(s)
            ? "Linux"
            : "Device";
  return `${browser} · ${os}`;
}

/**
 * Build a push JSON payload compatible with BOTH:
 *   - W3C / Safari 18.4+ Declarative Web Push (`web_push: 8030` + `notification`),
 *     letting iOS render lock-screen alerts natively even when SW is suspended.
 *   - Traditional Service Worker push handlers (`title`, `body`, `phone`, `url`).
 */
export function buildDeclarativePushPayload(
  payload: PushPayload,
  baseUrl = "",
  ts = Date.now(),
): Record<string, unknown> {
  const kind: PushKind = payload.kind || "message";
  const phone = payload.phone || "";
  const relUrl = payload.url || (phone ? `/?chat=${encodeURIComponent(phone)}` : "/");
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const fullNavigate = cleanBase
    ? `${cleanBase}${relUrl.startsWith("/") ? relUrl : `/${relUrl}`}`
    : relUrl;
  const fullIcon = cleanBase ? `${cleanBase}/icon-192.png` : "/icon-192.png";
  const clippedBody = payload.body.slice(0, 180);
  const tag = payload.tag || (phone ? `wa-${phone}` : "wa-msg");
  const badge = typeof payload.badge === "number" && payload.badge > 0 ? payload.badge : undefined;

  return {
    web_push: 8030,
    notification: {
      title: payload.title,
      body: clippedBody,
      navigate: fullNavigate,
      tag,
      silent: false,
      mutable: true,
      icon: fullIcon,
      badge: fullIcon,
      timestamp: ts,
      ...(badge !== undefined ? { app_badge: badge } : {}),
      data: { url: relUrl, phone, kind },
    },
    // Top-level fields for backward compatibility with older Service Workers.
    title: payload.title,
    body: clippedBody,
    phone,
    tag,
    url: relUrl,
    kind,
    ts,
    ...(badge !== undefined ? { badge } : {}),
  };
}

let pendingVapidGen: Promise<{ publicKey: string; privateKey: string; contact: string }> | null =
  null;

/**
 * Return configured VAPID keys, auto-generating and persisting a pair on first
 * use so push notifications work out of the box without manual key setup.
 */
export async function ensureVapidKeys(): Promise<{
  publicKey: string;
  privateKey: string;
  contact: string;
}> {
  const cfg = await getAppConfig();
  const pub = cfg.vapidPublicKey.trim();
  const priv = cfg.vapidPrivateKey.trim();
  const contact = normalizeWebPushContact(cfg.webpushContact);
  if (pub && priv) return { publicKey: pub, privateKey: priv, contact };

  if (!pendingVapidGen) {
    pendingVapidGen = (async () => {
      const keys = webpush.generateVAPIDKeys();
      await saveAppConfig({
        vapidPublicKey: keys.publicKey,
        vapidPrivateKey: keys.privateKey,
      });
      return { publicKey: keys.publicKey, privateKey: keys.privateKey, contact };
    })().finally(() => {
      pendingVapidGen = null;
    });
  }
  return pendingVapidGen;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type SubDoc = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userId?: string;
  username?: string;
  consecutiveFailures?: number;
};

/**
 * Send a high-urgency Web Push notification to every eligible enrolled device.
 * Uses bounded concurrency (`p-limit`), 24h TTL for Doze survival, 1 fast retry
 * on transient push-service errors, and automatic cleanup of dead endpoints or
 * disabled user accounts.
 */
export async function sendPushNotification(db: Db, payload: PushPayload): Promise<PushResult> {
  const [{ publicKey, privateKey, contact }, cfg, baseUrl] = await Promise.all([
    ensureVapidKeys(),
    getAppConfig(),
    getBaseUrl().catch(() => ""),
  ]);
  webpush.setVapidDetails(contact, publicKey, privateKey);

  const query = payload.targetUserId ? { userId: payload.targetUserId } : {};
  const subs = (await db
    .collection("wa_push_subs")
    .find(query)
    .limit(MAX_SUBS_PER_DISPATCH)
    .toArray()) as unknown as SubDoc[];

  const res: PushResult = {
    sent: 0,
    failed: 0,
    pruned: 0,
    skipped: 0,
    total: subs.length,
    errors: [],
  };
  if (subs.length === 0) return res;

  // Load user active states + per-user notification prefs in two tiny queries.
  const userIds = [...new Set(subs.map((s) => s.userId).filter((id): id is string => !!id))];
  const validObjectIds = userIds.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  const [userDocs, prefsMap] = await Promise.all([
    validObjectIds.length > 0
      ? db
          .collection("wa_users")
          .find(
            { _id: { $in: validObjectIds } },
            { projection: { username: 1, email: 1, disabled: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    getPrefsByUserIds(db, userIds),
  ]);
  const userMap = new Map(
    userDocs.map((u) => [
      String(u._id),
      {
        username: String(u.username || u.email || ""),
        disabled: !!u.disabled,
      },
    ]),
  );

  const wirePayload = JSON.stringify(buildDeclarativePushPayload(payload, baseUrl));
  const eventKind: PushKind = payload.kind || "message";
  const tz = cfg.timezone || "UTC";
  const now = new Date();
  const limit = pLimit(PUSH_CONCURRENCY);

  const deliverOne = async (s: SubDoc) => {
    // User-bound subscriptions: enforce disabled/deleted account revocation + user prefs.
    if (s.userId) {
      const u = userMap.get(s.userId);
      if (!u || u.disabled) {
        await db
          .collection("wa_push_subs")
          .deleteOne({ endpoint: s.endpoint })
          .catch(() => {});
        res.pruned++;
        return;
      }
      const prefs = prefsMap.get(s.userId) ?? DEFAULT_USER_NOTIFY_PREFS;
      if (
        !shouldNotifyUser(prefs, {
          eventKind,
          assignedTo: payload.assignedTo,
          username: u.username || s.username || "",
          tz,
          now,
        })
      ) {
        res.skipped++;
        return;
      }
    }

    const sendOnce = () =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, wirePayload, {
        urgency: "high",
        TTL: PUSH_TTL_SECONDS,
      });

    try {
      await sendOnce();
      res.sent++;
      await db
        .collection("wa_push_subs")
        .updateOne(
          { endpoint: s.endpoint },
          { $set: { lastSuccessAt: now.toISOString(), consecutiveFailures: 0 } },
        )
        .catch(() => {});
    } catch (firstErr) {
      const firstCode = (firstErr as { statusCode?: number })?.statusCode;
      const firstAction = classifyPushError(firstCode);

      if (firstAction === "retry") {
        // One fast jittered retry absorbs transient FCM/APNs 429/5xx blips.
        await sleep(300 + Math.floor(Math.random() * 250));
        try {
          await sendOnce();
          res.sent++;
          await db
            .collection("wa_push_subs")
            .updateOne(
              { endpoint: s.endpoint },
              { $set: { lastSuccessAt: new Date().toISOString(), consecutiveFailures: 0 } },
            )
            .catch(() => {});
          return;
        } catch (retryErr) {
          await handlePushFailure(db, s, retryErr, res);
          return;
        }
      }

      await handlePushFailure(db, s, firstErr, res);
    }
  };

  await Promise.all(subs.map((s) => limit(() => deliverOne(s))));
  return res;
}

async function handlePushFailure(db: Db, s: SubDoc, err: unknown, res: PushResult): Promise<void> {
  res.failed++;
  const e = err as { statusCode?: number; message?: string };
  const code = e?.statusCode;
  const msg = code ? `HTTP ${code}` : e?.message || "push failed";
  if (res.errors.length < 5) res.errors.push(msg);

  const action = classifyPushError(code);
  const nextFailures = (s.consecutiveFailures || 0) + 1;

  if (action === "prune" || nextFailures >= HARD_FAILURE_PRUNE_THRESHOLD) {
    await db
      .collection("wa_push_subs")
      .deleteOne({ endpoint: s.endpoint })
      .catch(() => {});
    res.pruned++;
  } else {
    await db
      .collection("wa_push_subs")
      .updateOne(
        { endpoint: s.endpoint },
        { $set: { consecutiveFailures: nextFailures, lastError: msg.slice(0, 120) } },
      )
      .catch(() => {});
    logError("push", "web-push delivery failed", err, { statusCode: code });
  }
}

/**
 * Unified notification dispatcher: runs Web Push + enabled external fallback
 * channels (Telegram / ntfy / webhook) in parallel and writes a 7-day TTL
 * health entry to `wa_push_log`.
 */
export async function dispatchInboundNotification(
  db: Db,
  payload: PushPayload,
): Promise<PushResult> {
  const started = Date.now();
  const [cfg, baseUrl] = await Promise.all([getAppConfig(), getBaseUrl().catch(() => "")]);
  const relUrl =
    payload.url || (payload.phone ? `/?chat=${encodeURIComponent(payload.phone)}` : "/");
  const fullUrl = baseUrl ? `${baseUrl.replace(/\/+$/, "")}${relUrl}` : relUrl;

  const [pushRes, extRes] = await Promise.all([
    sendPushNotification(db, payload),
    // Per-user device tests don't broadcast to shared team Telegram/webhook channels.
    payload.targetUserId
      ? Promise.resolve<ExternalChannelResult[]>([])
      : dispatchExternalChannels(
          {
            kind: payload.kind || "message",
            title: payload.title,
            body: payload.body,
            phone: payload.phone,
            assignedTo: payload.assignedTo,
            url: fullUrl,
            ts: started,
          },
          cfg,
        ),
  ]);

  const latencyMs = Date.now() - started;
  const mergedErrors = [
    ...pushRes.errors,
    ...extRes.filter((c) => !c.ok).map((c) => `${c.channel}: ${c.error || "failed"}`),
  ].slice(0, 6);

  const result: PushResult = {
    ...pushRes,
    errors: mergedErrors,
    channels: extRes,
    latencyMs,
  };

  // Best-effort health log (never breaks message delivery).
  if (pushRes.total > 0 || extRes.length > 0) {
    const now = new Date();
    await db
      .collection("wa_push_log")
      .insertOne({
        kind: payload.kind || "message",
        title: payload.title.slice(0, 80),
        sent: pushRes.sent,
        failed: pushRes.failed,
        pruned: pushRes.pruned,
        skipped: pushRes.skipped,
        channels: extRes,
        latencyMs,
        errors: mergedErrors,
        createdAt: now.toISOString(),
        expireAt: new Date(now.getTime() + LOG_RETENTION_MS),
      })
      .catch(() => {});
  }

  return result;
}

/** Recent delivery health logs for Admin → Notifications. */
export async function listPushLogs(db: Db, limit = 10): Promise<PushLogEntry[]> {
  const rows = await db
    .collection("wa_push_log")
    .find({})
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
  return rows.map((r) => ({
    id: String(r._id),
    kind: (r.kind as PushKind) || "message",
    title: String(r.title || ""),
    sent: Number(r.sent) || 0,
    failed: Number(r.failed) || 0,
    pruned: Number(r.pruned) || 0,
    skipped: Number(r.skipped) || 0,
    channels: Array.isArray(r.channels) ? (r.channels as ExternalChannelResult[]) : [],
    latencyMs: Number(r.latencyMs) || 0,
    errors: Array.isArray(r.errors) ? (r.errors as string[]) : [],
    createdAt: String(r.createdAt || ""),
  }));
}
