import { getAppConfig } from "@/server/config/app-config";

// ---------------------------------------------------------------------------
// Direct LLM integration (Service E) — a SEPARATE path from the existing
// n8n/webhook AI mode. One shared API key + provider powers every AI feature
// (direct auto-reply, knowledge-base answers, copilot suggestions, composer
// rewrite/translate) so enabling any one of them never means "add another
// key" — the whole point of keeping token setup to a single step.
//
// Deliberately uses plain fetch() against each provider's REST API instead of
// pulling in an SDK per vendor — keeps the bundle light and every call goes
// through the exact same cost guards (output token cap + timeout) no matter
// which provider is chosen.
// ---------------------------------------------------------------------------

export type AiProvider = "openai" | "anthropic" | "google";

export type AiProviderConfig = {
  provider: AiProvider;
  apiKey: string;
  model: string;
  knowledgeBaseOn: boolean;
  copilotOn: boolean;
  translateOn: boolean;
  templatesOn: boolean; // direct auto-reply may send an approved template instead of free text
  memoryOn: boolean; // direct auto-reply sees the last N messages of the chat, not just the latest one
  memoryTurns: number; // how many past messages to include when memoryOn — clamped to [MEMORY_MIN, MEMORY_MAX]
};

export const MEMORY_MIN = 2;
export const MEMORY_MAX = 30;
export const MEMORY_DEFAULT = 10;

// Cheap, current-generation defaults per provider — the admin can override
// via `aiModel` if they want a stronger (pricier) model instead.
const DEFAULT_MODEL: Record<AiProvider, string> = {
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-20241022",
  google: "gemini-1.5-flash",
};

// Hard cost/runtime guards applied to every call regardless of provider —
// keeps a single misconfigured prompt from burning an unbounded number of
// tokens or hanging the serverless function past its execution limit.
const MAX_OUTPUT_TOKENS = 500;
const TIMEOUT_MS = 30_000;

export async function getAiProviderConfig(): Promise<AiProviderConfig> {
  const cfg = await getAppConfig();
  const provider: AiProvider =
    cfg.aiProvider === "anthropic" || cfg.aiProvider === "google" ? cfg.aiProvider : "openai";
  return {
    provider,
    apiKey: cfg.aiApiKey,
    model: cfg.aiModel || DEFAULT_MODEL[provider],
    knowledgeBaseOn: cfg.aiKnowledgeBaseOn === "true",
    copilotOn: cfg.aiCopilotOn === "true",
    translateOn: cfg.aiTranslateOn === "true",
    templatesOn: cfg.aiTemplatesOn === "true",
    memoryOn: cfg.aiMemoryOn === "true",
    memoryTurns: clampMemoryTurns(cfg.aiMemoryTurns),
  };
}

/**
 * Parse + clamp a stored turn-count string. Uses Number.isFinite rather than
 * `parseInt(...) || DEFAULT` deliberately — that `||` pattern treats a valid
 * "0" the same as "missing" (0 is falsy in JS) and would silently promote it
 * to MEMORY_DEFAULT instead of clamping it to MEMORY_MIN, quietly tripling
 * the token cost of a setting someone picked specifically to minimize it.
 */
function clampMemoryTurns(raw: string): number {
  const n = parseInt(raw, 10);
  return Math.min(MEMORY_MAX, Math.max(MEMORY_MIN, Number.isFinite(n) ? n : MEMORY_DEFAULT));
}

export { clampMemoryTurns };

export type LlmResult = { ok: boolean; text: string; error: string };

/** One system prompt + one user message in, one reply out — provider-agnostic. */
export async function callDirectLlm(
  cfg: AiProviderConfig,
  system: string,
  user: string,
): Promise<LlmResult> {
  if (!cfg.apiKey)
    return { ok: false, text: "", error: "No AI API key configured (Admin → AI provider)" };
  try {
    if (cfg.provider === "openai") return await callOpenAi(cfg, system, user);
    if (cfg.provider === "anthropic") return await callAnthropic(cfg, system, user);
    return await callGoogle(cfg, system, user);
  } catch (e) {
    const err = e as { name?: string; message?: string };
    return {
      ok: false,
      text: "",
      error:
        err?.name === "TimeoutError" ? "AI request timed out" : err?.message || "AI request failed",
    };
  }
}

async function callOpenAi(cfg: AiProviderConfig, system: string, user: string): Promise<LlmResult> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok)
    return { ok: false, text: "", error: d?.error?.message || `OpenAI error (${res.status})` };
  const text = String(d?.choices?.[0]?.message?.content || "").trim();
  return { ok: !!text, text, error: text ? "" : "OpenAI returned an empty reply" };
}

async function callAnthropic(
  cfg: AiProviderConfig,
  system: string,
  user: string,
): Promise<LlmResult> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": cfg.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      system,
      messages: [{ role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok)
    return { ok: false, text: "", error: d?.error?.message || `Anthropic error (${res.status})` };
  const text = String(d?.content?.[0]?.text || "").trim();
  return { ok: !!text, text, error: text ? "" : "Anthropic returned an empty reply" };
}

async function callGoogle(cfg: AiProviderConfig, system: string, user: string): Promise<LlmResult> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  const d = await res.json().catch(() => ({}));
  if (!res.ok)
    return { ok: false, text: "", error: d?.error?.message || `Google error (${res.status})` };
  const text = String(d?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
  return { ok: !!text, text, error: text ? "" : "Google returned an empty reply" };
}
