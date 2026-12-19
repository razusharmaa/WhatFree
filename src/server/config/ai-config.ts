import type { Db } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { getAiProviderConfig, callDirectLlm } from "@/server/config/ai-provider";
import { retrieveKnowledgeContext } from "@/server/inbox/knowledge";
import { getAppConfig } from "@/server/config/app-config";
import { listEnabledTemplates, findEnabledTemplateByShortcut } from "@/server/whatsapp/templates";
import { logError } from "@/server/observability/logger";

// AI reply integration — fully DB-configured so the inbox works standalone
// (mode "off" = plain manual inbox) or wired to any AI backend without code edits.
// "direct" is a SEPARATE path from n8n/webhook: it calls an LLM provider straight
// from this app instead of forwarding to an external URL. The mode field is a
// single radio choice, so exactly one of {n8n/webhook fetch, direct LLM call}
// ever runs per message — n8n and direct AI can never both reply to the same text.
export type AiMode = "off" | "n8n" | "webhook" | "direct";

export type AiConfig = {
  mode: AiMode;
  url: string;
  authHeader: string; // optional, sent as the Authorization header
  fallback: string; // reply used when the AI errors/times out ("" = send nothing)
  sendFallbackOnError: boolean;
  timeoutMs: number;
};

const DEFAULTS: AiConfig = {
  mode: "off",
  url: "",
  authHeader: "",
  fallback: "Sorry, please try again in a moment.",
  sendFallbackOnError: true,
  timeoutMs: 45000,
};

// Reads the saved config. If none is saved yet, falls back to the legacy env
// var (N8N_FORWARD_URL) so existing deployments keep working with zero changes.
export async function getAiConfig(db: Db): Promise<AiConfig> {
  const saved = (await db
    .collection("wa_config")
    .findOne({ _id: "ai" as never })) as Partial<AiConfig> | null;
  if (saved && saved.mode) {
    return { ...DEFAULTS, ...saved, mode: saved.mode };
  }
  const envUrl = process.env.N8N_FORWARD_URL || "";
  return envUrl ? { ...DEFAULTS, mode: "n8n", url: envUrl } : { ...DEFAULTS };
}

export function sanitizeAiConfig(input: Partial<AiConfig>): AiConfig {
  const mode: AiMode = ["off", "n8n", "webhook", "direct"].includes(input.mode as string)
    ? (input.mode as AiMode)
    : "off";
  return {
    mode,
    url: String(input.url || "")
      .trim()
      .slice(0, 2000),
    authHeader: String(input.authHeader || "")
      .trim()
      .slice(0, 2000),
    fallback: String(input.fallback ?? DEFAULTS.fallback).slice(0, 1000),
    sendFallbackOnError: input.sendFallbackOnError !== false,
    timeoutMs: Math.min(60000, Math.max(3000, Number(input.timeoutMs) || DEFAULTS.timeoutMs)),
  };
}

export type WebhookReplyResult = { ok: boolean; reply: string; error: string };

/**
 * Extract a customer-safe reply from an external AI webhook response.
 * Rejects non-2xx statuses (e.g. n8n's 404 "The requested webhook ... is not
 * registered"), JSON error envelopes, and HTML error pages so raw backend
 * errors are never echoed to WhatsApp customers.
 */
export function extractWebhookReply(
  ok: boolean,
  status: number,
  contentType: string,
  rawBody: string,
): WebhookReplyResult {
  const ct = (contentType || "").toLowerCase();
  const trimmed = String(rawBody || "").trim();

  if (!ok) {
    let detail = "";
    if (ct.includes("application/json") || trimmed.startsWith("{")) {
      try {
        const d = JSON.parse(trimmed) as Record<string, unknown>;
        const msg = d?.message ?? d?.error ?? d?.hint ?? "";
        detail = typeof msg === "string" ? msg.trim() : "";
      } catch {
        /* ignore malformed error JSON */
      }
    }
    if (!detail && trimmed && !/^<!doctype\s+html|^<html\b/i.test(trimmed)) {
      detail = trimmed.slice(0, 200);
    }
    return {
      ok: false,
      reply: "",
      error: detail ? `HTTP ${status}: ${detail}` : `Webhook returned HTTP ${status}`,
    };
  }

  if (!trimmed) return { ok: false, reply: "", error: "Webhook returned an empty body" };

  if (ct.includes("application/json") || trimmed.startsWith("{")) {
    try {
      const d = JSON.parse(trimmed) as Record<string, unknown>;
      // Some proxies wrap errors in HTTP 200 JSON ({ code: 404, message } or { error }).
      const explicitReply = d?.output ?? d?.reply ?? d?.text;
      if (
        explicitReply === undefined &&
        (d?.error || (typeof d?.code === "number" && d.code >= 400))
      ) {
        const errMsg = String(d?.message || d?.error || `error code ${d?.code}`).trim();
        return { ok: false, reply: "", error: errMsg };
      }
      const r = explicitReply ?? d?.message ?? "";
      const reply = String(typeof r === "object" ? "" : r)
        .trim()
        .slice(0, 4000);
      return reply
        ? { ok: true, reply, error: "" }
        : { ok: false, reply: "", error: "JSON response had no output/reply/text/message string" };
    } catch {
      if (ct.includes("application/json")) {
        return { ok: false, reply: "", error: "Webhook returned invalid JSON" };
      }
    }
  }

  if (ct.includes("text/html") || /^<!doctype\s+html|^<html\b/i.test(trimmed)) {
    return { ok: false, reply: "", error: "Webhook returned an HTML page instead of a reply" };
  }

  return { ok: true, reply: trimmed.slice(0, 4000), error: "" };
}

/** Call an external n8n/custom webhook and return structured result + error details. */
export async function callAiWebhook(
  cfg: AiConfig,
  payload: { from: string; name: string; text: string; wamid: string },
): Promise<WebhookReplyResult> {
  if (cfg.mode === "off" || !cfg.url) return { ok: false, reply: "", error: "AI webhook is off" };
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.authHeader ? { Authorization: cfg.authHeader } : {}),
      },
      body: JSON.stringify({ ...payload, phone: payload.from, message: payload.text }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
    const ct = res.headers.get("content-type") || "";
    const raw = await res.text().catch(() => "");
    return extractWebhookReply(res.ok, res.status, ct, raw);
  } catch (e) {
    const err = e as { name?: string; message?: string };
    return {
      ok: false,
      reply: "",
      error:
        err?.name === "TimeoutError"
          ? "Webhook request timed out"
          : err?.message || "Could not reach webhook",
    };
  }
}

// Calls the configured AI backend and returns the reply text ("" = no reply).
// Sends a rich payload so any integration can read what it needs; accepts the
// reply under output / reply / text / message, or a raw plain-text body.
export async function askAi(
  cfg: AiConfig,
  payload: { from: string; name: string; text: string; wamid: string },
): Promise<string> {
  const result = await callAiWebhook(cfg, payload);
  if (!result.ok && cfg.mode !== "off" && cfg.url) {
    logError("ai-webhook", "external AI webhook failed", new Error(result.error), {
      mode: cfg.mode,
    });
  }
  return result.ok ? result.reply : "";
}

// Sentinel the model is instructed to reply with — and ONLY this — when it
// decides an approved template fits better than writing its own text. Kept
// deliberately simple (a plain string pattern) so it works identically across
// every provider without needing each one's native, differently-shaped
// function/tool-calling API.
const TEMPLATE_SENTINEL = /^TEMPLATE:\s*([a-z0-9_-]+)\s*$/i;

export type DirectAiResult = {
  text: string; // the reply to send as plain text ("" when a template was chosen, or on failure)
  templateId: string; // set when the AI chose to send an approved template instead
};

/** Build the shared "how to behave" instructions: business rules + knowledge + template menu. */
async function buildSystemPrompt(
  appName: string,
  provider: Awaited<ReturnType<typeof getAiProviderConfig>>,
  customerText: string,
) {
  const appCfg = await getAppConfig();
  const rules = appCfg.aiAgentRules.trim();
  const context = provider.knowledgeBaseOn ? await retrieveKnowledgeContext(customerText) : "";
  const templates = provider.templatesOn ? await listEnabledTemplates() : [];

  let system = `You are a helpful WhatsApp assistant for ${appName || "this business"}. Answer the customer's message naturally and concisely (a few sentences max).`;
  if (rules) system += `\n\nRules you must always follow:\n${rules}`;
  if (context)
    system += `\n\nUse ONLY the knowledge below when it's relevant to the question. If it doesn't cover the question, say you'll check and have a team member follow up — never invent details.\n\nKnowledge:\n${context}`;
  if (templates.length > 0) {
    const catalog = templates
      .map((t) => `- ${t.shortcut}: ${t.title}${t.text ? " — " + t.text.slice(0, 150) : ""}`)
      .join("\n");
    system += `\n\nYou may send one of these pre-approved templates INSTEAD of writing your own reply, when it is a clean, confident match for what the customer wants. To do that, reply with EXACTLY this and nothing else (no extra words): TEMPLATE: <shortcut>\nOtherwise just answer normally in your own words.\n\nAvailable templates:\n${catalog}`;
  }
  return system;
}

/**
 * Conversation memory: the last `turns` messages of this chat (oldest→newest,
 * notes excluded), formatted as a transcript. By the time this runs, the
 * current inbound message is already logged, so it naturally lands as the
 * last line — no need to append it separately.
 */
async function buildConversationTranscript(phone: string, turns: number): Promise<string> {
  const db = await getDb();
  const docs = await db
    .collection("wachats")
    .find({ phone, type: { $ne: "note" } })
    .sort({ createdAt: -1 })
    .limit(turns)
    .project({ direction: 1, by: 1, text: 1 })
    .toArray();
  return docs
    .reverse()
    .map(
      (m) =>
        `${m.direction === "in" ? "Customer" : m.by === "admin" ? "Agent" : "You"}: ${String(m.text || "").slice(0, 300)}`,
    )
    .join("\n");
}

/**
 * Direct-mode auto-reply: calls the configured LLM provider straight from this
 * app (no external n8n/webhook hop). Applies the admin's agent rules, optionally
 * grounds the answer in the Knowledge base, and — when enabled — may choose to
 * send an approved template instead of writing free text. Returns an empty
 * result on any failure; the caller's existing fallback-text logic takes over.
 */
export async function askDirectAi(payload: {
  from: string;
  name: string;
  text: string;
  wamid: string;
}): Promise<DirectAiResult> {
  const provider = await getAiProviderConfig();
  if (!provider.apiKey) return { text: "", templateId: "" };

  const appCfg = await getAppConfig();
  const system = await buildSystemPrompt(appCfg.appName, provider, payload.text);

  // Memory (opt-in, costs extra input tokens every call): without it, the
  // model only ever sees this one message, no matter how long the chat is.
  let user = payload.text.slice(0, 2000);
  if (provider.memoryOn) {
    const transcript = await buildConversationTranscript(payload.from, provider.memoryTurns);
    if (transcript)
      user = `Conversation so far (oldest to newest):\n${transcript}\n\nRespond to the customer's LAST message above.`;
  }

  const r = await callDirectLlm(provider, system, user);
  if (!r.ok) return { text: "", templateId: "" };

  const m = r.text.trim().match(TEMPLATE_SENTINEL);
  if (m) {
    const tpl = await findEnabledTemplateByShortcut(m[1]);
    // Hallucinated/unknown shortcut → fall through to a normal reply rather
    // than silently doing nothing.
    if (tpl) return { text: "", templateId: String(tpl._id) };
  }
  return { text: r.text.slice(0, 4000), templateId: "" };
}

export { DEFAULTS as AI_DEFAULTS };
