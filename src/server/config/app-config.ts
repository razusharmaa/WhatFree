import crypto from "crypto";
import { getDb } from "@/server/db/mongo";

// Runtime app configuration — stored in MongoDB and editable from the admin
// Settings page, so the ONLY required env var is MONGODB_URI. Every field falls
// back to its env var (backwards compatible) when not set in the DB.
//
// Secrets are encrypted at rest with a key derived from MONGODB_URI, so a stolen
// database dump (without the connection string) can't read your tokens.

export type AppConfig = {
  appName: string;
  businessNumber: string;
  timezone: string;
  adminPassword: string; // secret
  whatsappToken: string; // secret
  whatsappPhoneId: string;
  waVerifyToken: string; // secret
  metaAppSecret: string; // secret — verifies webhook signatures (X-Hub-Signature-256)
  wabaId: string;
  cloudinaryCloudName: string;
  cloudinaryApiKey: string; // secret
  cloudinaryApiSecret: string; // secret
  vapidPublicKey: string;
  vapidPrivateKey: string; // secret
  webpushContact: string;
  // External lock-screen fallback channels (optional — Telegram Bot & ntfy/Webhook)
  notifyTelegramOn: string; // "true" / ""
  notifyTelegramBotToken: string; // secret
  notifyTelegramChatId: string;
  notifyWebhookOn: string; // "true" / ""
  notifyWebhookUrl: string;
  notifyWebhookSecret: string; // secret
  rpId: string;
  webauthnOrigin: string;
  accountLinkApi: string;
  internalApiKey: string; // secret
  googleAuthOn: string; // "true" / "" — toggle from admin dashboard
  googleClientId: string;
  googleClientSecret: string; // secret
  workerKey: string; // secret — internal key for the campaign send-worker (auto-generated)
  // Service E — one shared AI provider key powers every AI feature below, so
  // enabling a feature never means "go set up another key" (WhatsApp is
  // already n8n-integrated for auto-reply; this is the separate DIRECT-LLM path).
  aiProvider: string; // "openai" | "anthropic" | "google"
  aiApiKey: string; // secret — the ONE key shared by direct auto-reply, copilot, translate, KB
  aiModel: string; // optional override; blank = a cheap provider default
  aiKnowledgeBaseOn: string; // "true" / "" — direct auto-reply answers from Knowledge base entries
  aiCopilotOn: string; // "true" / "" — "✨ Suggest reply" button for agents
  aiTranslateOn: string; // "true" / "" — "✨ Rewrite / translate" in the composer
  aiTranslateLanguage: string; // the non-English language the composer offers, e.g. "Nepali", "Spanish". Blank = English-only.
  aiAgentRules: string; // free-text system-prompt instructions — the AI's "brain"/rules, applied to direct auto-reply + copilot
  aiTemplatesOn: string; // "true" / "" — direct auto-reply may send an approved template instead of writing free text
  aiMemoryOn: string; // "true" / "" — direct auto-reply sees the last N messages of that chat, not just the latest one
  aiMemoryTurns: string; // how many past messages to include when memory is on (stored as a string; parsed + clamped on use)
  // ---- module switches (Admin → Features) ----
  // NOTE: these default to ON, so they must store the literal "false" to switch
  // off — an empty string reads as "unset" and falls back to the env default
  // below, which would make the toggle impossible to turn off.
  aiAutoReplyOn: string; // "false" force-disables AI auto-replies across ALL chats
  chargeGuardOn: string; // "false" disables the WhatsApp Cloud API charge warning modal
  commerceOn: string; // "false" hides products/orders/storefront everywhere
  formsOn: string; // "false" disables chat forms + appointment booking
  growthOn: string; // "false" disables tracked links, QR codes and the website widget
};

const SECRET_FIELDS: (keyof AppConfig)[] = [
  "adminPassword",
  "whatsappToken",
  "waVerifyToken",
  "metaAppSecret",
  "cloudinaryApiKey",
  "cloudinaryApiSecret",
  "vapidPrivateKey",
  "notifyTelegramBotToken",
  "notifyWebhookSecret",
  "internalApiKey",
  "googleClientSecret",
  "workerKey",
  "aiApiKey",
];

// env fallbacks — generic defaults only (no brand-specific values)
const ENV: Record<keyof AppConfig, string> = {
  appName: process.env.NEXT_PUBLIC_APP_NAME || "WhatFree",
  businessNumber: process.env.NEXT_PUBLIC_BUSINESS_NUMBER || "",
  timezone: process.env.DEFAULT_TIMEZONE || "UTC",
  adminPassword: process.env.ADMIN_PASSWORD || "",
  whatsappToken: process.env.WHATSAPP_TOKEN || "",
  whatsappPhoneId: process.env.WHATSAPP_PHONE_ID || "",
  waVerifyToken: process.env.WA_VERIFY_TOKEN || "",
  metaAppSecret: process.env.META_APP_SECRET || "",
  wabaId: process.env.WABA_ID || "",
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || "",
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || "",
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || "",
  webpushContact: process.env.WEBPUSH_CONTACT || "",
  notifyTelegramOn: process.env.NOTIFY_TELEGRAM_ON || "",
  notifyTelegramBotToken: process.env.NOTIFY_TELEGRAM_BOT_TOKEN || "",
  notifyTelegramChatId: process.env.NOTIFY_TELEGRAM_CHAT_ID || "",
  notifyWebhookOn: process.env.NOTIFY_WEBHOOK_ON || "",
  notifyWebhookUrl: process.env.NOTIFY_WEBHOOK_URL || "",
  notifyWebhookSecret: process.env.NOTIFY_WEBHOOK_SECRET || "",
  rpId: process.env.RP_ID || "",
  webauthnOrigin: process.env.WEBAUTHN_ORIGIN || "",
  accountLinkApi: process.env.ACCOUNT_LINK_API || "",
  internalApiKey: process.env.INTERNAL_API_KEY || "",
  googleAuthOn: process.env.GOOGLE_AUTH_ON || "",
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  workerKey: process.env.INTERNAL_WORKER_KEY || "",
  aiProvider: process.env.AI_PROVIDER || "openai",
  aiApiKey: process.env.AI_API_KEY || "",
  aiModel: process.env.AI_MODEL || "",
  aiKnowledgeBaseOn: "",
  aiCopilotOn: "",
  aiTranslateOn: "",
  // Blank by default: an open-source install shouldn't presume the operator's
  // local language. Set it in Admin → AI provider to get a second one-tap
  // translate option beside "Translate to English".
  aiTranslateLanguage: process.env.AI_TRANSLATE_LANGUAGE || "",
  aiAgentRules: "",
  aiTemplatesOn: "",
  aiMemoryOn: "",
  aiMemoryTurns: "",
  aiAutoReplyOn: process.env.AI_AUTO_REPLY_ON || "true",
  chargeGuardOn: process.env.CHARGE_GUARD_ON || "true",
  commerceOn: process.env.COMMERCE_ON || "true",
  formsOn: process.env.FORMS_ON || "true",
  growthOn: process.env.GROWTH_ON || "true",
};

const KEYS = Object.keys(ENV) as (keyof AppConfig)[];

// ---- encryption ----
// Key derives from CONFIG_ENC_KEY if set (so you can rotate your MongoDB URI
// without losing saved secrets), otherwise from MONGODB_URI (zero-config default).
const encKey = crypto
  .createHash("sha256")
  .update(process.env.CONFIG_ENC_KEY || process.env.MONGODB_URI || "insecure-dev-key")
  .digest();

if (!process.env.CONFIG_ENC_KEY) {
  console.warn(
    "[config] CONFIG_ENC_KEY is not set — stored secrets are encrypted with a key derived from MONGODB_URI. Set CONFIG_ENC_KEY to decouple at-rest encryption from the connection string.",
  );
}
function enc(v: string): string {
  if (!v) return "";
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", encKey, iv);
  const ct = Buffer.concat([c.update(v, "utf8"), c.final()]);
  return (
    "enc:" +
    iv.toString("base64") +
    ":" +
    c.getAuthTag().toString("base64") +
    ":" +
    ct.toString("base64")
  );
}
function dec(v: string): string {
  if (!v || !v.startsWith("enc:")) return v || "";
  try {
    const [, iv, tag, ct] = v.split(":");
    const d = crypto.createDecipheriv("aes-256-gcm", encKey, Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
  } catch {
    return "";
  }
}

// ---- cached read ----
let cache: { at: number; cfg: AppConfig } | null = null;
const TTL_MS = 20_000;

export async function getAppConfig(): Promise<AppConfig> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.cfg;
  let saved: Partial<Record<keyof AppConfig, string>> = {};
  try {
    const db = await getDb();
    const doc = (await db.collection("wa_config").findOne({ _id: "app" as never })) as Record<
      string,
      string
    > | null;
    if (doc) saved = doc;
  } catch {
    /* DB unreachable — fall back to env */
  }

  const cfg = {} as AppConfig;
  for (const k of KEYS) {
    const raw = saved[k];
    const val = raw != null && raw !== "" ? (SECRET_FIELDS.includes(k) ? dec(raw) : raw) : ENV[k];
    cfg[k] = val;
  }
  cache = { at: Date.now(), cfg };
  return cfg;
}

export function bustConfigCache() {
  cache = null;
}

// ---- write (admin only; caller must check auth) ----
export async function saveAppConfig(patch: Partial<Record<keyof AppConfig, string>>) {
  const set: Record<string, string> = {};
  for (const k of KEYS) {
    if (patch[k] === undefined) continue;
    const v = String(patch[k] ?? "");
    set[k] = SECRET_FIELDS.includes(k) && v ? enc(v) : v;
  }
  if (Object.keys(set).length === 0) return;
  const db = await getDb();
  await db
    .collection("wa_config")
    .updateOne({ _id: "app" as never }, { $set: set }, { upsert: true });
  bustConfigCache();
}

// Safe view for the admin UI: secrets never leave the server in plaintext —
// they're shown as "set" / "not set" so you can tell what's configured.
export async function getAppConfigMasked() {
  const cfg = await getAppConfig();
  const out: Record<string, string | boolean> = {};
  for (const k of KEYS) {
    out[k] = SECRET_FIELDS.includes(k) ? !!cfg[k] : cfg[k];
  }
  return out;
}

export { SECRET_FIELDS, KEYS };
