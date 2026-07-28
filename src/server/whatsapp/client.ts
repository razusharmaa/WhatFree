import { getAppConfig } from "@/server/config/app-config";

// WhatsApp Cloud API credentials from the runtime config (DB or env fallback).
export async function getWaCreds() {
  const cfg = await getAppConfig();
  return {
    token: cfg.whatsappToken,
    phoneId: cfg.whatsappPhoneId,
    graphUrl: `https://graph.facebook.com/v21.0/${cfg.whatsappPhoneId}/messages`,
  };
}

/**
 * Send a plain-text WhatsApp message; returns the message id + any API error.
 * Shared by the AI auto-reply pipeline (webhook.ts) and scheduled single
 * messages (server/whatsapp/scheduled.ts) — one send path, one place to fix.
 */
export async function sendPlainText(
  to: string,
  body: string,
): Promise<{ ok: boolean; wamid: string; error: string }> {
  const { token, graphUrl } = await getWaCreds();
  const res = await fetch(graphUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { preview_url: true, body: body.slice(0, 4000) },
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, wamid: data?.messages?.[0]?.id || "", error: data?.error?.message || "" };
}
