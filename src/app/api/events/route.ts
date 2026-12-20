// Real-time Server-Sent Events stream for instant inbound message alerts.
// Combines in-process EventEmitter delivery (<10ms on a single Node server)
// with a lightweight indexed Mongo cursor (1.5s fallback across serverless
// instances — shortcut: upgrade to Mongo Change Streams or Redis pub/sub if
// you ever need sub-second delivery across hundreds of serverless instances).
import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { subscribeInboundEvents, type InboundEvent } from "@/server/notifications/notify";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SWEEP_MS = 1500;
const HEARTBEAT_MS = 15_000;
// Close cleanly before Vercel's 60s function cap; EventSource reconnects automatically.
const MAX_STREAM_MS = 50_000;

export async function GET(req: Request) {
  if (!(await isAuthed())) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const sp = new URL(req.url).searchParams;
  const sinceParam = sp.get("since") || "";
  const lastEventId = (req.headers.get("last-event-id") || "").trim();
  // On browser EventSource auto-reconnects (every 50s), resume from the last
  // delivered Mongo ObjectId timestamp (with a 6s overlap floor; client dedupes
  // by id) so messages arriving during the reconnect gap are never missed.
  let cursor: string;
  if (sinceParam && !Number.isNaN(Date.parse(sinceParam))) {
    cursor = sinceParam;
  } else if (lastEventId) {
    const floorMs = Date.now() - 6000;
    const objMs = ObjectId.isValid(lastEventId)
      ? new ObjectId(lastEventId).getTimestamp().getTime()
      : floorMs;
    // Clamp to last 60s so a very old browser tab never replays hours of history.
    const clampedMs = Math.max(Date.now() - 60_000, Math.min(objMs, floorMs));
    cursor = new Date(clampedMs).toISOString();
  } else {
    cursor = new Date().toISOString();
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const seen = new Set<string>();

      const sendRaw = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          close();
        }
      };

      const emit = (ev: InboundEvent) => {
        if (closed || seen.has(ev.id)) return;
        seen.add(ev.id);
        if (seen.size > 200) {
          const first = seen.values().next().value;
          if (first) seen.delete(first);
        }
        if (ev.createdAt > cursor) cursor = ev.createdAt;
        sendRaw(`id: ${ev.id}\nevent: inbound\ndata: ${JSON.stringify(ev)}\n\n`);
      };

      // Tell the browser to reconnect quickly if the connection drops.
      sendRaw("retry: 2000\n: connected\n\n");

      const unsub = subscribeInboundEvents(emit);

      // Cross-instance sweep using the existing wachats { createdAt: -1 } index.
      let sweeping = false;
      const sweepTimer = setInterval(async () => {
        if (closed || sweeping) return;
        sweeping = true;
        try {
          const db = await getDb();
          const docs = await db
            .collection("wachats")
            .find(
              { direction: "in", createdAt: { $gt: cursor } },
              { projection: { phone: 1, name: 1, text: 1, type: 1, createdAt: 1 } },
            )
            .sort({ createdAt: 1 })
            .limit(10)
            .toArray();

          if (docs.length > 0) {
            const phones = [...new Set(docs.map((d) => String(d.phone || "")).filter(Boolean))];
            const settings = await db
              .collection("wa_settings")
              .find(
                { phone: { $in: phones } },
                { projection: { phone: 1, customName: 1, muted: 1 } },
              )
              .toArray();
            const metaByPhone = new Map(settings.map((s) => [String(s.phone), s]));

            for (const d of docs) {
              const phone = String(d.phone || "");
              const meta = metaByPhone.get(phone);
              const createdAt = String(d.createdAt || "");
              if (createdAt > cursor) cursor = createdAt;
              emit({
                id: String(d._id),
                phone,
                name: String(meta?.customName || d.name || "+" + phone),
                text: d.type === "image" ? "📷 Photo" : String(d.text || ""),
                muted: !!meta?.muted,
                createdAt,
              });
            }
          }
        } catch {
          /* transient DB blip — next tick or reconnect will catch up */
        } finally {
          sweeping = false;
        }
      }, SWEEP_MS);

      const pingTimer = setInterval(() => sendRaw(": ping\n\n"), HEARTBEAT_MS);
      const maxTimer = setTimeout(() => close(), MAX_STREAM_MS);

      const close = () => {
        if (closed) return;
        closed = true;
        unsub();
        clearInterval(sweepTimer);
        clearInterval(pingTimer);
        clearTimeout(maxTimer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      cleanup = close;
      req.signal.addEventListener("abort", close, { once: true });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
