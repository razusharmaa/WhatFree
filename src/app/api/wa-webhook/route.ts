// WhatsApp Cloud API webhook endpoint. Thin adapter: verify Meta's handshake (GET),
// then parse + dispatch delivery statuses and inbound messages (POST). The message
// pipeline itself lives in @/server/whatsapp/webhook.
import { NextResponse, after } from "next/server";
import {
  verifyWebhookChallenge,
  verifyWebhookSignature,
  parseWebhookBody,
  applyStatusEvents,
  handleInboundMessage,
} from "@/server/whatsapp/webhook";

export const maxDuration = 60;

/** Meta's subscription handshake — echo the challenge when the verify token matches. */
export async function GET(req: Request) {
  const challenge = await verifyWebhookChallenge(new URL(req.url).searchParams);
  return challenge !== null
    ? new Response(challenge, { status: 200 })
    : new Response("verification failed", { status: 403 });
}

export async function POST(req: Request) {
  // Read the raw body first so we can verify Meta's HMAC signature over the exact bytes.
  const raw = await req.text();
  if (!(await verifyWebhookSignature(raw, req.headers.get("x-hub-signature-256")))) {
    return new Response("invalid signature", { status: 403 });
  }
  let body: { entry?: unknown[] } | null = null;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  if (!body?.entry) return NextResponse.json({ ok: true });

  const { statuses, inbound } = parseWebhookBody(body);

  // Delivery ticks are quick and idempotent — apply inline.
  if (statuses.length) await applyStatusEvents(statuses);

  // ACK Meta immediately; run the (possibly slow) AI pipeline after the response
  // is sent, so agent-reply latency never makes Meta re-deliver the event.
  if (inbound.length) {
    after(async () => {
      for (const { msg, name } of inbound) {
        try {
          await handleInboundMessage(msg, name);
        } catch {
          /* one bad message must not kill the batch */
        }
      }
    });
  }

  return NextResponse.json({ ok: true });
}
