// Instant notification delivery:
//   1. High-urgency Web Push (wakes Android/iOS/desktop even when closed)
//      with automatic one-time VAPID key provisioning so push works out of the box.
//   2. In-process real-time EventEmitter for <10ms SSE delivery to open tabs
//      (paired with a lightweight DB cursor in /api/events for multi-instance deploys).
import { EventEmitter } from "events";
import webpush from "web-push";
import type { Db } from "mongodb";
import { getAppConfig, saveAppConfig } from "@/server/config/app-config";
import { logError } from "@/server/observability/logger";

export type InboundEvent = {
  id: string;
  phone: string;
  name: string;
  text: string;
  muted: boolean;
  createdAt: string;
};

export type PushPayload = {
  title: string;
  body: string;
  phone?: string;
  tag?: string;
  url?: string;
};

export type PushResult = {
  sent: number;
  failed: number;
  pruned: number;
  total: number;
  errors: string[];
};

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

/**
 * Send a high-urgency Web Push notification to every enrolled device.
 * Logs errors (never silently drops) and prunes expired/mismatched endpoints.
 */
export async function sendPushNotification(db: Db, payload: PushPayload): Promise<PushResult> {
  const { publicKey, privateKey, contact } = await ensureVapidKeys();
  webpush.setVapidDetails(contact, publicKey, privateKey);

  // Capped as a blast-radius guard (dead endpoints self-prune below).
  const subs = await db.collection("wa_push_subs").find({}).limit(200).toArray();
  const res: PushResult = { sent: 0, failed: 0, pruned: 0, total: subs.length, errors: [] };
  if (subs.length === 0) return res;

  const wirePayload = JSON.stringify({
    title: payload.title,
    body: payload.body.slice(0, 140),
    phone: payload.phone || "",
    tag: payload.tag || (payload.phone ? `wa-${payload.phone}` : "wa-msg"),
    url: payload.url || (payload.phone ? `/?chat=${encodeURIComponent(payload.phone)}` : "/"),
    ts: Date.now(),
  });

  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: s.keys },
          wirePayload,
          // High urgency tells FCM/APNs to wake the device immediately instead of
          // batching/delaying delivery in Doze or low-power mode.
          { urgency: "high", TTL: 3600 },
        );
        res.sent++;
      } catch (e) {
        res.failed++;
        const err = e as { statusCode?: number; body?: string; message?: string };
        const code = err?.statusCode;
        const msg = code ? `HTTP ${code}` : err?.message || "push failed";
        if (res.errors.length < 5) res.errors.push(msg);
        // 404/410 = expired subscription; 401/403 = VAPID key mismatch after rotation.
        if (code === 404 || code === 410 || code === 401 || code === 403) {
          await db
            .collection("wa_push_subs")
            .deleteOne({ endpoint: s.endpoint })
            .catch(() => {});
          res.pruned++;
        } else {
          logError("push", "web-push delivery failed", e, { statusCode: code });
        }
      }
    }),
  );

  return res;
}
