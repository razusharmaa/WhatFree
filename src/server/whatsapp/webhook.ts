// Inbound WhatsApp pipeline. The app's backend owns the whole flow for a webhook
// event: log the message, fan out push notifications, honour block / opt-out /
// away / AI-off rules, optionally resolve account-linking codes, and (when an AI
// backend is configured) generate and send the auto-reply. Delivery-status events
// upgrade the stored tick state. All configuration is runtime (DB with env fallback).
//
// The route handler (app/api/wa-webhook/route.ts) is a thin adapter over this module.
import crypto from "crypto";
import webpush from "web-push";
import { ObjectId } from "mongodb";
import type { Db } from "mongodb";
import { getDb } from "@/server/db/mongo";
import {
  sendTemplateMessage,
  logTemplateSend,
  type SavedTemplate,
} from "@/server/whatsapp/templates";
// Aliased so every existing `sendText(...)` call site below keeps working
// unchanged — the implementation now lives in one shared place (client.ts)
// instead of a private copy duplicated in this module.
import { sendPlainText as sendText, getWaCreds } from "@/server/whatsapp/client";
import { createOrderFromProductTap, createOrderFromMetaCart } from "@/server/commerce/orders";
import { getProduct, findVariant, hasOptions, displayPrice } from "@/server/commerce/products";
import {
  buildVariantMessage,
  buildConfirmMessage,
  productUrl,
} from "@/server/commerce/product-message";
import { getBaseUrl } from "@/server/config/base-url";
import { isCommerceOn, isFormsOn, isGrowthOn } from "@/server/config/features";
import { attributeAd, attributeFromText } from "@/server/growth/attribution";
import { recordBillableConversation } from "@/server/analytics/billing";
import { listForms, matchFormTrigger } from "@/server/forms/forms";
import { handleFormMessage, startForm } from "@/server/forms/form-engine";
import { getBooking, matchesBookingTrigger } from "@/server/booking/booking";
import { handleBookingTap, startBooking } from "@/server/booking/booking-engine";
import { getAiConfig, askAi, askDirectAi } from "@/server/config/ai-config";
import { getAppConfig } from "@/server/config/app-config";
import { reopenOnInbound, autoRouteConversation } from "@/server/inbox/conversation";
import {
  getAutomation,
  matchKeywordRule,
  matchesHandoff,
  bumpKeywordHit,
} from "@/server/inbox/automation";

let warnedUnsigned = false;

/**
 * Verify Meta's X-Hub-Signature-256 HMAC over the raw request body.
 * Safe rollout: when no app secret is configured we log once and allow the
 * request (so a live webhook never breaks); once the secret is set, every
 * unsigned/mismatched request is rejected.
 * @returns true if the request may proceed, false if it must be rejected (403).
 */
export async function verifyWebhookSignature(
  rawBody: string,
  header: string | null,
): Promise<boolean> {
  const { metaAppSecret } = await getAppConfig();
  if (!metaAppSecret) {
    if (!warnedUnsigned) {
      console.warn(
        "[wa-webhook] META_APP_SECRET is not set — webhook requests are NOT signature-verified. Set it in Admin settings to enforce.",
      );
      warnedUnsigned = true;
    }
    return true; // fail-open until the secret is configured
  }
  const expected =
    "sha256=" + crypto.createHmac("sha256", metaAppSecret).update(rawBody, "utf8").digest("hex");
  const got = header || "";
  if (got.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  } catch {
    return false;
  }
}

/** Delivery-status precedence so a late "delivered" never overwrites "read". */
const RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3, failed: 4 };

export type StatusEvent = {
  id?: string;
  status?: string;
  timestamp?: string;
  errors?: { title?: string; message?: string; error_data?: { details?: string } }[];
  /**
   * Meta bills per 24-hour CONVERSATION, not per message (#58). These two
   * objects ride along on status events and are the only place the category
   * and billability are ever disclosed — so they're captured here or not at all.
   */
  conversation?: {
    id?: string;
    expiration_timestamp?: string;
    origin?: { type?: string };
  };
  pricing?: {
    billable?: boolean;
    pricing_model?: string;
    category?: string;
  };
};

export type WaMessage = {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  image?: { id?: string; caption?: string };
  document?: { id?: string; filename?: string; caption?: string };
  audio?: { id?: string; voice?: boolean };
  video?: { id?: string; caption?: string };
  sticker?: { id?: string };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  contacts?: { name?: { formatted_name?: string }; phones?: { phone?: string }[] }[];
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string };
  };
  // Native Meta-catalog cart (only arrives when a Commerce Manager catalog is connected)
  order?: {
    catalog_id?: string;
    product_items?: {
      product_retailer_id?: string;
      quantity?: number;
      item_price?: number;
      currency?: string;
    }[];
  };
  reaction?: { message_id?: string; emoji?: string };
  /**
   * Click-to-WhatsApp ads (#53): Meta attaches this to the FIRST message when
   * the conversation started from an ad. It's the only trustworthy ad
   * attribution signal — there's no referrer on a normal wa.me click.
   */
  referral?: {
    source_url?: string;
    source_id?: string;
    source_type?: string;
    headline?: string;
    body?: string;
    ctwa_clid?: string;
  };
};

/**
 * Answer Meta's subscription handshake.
 * @returns the `hub.challenge` string to echo back when the verify token matches, else `null`.
 */
export async function verifyWebhookChallenge(params: URLSearchParams): Promise<string | null> {
  const { waVerifyToken } = await getAppConfig();
  if (
    params.get("hub.mode") === "subscribe" &&
    params.get("hub.verify_token") === (waVerifyToken || "change-me-verify-token")
  ) {
    return params.get("hub.challenge") || "";
  }
  return null;
}

/** Split a raw webhook payload into delivery-status events and inbound messages. */
export function parseWebhookBody(body: { entry?: unknown[] }): {
  statuses: StatusEvent[];
  inbound: { msg: WaMessage; name: string }[];
} {
  const statuses: StatusEvent[] = [];
  const inbound: { msg: WaMessage; name: string }[] = [];
  for (const entry of (body.entry as { changes?: { value?: Record<string, unknown> }[] }[]) || []) {
    for (const change of entry.changes || []) {
      const v = change?.value as
        | {
            statuses?: StatusEvent[];
            messages?: WaMessage[];
            contacts?: { profile?: { name?: string } }[];
          }
        | undefined;
      if (v?.statuses?.length) statuses.push(...v.statuses);
      if (v?.messages?.length) {
        const name = v?.contacts?.[0]?.profile?.name || "";
        for (const m of v.messages) inbound.push({ msg: m, name });
      }
    }
  }
  return { statuses, inbound };
}

/**
 * Apply delivery-status events to both direct chats and broadcast messages.
 * Upgrade-only by rank; never throws (Meta retries aggressively on any error).
 */
export async function applyStatusEvents(statuses: StatusEvent[]): Promise<void> {
  try {
    const db = await getDb();
    for (const s of statuses) {
      const rank = RANK[s.status || ""] || 0;
      if (!s.id || !rank) continue;
      const err = s.errors?.[0];
      const errText = err
        ? `${err.title || err.message || "failed"}${err.error_data?.details ? ` — ${err.error_data.details}` : ""}`.slice(
            0,
            300,
          )
        : "";
      const upgrade = [
        {
          $set: {
            statusRank: { $max: [{ $ifNull: ["$statusRank", 0] }, rank] },
            status: {
              $cond: [{ $gte: [rank, { $ifNull: ["$statusRank", 0] }] }, s.status, "$status"],
            },
            ...(rank === 4 && errText ? { statusError: errText } : {}),
          },
        },
      ];
      await db.collection("wachats").updateOne({ wamid: s.id }, upgrade);
      await db.collection("wa_campaign_msgs").updateOne({ wamid: s.id }, upgrade);
      await recordBillableConversation(s).catch(() => {});
    }
  } catch {
    /* never fail the webhook — Meta retries aggressively */
  }
}

/** Push notification to every enrolled device (fires even when the app is closed). */
async function sendPush(db: Db, title: string, body: string) {
  const cfg = await getAppConfig();
  if (!cfg.vapidPublicKey || !cfg.vapidPrivateKey) return;
  // Accept a plain email in settings and normalize to the mailto: form the push spec requires.
  const rawContact = (cfg.webpushContact || "").trim();
  const contact = !rawContact
    ? "mailto:admin@example.com"
    : rawContact.startsWith("mailto:")
      ? rawContact
      : `mailto:${rawContact}`;
  webpush.setVapidDetails(contact, cfg.vapidPublicKey, cfg.vapidPrivateKey);
  // Capped: this runs per inbound message, and each sub is an outbound HTTP
  // call. Dead endpoints self-prune on 404/410 below, so the real count is
  // "devices the team registered" — the limit is just a blast-radius guard.
  const subs = await db.collection("wa_push_subs").find({}).limit(200).toArray();
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: s.keys },
          JSON.stringify({ title, body: body.slice(0, 120), tag: "wa-" + title, url: "/" }),
        );
      } catch (e) {
        const code = (e as { statusCode?: number })?.statusCode;
        if (code === 404 || code === 410)
          await db.collection("wa_push_subs").deleteOne({ endpoint: s.endpoint });
      }
    }),
  );
}

/**
 * Post a prebuilt interactive commerce payload (variant picker / confirmation)
 * and mirror it into the conversation so agents see what the customer saw.
 */
async function sendCommerceInteractive(
  to: string,
  payload: object,
  logText: string,
  imageUrl = "",
) {
  const { token, graphUrl } = await getWaCreds();
  const res = await fetch(graphUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone: to,
    name: "",
    direction: "out",
    by: "bot",
    type: imageUrl ? "image" : "text",
    imageUrl,
    mediaId: "",
    text: logText,
    wamid: data?.messages?.[0]?.id || "",
    status: res.ok ? "sent" : "failed",
    statusRank: res.ok ? 1 : 4,
    createdAt: new Date().toISOString(),
  });
  return res.ok;
}

/**
 * Commerce (Service G): a customer tapped a button/list row on a product message.
 *   "order:<productId>"             → order it (or ask which variant first)
 *   "order:<productId>:<variantId>" → order that exact size/colour
 *   "info:<productId>"              → send the product's description
 */
async function handleProductButtonTap(from: string, tappedId: string) {
  const [action, productId, variantId] = tappedId.split(":");
  if (action === "order") {
    const result = await createOrderFromProductTap(from, productId, variantId);

    // The product has options and the customer hasn't picked one yet — send the
    // size/colour list instead of guessing.
    if (result === "needs-variant") {
      const product = await getProduct(productId);
      if (product) {
        const baseUrl = await getBaseUrl();
        await sendCommerceInteractive(
          from,
          buildVariantMessage(from, product, baseUrl),
          `${product.name} — choose an option`,
        );
      }
      return;
    }
    if (result === "out-of-stock") {
      await sendText(
        from,
        "😔 Sorry, that one is currently out of stock. We'll let you know when it's back!",
      );
    } else if (typeof result === "string") {
      await sendText(from, "😔 Sorry, that product is no longer available.");
    }
    // success path: createOrder already messaged the customer + logged the chat note
    return;
  }
  // "info:" — describe the product
  const product = await getProduct(productId);
  const baseUrl = await getBaseUrl();
  const link = product ? productUrl(baseUrl, product) : "";
  const detail = product
    ? [
        product.name,
        product.description || "No further details — ask us anything!",
        "",
        `Price: ${displayPrice(product)}`,
        ...(hasOptions(product)
          ? product.options.map((o) => `${o.name}: ${o.values.join(", ")}`)
          : []),
        ...(product.inStock ? [] : ["⚠️ Currently out of stock"]),
        ...(link ? ["", `🔗 ${link}`] : []),
      ].join("\n")
    : "😔 Sorry, that product is no longer available.";
  const r = await sendText(from, detail);
  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone: from,
    name: "",
    direction: "out",
    by: "bot",
    type: "text",
    mediaId: "",
    text: detail,
    wamid: r.wamid,
    status: r.ok ? "sent" : "failed",
    statusRank: r.ok ? 1 : 4,
    createdAt: new Date().toISOString(),
  });
}

/**
 * A customer who tapped "Order on WhatsApp" on a public product page arrives
 * with a prefilled message carrying a reference token: [#<productId>] or
 * [#<productId>.<variantId>]. We answer with a one-tap confirmation card rather
 * than creating the order silently — the customer stays in control, and the
 * card re-checks live price and stock.
 */
const PRODUCT_REF = /\[#([a-f\d]{24})(?:\.([a-z0-9-]{1,60}))?\]/i;

async function handleProductLinkRef(from: string, text: string): Promise<boolean> {
  const m = text.match(PRODUCT_REF);
  if (!m) return false;
  const product = await getProduct(m[1]);
  if (!product || !product.active) return false;

  const variant = findVariant(product, m[2] || null);
  const baseUrl = await getBaseUrl();
  await sendCommerceInteractive(
    from,
    buildConfirmMessage(from, product, variant, baseUrl),
    `${product.name}${variant ? ` (${variant.label})` : ""} — confirm order?`,
    product.imageUrl,
  );
  return true;
}

/**
 * Send an interactive quick-reply message: body text + up to 3 tappable
 * buttons (#27). Tapping one comes back through the webhook as a normal text.
 */
async function sendButtons(to: string, body: string, buttons: string[]) {
  const cfg = await getAppConfig();
  const res = await fetch(`https://graph.facebook.com/v21.0/${cfg.whatsappPhoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.whatsappToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: body.slice(0, 1024) },
        action: {
          buttons: buttons.slice(0, 3).map((title, i) => ({
            type: "reply",
            reply: { id: `qr_${i}`, title: title.slice(0, 20) },
          })),
        },
      },
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, wamid: data?.messages?.[0]?.id || "", error: data?.error?.message || "" };
}

/** Send an image (hosted URL) with an optional caption. */
async function sendImageLink(to: string, url: string, caption: string) {
  const cfg = await getAppConfig();
  const res = await fetch(`https://graph.facebook.com/v21.0/${cfg.whatsappPhoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.whatsappToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "image",
      image: { link: url, ...(caption ? { caption: caption.slice(0, 1024) } : {}) },
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, wamid: data?.messages?.[0]?.id || "", error: data?.error?.message || "" };
}

/**
 * Process a single inbound message end-to-end: dedupe, log, notify, and apply the
 * block / account-linking / opt-out / greeting / away / AI reply rules in order.
 * Swallows nothing meaningful — callers wrap it so one bad message can't kill a batch.
 */
export async function handleInboundMessage(msg: WaMessage, name: string) {
  const from = msg.from || "";
  const wamid = msg.id || "";
  if (!from) return;
  const db = await getDb();
  const chats = db.collection("wachats");

  // Reactions: attach the emoji to the message it targets (empty emoji = removed).
  // Never log a row for it and never wake the AI.
  if (msg.type === "reaction") {
    const target = msg.reaction?.message_id;
    if (target) {
      const emoji = msg.reaction?.emoji || "";
      await chats.updateOne(
        { wamid: target },
        emoji ? { $set: { reaction: emoji } } : { $unset: { reaction: "" } },
      );
    }
    return;
  }

  // Meta retries webhooks — never process the same message twice.
  if (wamid && (await chats.findOne({ wamid, direction: "in" }, { projection: { _id: 1 } })))
    return;

  // Every customer-visible message kind is understood. Location and shared
  // contacts have no media — they become rich text (with a maps link).
  // Tapped quick-reply buttons/lists ("interactive") become plain text of the
  // tapped title, so keyword rules and the AI see them like typed words.
  const kind = msg.type || "";
  const type =
    kind === "image" ||
    kind === "text" ||
    kind === "document" ||
    kind === "audio" ||
    kind === "video" ||
    kind === "sticker"
      ? kind
      : kind === "location" || kind === "contacts" || kind === "interactive" || kind === "order"
        ? "text"
        : "other";
  const filename =
    kind === "document" ? String(msg.document?.filename || "file").slice(0, 120) : "";

  let text: string;
  switch (kind) {
    case "text":
      text = String(msg.text?.body || "").slice(0, 2000);
      break;
    case "image":
      text = String(msg.image?.caption || "📷 Photo").slice(0, 500);
      break;
    case "document":
      text = `📄 ${filename}`;
      break;
    case "audio":
      text = msg.audio?.voice ? "🎤 Voice message" : "🎵 Audio";
      break;
    case "video":
      text = String(msg.video?.caption || "🎥 Video").slice(0, 500);
      break;
    case "sticker":
      text = "💟 Sticker";
      break;
    case "location": {
      const { latitude, longitude, name: locName, address } = msg.location || {};
      const label = [locName, address].filter(Boolean).join(", ") || "Shared location";
      text = `📍 ${label}\nhttps://www.google.com/maps?q=${latitude},${longitude}`;
      break;
    }
    case "contacts": {
      const cards = (msg.contacts || []).map((c) => {
        const nm = c.name?.formatted_name || "Contact";
        const ph = (c.phones || [])
          .map((p) => p.phone)
          .filter(Boolean)
          .join(", ");
        return ph ? `${nm} (${ph})` : nm;
      });
      text = `👤 ${cards.join(" · ") || "Contact card"}`.slice(0, 1000);
      break;
    }
    case "interactive":
      text =
        String(
          msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || "",
        ).slice(0, 200) || "[button]";
      break;
    case "order": {
      const n = (msg.order?.product_items || []).reduce((a, i) => a + (i.quantity || 0), 0);
      text = `🛒 Sent a cart (${n} item${n === 1 ? "" : "s"})`;
      break;
    }
    default:
      text = "[The customer sent an unsupported message type — ask them to type their question]";
  }

  const mediaId =
    kind === "image"
      ? msg.image?.id || ""
      : kind === "document"
        ? msg.document?.id || ""
        : kind === "audio"
          ? msg.audio?.id || ""
          : kind === "video"
            ? msg.video?.id || ""
            : kind === "sticker"
              ? msg.sticker?.id || ""
              : "";
  const now = Date.now();

  // First message ever from this number? (checked before inserting)
  const isFirstContact = !(await chats.findOne({ phone: from }, { projection: { _id: 1 } }));

  await chats.insertOne({
    phone: from,
    name,
    direction: "in",
    by: "customer",
    type: type === "other" ? "text" : type,
    mediaId,
    ...(filename ? { filename } : {}),
    text: type === "other" ? "[unsupported message type]" : text,
    wamid,
    createdAt: new Date(now).toISOString(),
  });

  const settings = await db.collection("wa_settings").findOne({ phone: from });

  // Team workflow (Service A): a customer reply always re-opens the chat and
  // wakes any snooze; brand-new/unowned chats get auto-assigned per the routing
  // rules. Both are best-effort — never allowed to break message ingestion.
  await reopenOnInbound(db, from).catch(() => {});
  await autoRouteConversation(db, from, type === "text" ? text : "");

  if (!settings?.muted) {
    await sendPush(
      db,
      settings?.customName || name || "+" + from,
      type === "image" ? "📷 Photo" : text,
    ).catch(() => {});
  }

  // ---- Growth attribution (Service I, #53/#54) ---------------------------
  // Runs before any auto-reply so the source is recorded even if the customer
  // never gets a reply. First-touch only — see attribution.ts.
  if (await isGrowthOn()) {
    if (msg.referral) {
      await attributeAd(from, msg.referral).catch(() => {});
    } else if (type === "text" && text) {
      await attributeFromText(from, text).catch(() => {});
    }
  }

  // Blocked contact: log only, nothing else.
  if (settings?.blocked) return;

  // ---- Commerce intake (Service G) — runs BEFORE automation/AI so order
  // actions are never answered by a keyword rule or the chatbot. Skipped
  // entirely when the Commerce module is switched off (Admin → Features), so
  // those messages fall through to normal chat handling. -------------------
  if (await isCommerceOn()) {
    // 1. Product-message taps carry structured ids: "order:<id>[:<variantId>]" /
    //    "info:<id>". Buttons AND list rows (the variant picker) come back here.
    const tappedId =
      kind === "interactive"
        ? String(msg.interactive?.button_reply?.id || msg.interactive?.list_reply?.id || "")
        : "";
    if (tappedId.startsWith("order:") || tappedId.startsWith("info:")) {
      await handleProductButtonTap(from, tappedId).catch(() => {});
      return;
    }
    // 2. Arrived from a public product link (/p/<slug> → "Order on WhatsApp"):
    //    the prefilled text carries [#productId.variantId] → confirmation card.
    if (type === "text" && text && (await handleProductLinkRef(from, text).catch(() => false))) {
      return;
    }
    // 3. Native Meta-catalog carts (only arrive when Commerce Manager is connected).
    if (kind === "order" && msg.order) {
      await createOrderFromMetaCart(from, msg.order).catch(() => {});
      return; // createOrder already confirms to the customer + logs to the chat
    }
  }

  // ---- Chat forms (Service H, #49) ---------------------------------------
  // An in-progress form owns the conversation: its questions must capture the
  // reply before any keyword rule or the AI can answer it. Runs after commerce
  // so an order tap still wins, and is skipped when the module is off.
  if (await isFormsOn()) {
    const formTapId =
      kind === "interactive"
        ? String(msg.interactive?.button_reply?.id || msg.interactive?.list_reply?.id || "")
        : "";

    // Booking taps are stateless ids — check them before the form session so a
    // "pick a time" tap is never swallowed by an unrelated open form.
    if (await handleBookingTap(from, formTapId).catch(() => false)) return;

    if (await handleFormMessage(from, text, formTapId).catch(() => false)) return;

    // No session running — does this message start a form or a booking?
    if (type === "text" && text) {
      const form = matchFormTrigger(text, await listForms(true));
      if (form) {
        await startForm(from, form).catch(() => {});
        return;
      }
      const booking = await getBooking();
      if (matchesBookingTrigger(text, booking)) {
        await startBooking(from, booking).catch(() => {});
        return;
      }
    }
  }

  // Account-security codes: FLOW- (verify a number) or FLOWR- (password reset).
  // OPTIONAL integration with an external account system — only active when
  // accountLinkApi + internalApiKey are configured. Off in a stock install.
  const appCfg = await getAppConfig();
  if (
    appCfg.accountLinkApi &&
    appCfg.internalApiKey &&
    type === "text" &&
    /^FLOWR?-[A-Z0-9]{4,8}$/i.test(text.trim())
  ) {
    const isReset = /^FLOWR-/i.test(text.trim());
    let replyText = isReset
      ? "❌ That reset code is invalid or expired. Please start the reset again from the website."
      : "❌ That code is invalid or expired. Please get a fresh code from your account settings.";
    try {
      const r = await fetch(`${appCfg.accountLinkApi}/users/internal/whatsapp-verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-internal-key": appCfg.internalApiKey },
        body: JSON.stringify({ phone: from, code: text.trim().toUpperCase() }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.data?.action === "link") {
        replyText = `✅ Verified! This WhatsApp number is now confirmed on your account *${d.data.username}*. You can use it to recover your password anytime. 🔒`;
      } else if (r.ok && d?.data?.action === "reset") {
        replyText =
          "✅ Verified! Go back to the website — you can set your new password on the page you started from. 🔑";
      } else if (r.status === 409) {
        replyText = "⚠️ " + (d?.message || "This code was issued for a different number.");
      }
    } catch {
      replyText = "Sorry, verification is temporarily unavailable — please try again in a minute.";
    }
    const s = await sendText(from, replyText);
    await chats.insertOne({
      phone: from,
      name,
      direction: "out",
      by: "bot",
      type: "text",
      mediaId: "",
      text: replyText,
      wamid: s.wamid,
      status: s.ok ? "sent" : "failed",
      statusRank: s.ok ? 1 : 4,
      createdAt: new Date().toISOString(),
    });
    return;
  }

  // Broadcast opt-out keywords (kept out of the AI entirely).
  if (type === "text") {
    const kw = text.trim().toLowerCase();
    if (["stop", "unsubscribe"].includes(kw)) {
      await db
        .collection("wa_settings")
        .updateOne({ phone: from }, { $set: { phone: from, optedOut: true } }, { upsert: true });
      const r = await sendText(
        from,
        "You've been unsubscribed from our broadcast messages. Reply START anytime to opt back in. 🙏",
      );
      await chats.insertOne({
        phone: from,
        name,
        direction: "out",
        by: "bot",
        type: "text",
        mediaId: "",
        text: "You've been unsubscribed from our broadcast messages. Reply START anytime to opt back in. 🙏",
        wamid: r.wamid,
        status: r.ok ? "sent" : "failed",
        statusRank: r.ok ? 1 : 4,
        createdAt: new Date().toISOString(),
      });
      return;
    }
    if (["start", "subscribe"].includes(kw) && settings?.optedOut) {
      await db.collection("wa_settings").updateOne({ phone: from }, { $set: { optedOut: false } });
      const r = await sendText(from, "Welcome back! You'll receive our updates again. ✅");
      await chats.insertOne({
        phone: from,
        name,
        direction: "out",
        by: "bot",
        type: "text",
        mediaId: "",
        text: "Welcome back! You'll receive our updates again. ✅",
        wamid: r.wamid,
        status: r.ok ? "sent" : "failed",
        statusRank: r.ok ? 1 : 4,
        createdAt: new Date().toISOString(),
      });
      return;
    }
  }

  const config = await db.collection("wa_config").findOne({ _id: "business" as never });

  // Greeting message for brand-new customers (like WhatsApp Business). With
  // quick-reply buttons configured (#26) it becomes an interactive menu.
  if (isFirstContact && config?.greetingOn && config?.greetingText) {
    const greetButtons = (Array.isArray(config.greetingButtons) ? config.greetingButtons : [])
      .map((b: unknown) => String(b || "").trim())
      .filter(Boolean)
      .slice(0, 3);
    const g =
      greetButtons.length > 0
        ? await sendButtons(from, String(config.greetingText), greetButtons)
        : await sendText(from, String(config.greetingText));
    await chats.insertOne({
      phone: from,
      name,
      direction: "out",
      by: "bot",
      type: "text",
      mediaId: "",
      text: String(config.greetingText),
      ...(greetButtons.length > 0 ? { buttons: greetButtons } : {}),
      wamid: g.wamid,
      status: g.ok ? "sent" : "failed",
      statusRank: g.ok ? 1 : 4,
      createdAt: new Date(now + 1).toISOString(),
    });
  }

  // ---- Automation (Service D) — runs on typed text AND tapped buttons. ----
  if (type === "text") {
    const auto = await getAutomation();

    // Human handoff (#30): stop the bot, give the chat an owner, alert the team.
    if (matchesHandoff(text, auto.handoff)) {
      await db
        .collection("wa_settings")
        .updateOne(
          { phone: from },
          { $set: { phone: from, aiEnabled: false, status: "open" } },
          { upsert: true },
        );
      await autoRouteConversation(db, from, text); // owner via routing rules / round-robin
      await sendPush(
        db,
        "🙋 Agent requested",
        `${settings?.customName || name || "+" + from} wants to talk to a human`,
      ).catch(() => {});
      const h = await sendText(from, auto.handoff.reply);
      await chats.insertOne({
        phone: from,
        name,
        direction: "out",
        by: "bot",
        type: "text",
        mediaId: "",
        text: auto.handoff.reply,
        wamid: h.wamid,
        status: h.ok ? "sent" : "failed",
        statusRank: h.ok ? 1 : 4,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    // Keyword auto-replies (#25): first matching rule answers instantly, 24/7.
    const m = matchKeywordRule(text, auto.rules);
    if (m) {
      const { rule, index } = m;
      bumpKeywordHit(db, index).catch(() => {});
      const r = rule.imageUrl
        ? await sendImageLink(from, rule.imageUrl, rule.replyText)
        : rule.buttons.length > 0
          ? await sendButtons(from, rule.replyText, rule.buttons)
          : await sendText(from, rule.replyText);
      await chats.insertOne({
        phone: from,
        name,
        direction: "out",
        by: "bot",
        type: rule.imageUrl ? "image" : "text",
        mediaId: "",
        ...(rule.imageUrl ? { imageUrl: rule.imageUrl } : {}),
        ...(!rule.imageUrl && rule.buttons.length > 0 ? { buttons: rule.buttons } : {}),
        text: rule.replyText || "📷 Photo",
        wamid: r.wamid,
        status: r.ok ? "sent" : "failed",
        statusRank: r.ok ? 1 : 4,
        createdAt: new Date().toISOString(),
      });
      return; // answered — never fall through to the AI
    }
  }

  // AI off for this chat: away message outside business hours (max once / 12h), then stop.
  if (settings?.aiEnabled === false) {
    if (config?.awayOn && config?.awayText) {
      const tz = String(config.timezone || appCfg.timezone || "UTC");
      const npt = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date());
      const start = String(config.awayStart || "21:00"),
        end = String(config.awayEnd || "09:00");
      const isAway = start > end ? npt >= start || npt < end : npt >= start && npt < end;
      const lastAway = settings?.lastAwayAt ? new Date(settings.lastAwayAt).getTime() : 0;
      if (isAway && Date.now() - lastAway > 12 * 3600 * 1000) {
        const a = await sendText(from, String(config.awayText));
        await chats.insertOne({
          phone: from,
          name,
          direction: "out",
          by: "bot",
          type: "text",
          mediaId: "",
          text: String(config.awayText),
          wamid: a.wamid,
          status: a.ok ? "sent" : "failed",
          statusRank: a.ok ? 1 : 4,
          createdAt: new Date().toISOString(),
        });
        await db
          .collection("wa_settings")
          .updateOne({ phone: from }, { $set: { lastAwayAt: new Date().toISOString() } });
      }
    }
    return;
  }

  // Photos: log them for manual handling only — no AI, no auto-reply.
  if (type === "image") return;

  // Spam guard: max 12 inbound messages per 10 minutes per number.
  const since = new Date(now - 600000).toISOString();
  const recent = await chats.countDocuments({
    phone: from,
    direction: "in",
    createdAt: { $gte: since },
  });
  if (recent >= 12) return;

  // Ask the configured AI backend (Settings → AI Integration). Mode "off" = a
  // plain manual inbox: log the message and send nothing automatically.
  const aiCfg = await getAiConfig(db);
  if (aiCfg.mode === "off") return;

  // Exactly ONE auto-reply path runs per message: "direct" calls the LLM
  // provider straight from this app; anything else (n8n/webhook) forwards to
  // the configured URL. The single `mode` radio makes the two mutually
  // exclusive — there's no configuration that fires both for one message.
  let reply = "";
  let templateId = "";
  if (aiCfg.mode === "direct") {
    const result = await askDirectAi({ from, name, text, wamid });
    reply = result.text;
    templateId = result.templateId;
  } else {
    reply = await askAi(aiCfg, { from, name, text, wamid });
  }

  // The AI chose to send an approved template instead of writing free text
  // (Service E — "let AI send templates"). Send it exactly like a manual
  // /shortcut send, then stop — never falls through to the plain-text path.
  if (templateId) {
    const tplDoc = await db.collection("wa_templates").findOne({ _id: new ObjectId(templateId) });
    if (tplDoc) {
      const tpl = tplDoc as unknown as SavedTemplate;
      const s = await sendTemplateMessage(from, tpl);
      await logTemplateSend(from, tpl, s.wamid, s.ok, "bot");
      return;
    }
    // Template vanished between selection and send (rare) — fall back to fallback text below.
  }

  if (!reply) {
    if (!aiCfg.sendFallbackOnError || !aiCfg.fallback) return; // stay silent, leave for manual reply
    reply = aiCfg.fallback;
  }

  const r = await sendText(from, reply);
  await chats.insertOne({
    phone: from,
    name,
    direction: "out",
    by: "bot",
    type: "text",
    mediaId: "",
    text: reply.slice(0, 4000),
    wamid: r.wamid,
    status: r.ok ? "sent" : "failed",
    statusRank: r.ok ? 1 : 4,
    ...(r.ok ? {} : { statusError: r.error }),
    createdAt: new Date().toISOString(),
  });
}
