// Pluggable external alert channels for unkillable lock-screen delivery.
// Zero extra npm packages — plain HTTPS fetch with strict 5s timeouts:
//   1. Telegram Bot API (native iOS/Android push pierces every OEM battery killer)
//   2. ntfy / Generic Push Webhook (supports ntfy.sh, self-hosted ntfy, Pushover/Slack/custom)
import type { AppConfig } from "@/server/config/app-config";
import { logError } from "@/server/observability/logger";

export type ExternalChannelEvent = {
  kind: "message" | "handoff" | "test";
  title: string;
  body: string;
  phone?: string;
  assignedTo?: string;
  url: string;
  ts: number;
};

export type ExternalChannelResult = {
  channel: "telegram" | "webhook";
  ok: boolean;
  error?: string;
};

const CHANNEL_TIMEOUT_MS = 5000;

export function escapeTelegramHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Build Telegram sendMessage payload (HTML-safe + inline "Open chat" link when URL is HTTPS). */
export function buildTelegramPayload(
  chatId: string,
  event: ExternalChannelEvent,
): Record<string, unknown> {
  const icon = event.kind === "handoff" ? "🙋" : event.kind === "test" ? "🔔" : "💬";
  const header = `${icon} <b>${escapeTelegramHtml(event.title)}</b>`;
  const phoneLine = event.phone ? `\n<code>+${escapeTelegramHtml(event.phone)}</code>` : "";
  const body = `\n${escapeTelegramHtml(event.body.slice(0, 600))}`;
  const isHttpsUrl = /^https:\/\//i.test(event.url);

  return {
    chat_id: chatId.trim(),
    text: `${header}${phoneLine}${body}`,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(isHttpsUrl
      ? {
          reply_markup: {
            inline_keyboard: [[{ text: "Open chat →", url: event.url }]],
          },
        }
      : {}),
  };
}

/** True when the target URL looks like an ntfy endpoint (ntfy.sh or self-hosted /ntfy). */
export function isNtfyUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return (
      u.hostname === "ntfy.sh" || u.hostname.endsWith(".ntfy.sh") || u.hostname.startsWith("ntfy.")
    );
  } catch {
    return false;
  }
}

/** Build fetch init for either ntfy (native urgent headers) or a generic JSON webhook. */
export function buildExternalWebhookRequest(
  rawUrl: string,
  secret: string,
  event: ExternalChannelEvent,
): { url: string; headers: Record<string, string>; body: string; mode: "ntfy" | "json" } {
  const auth = secret.trim();
  const authHeader = auth ? (auth.includes(" ") ? auth : `Bearer ${auth}`) : "";

  if (isNtfyUrl(rawUrl)) {
    // Strip non-ASCII / newlines from HTTP headers (RFC 7230).
    const safeTitle = event.title.replace(/[^\x20-\x7E]/g, "").trim() || "New WhatsApp message";
    const headers: Record<string, string> = {
      Title: safeTitle.slice(0, 120),
      Priority: event.kind === "handoff" ? "5" : "4",
      Tags: event.kind === "handoff" ? "raising_hand" : "speech_balloon",
      "Content-Type": "text/plain; charset=utf-8",
      ...(authHeader ? { Authorization: authHeader } : {}),
      ...(/^https?:\/\//i.test(event.url) ? { Click: event.url } : {}),
    };
    return {
      url: rawUrl.trim(),
      headers,
      body: event.body.slice(0, 500),
      mode: "ntfy",
    };
  }

  return {
    url: rawUrl.trim(),
    headers: {
      "Content-Type": "application/json",
      ...(authHeader ? { Authorization: authHeader } : {}),
    },
    body: JSON.stringify({
      event:
        event.kind === "handoff"
          ? "whatsapp.handoff"
          : event.kind === "test"
            ? "whatsapp.test"
            : "whatsapp.message",
      title: event.title,
      body: event.body.slice(0, 1000),
      phone: event.phone || "",
      assignedTo: event.assignedTo || "",
      url: event.url,
      timestamp: new Date(event.ts).toISOString(),
    }),
    mode: "json",
  };
}

export async function sendTelegramAlert(
  botToken: string,
  chatId: string,
  event: ExternalChannelEvent,
): Promise<ExternalChannelResult> {
  const token = botToken.trim();
  const target = chatId.trim();
  if (!token || !target) {
    return { channel: "telegram", ok: false, error: "Bot token and chat ID are required" };
  }
  // Telegram bot tokens carry a literal colon (`<bot_id>:<secret>`). Percent-encoding
  // it breaks Telegram's `/bot<token>/sendMessage` route, so validate strictly and keep `:`.
  if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(token)) {
    return { channel: "telegram", ok: false, error: "Invalid Telegram bot token format" };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildTelegramPayload(target, event)),
      signal: AbortSignal.timeout(CHANNEL_TIMEOUT_MS),
    });
    const d = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (!res.ok || d?.ok === false) {
      return {
        channel: "telegram",
        ok: false,
        error: d?.description || `Telegram HTTP ${res.status}`,
      };
    }
    return { channel: "telegram", ok: true };
  } catch (e) {
    const err = e as { name?: string; message?: string };
    // Never include the bot token URL in logged error strings.
    const msg = err?.name === "TimeoutError" ? "Telegram timed out" : "Telegram request failed";
    logError("notify-telegram", msg, new Error(msg));
    return { channel: "telegram", ok: false, error: msg };
  }
}

export async function sendWebhookAlert(
  rawUrl: string,
  secret: string,
  event: ExternalChannelEvent,
): Promise<ExternalChannelResult> {
  const url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) {
    return { channel: "webhook", ok: false, error: "Enter a valid http(s) webhook or ntfy URL" };
  }
  try {
    const req = buildExternalWebhookRequest(url, secret, event);
    const res = await fetch(req.url, {
      method: "POST",
      headers: req.headers,
      body: req.body,
      signal: AbortSignal.timeout(CHANNEL_TIMEOUT_MS),
    });
    if (!res.ok) {
      return { channel: "webhook", ok: false, error: `HTTP ${res.status}` };
    }
    return { channel: "webhook", ok: true };
  } catch (e) {
    const err = e as { name?: string; message?: string };
    const msg =
      err?.name === "TimeoutError" ? "Webhook timed out" : err?.message || "Webhook failed";
    logError("notify-webhook", msg, new Error(msg));
    return { channel: "webhook", ok: false, error: msg };
  }
}

/** Fan out an event to all enabled external alert channels in parallel. */
export async function dispatchExternalChannels(
  event: ExternalChannelEvent,
  cfg: Pick<
    AppConfig,
    | "notifyTelegramOn"
    | "notifyTelegramBotToken"
    | "notifyTelegramChatId"
    | "notifyWebhookOn"
    | "notifyWebhookUrl"
    | "notifyWebhookSecret"
  >,
): Promise<ExternalChannelResult[]> {
  const jobs: Promise<ExternalChannelResult>[] = [];
  if (cfg.notifyTelegramOn === "true" && cfg.notifyTelegramBotToken && cfg.notifyTelegramChatId) {
    jobs.push(sendTelegramAlert(cfg.notifyTelegramBotToken, cfg.notifyTelegramChatId, event));
  }
  if (cfg.notifyWebhookOn === "true" && cfg.notifyWebhookUrl) {
    jobs.push(sendWebhookAlert(cfg.notifyWebhookUrl, cfg.notifyWebhookSecret, event));
  }
  if (jobs.length === 0) return [];
  return Promise.all(jobs);
}
