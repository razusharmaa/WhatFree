// WhatsApp Cloud API charge-risk evaluation (pure — safe on client and server).
//
// Reflects Meta's current per-message pricing rules:
//   1. Customer Service Window (24h): opens/resets on every customer message.
//      Outside 24h (or if the customer never messaged), free-form Cloud API
//      sends fail (#131047) or require a paid template.
//   2. Per-message template billing: Marketing, Utility, and Authentication
//      Meta templates are billed per delivered message (by recipient country),
//      including Utility templates inside the 24h window under late-2026 rules.
//   3. Free Entry Point (72h CTWA): chats opened via a Click-to-WhatsApp Ad
//      (with a business reply inside 24h) waive Meta fees for 72 hours.
//   4. Monthly service allowance: Meta's free service-message tier is capped at
//      1,000 service messages/month per business number (or tracked live via
//      Meta billing status webhooks).

export const CSW_MS = 24 * 60 * 60 * 1000;
export const FEP_MS = 72 * 60 * 60 * 1000;
export const FREE_SERVICE_MONTHLY_LIMIT = 1000;

export type SendKind = "freeform" | "meta-template";

export type ChargeRiskReason =
  "safe" | "never_messaged" | "window_closed" | "template_fee" | "service_quota";

export type ChargeRisk = {
  risky: boolean;
  reason: ChargeRiskReason;
  title: string;
  summary: string;
  detail: string;
  windowOpen: boolean;
  freeEntryActive: boolean;
  hoursSinceInbound: number | null;
};

export type ChargeRiskInput = {
  kind: SendKind;
  /** ISO timestamp of the contact's most recent inbound message, or "" / null if none. */
  lastInboundAt?: string | null;
  /** ISO timestamp when this contact arrived via a Click-to-WhatsApp ad (if applicable). */
  adEntryAt?: string | null;
  /** Number of outbound service messages sent this UTC month across the business number. */
  monthlyServiceCount?: number;
  /** True when Meta's status webhook already reported a billable service event this month. */
  billableServiceSeenThisMonth?: boolean;
  /** Meta template category when kind === "meta-template" (e.g. MARKETING, UTILITY, AUTHENTICATION). */
  templateCategory?: string;
  /** Recipient count when sending a Meta template broadcast. */
  recipientCount?: number;
  /** Override current epoch ms (for deterministic tests). */
  nowMs?: number;
};

export function formatElapsedHours(hours: number): string {
  if (hours < 1) return "under 1 hour";
  if (hours < 48) {
    const h = Math.floor(hours);
    return `${h} hour${h === 1 ? "" : "s"}`;
  }
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

/**
 * Build a free deep link that opens **WhatsApp Business** specifically:
 *   - Android: `intent://send?...#Intent;scheme=whatsapp;package=com.whatsapp.w4b;...`
 *     (targets the WhatsApp Business APK directly instead of standard WhatsApp,
 *     with `S.browser_fallback_url` back to `wa.me` if Business isn't installed).
 *   - iOS: `whatsapp-smb://send?...` (WhatsApp Business app scheme on iPhone/iPad).
 *   - Desktop / fallback: `https://wa.me/<digits>?text=...`.
 */
export function buildWhatsAppBusinessUrl(phone: string, text?: string, userAgent?: string): string {
  const digits = String(phone || "").replace(/[^\d]/g, "");
  const cleanText = String(text || "")
    .trim()
    .slice(0, 2000);
  const encodedText = cleanText ? encodeURIComponent(cleanText) : "";
  const webBase = digits ? `https://wa.me/${digits}` : "https://wa.me/";
  const webUrl = encodedText ? `${webBase}?text=${encodedText}` : webBase;

  const ua = userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  const params = [
    ...(digits ? [`phone=${digits}`] : []),
    ...(encodedText ? [`text=${encodedText}`] : []),
  ].join("&");
  const query = params ? `?${params}` : "";

  if (/Android/i.test(ua)) {
    return `intent://send${query}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(webUrl)};end`;
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return `whatsapp-smb://send${query}`;
  }
  return webUrl;
}

/**
 * Open the chat directly in the WhatsApp Business app inside a user tap/click.
 * Uses direct navigation (`window.location.href`) for `intent://` / `whatsapp-smb://`
 * because mobile Chrome/Safari block or leave blank tabs on `window.open("_blank")`.
 */
export function openWhatsAppBusiness(phone: string, text?: string): void {
  if (typeof window === "undefined") return;
  const url = buildWhatsAppBusinessUrl(phone, text);
  if (/^(intent|whatsapp-smb):/i.test(url)) {
    window.location.href = url;
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

/** Pick the newest ISO timestamp from an array of inbound timestamps (order-independent). */
export function newestIso(times: readonly string[] | undefined): string {
  if (!times || times.length === 0) return "";
  let best = "";
  for (const t of times) {
    if (t && t > best) best = t;
  }
  return best;
}

/** Evaluate whether sending this WhatsApp Cloud API message may incur Meta charges or fail. */
export function evaluateWhatsAppChargeRisk(input: ChargeRiskInput): ChargeRisk {
  const now = input.nowMs ?? Date.now();
  const lastInMs = input.lastInboundAt ? Date.parse(input.lastInboundAt) : NaN;
  const hasInbound = Number.isFinite(lastInMs) && lastInMs > 0;
  const elapsedMs = hasInbound ? Math.max(0, now - lastInMs) : null;
  const hoursSinceInbound = elapsedMs !== null ? elapsedMs / 3_600_000 : null;
  const windowOpen = elapsedMs !== null && elapsedMs < CSW_MS;

  const adMs = input.adEntryAt ? Date.parse(input.adEntryAt) : NaN;
  const freeEntryActive = Number.isFinite(adMs) && adMs > 0 && now >= adMs && now - adMs < FEP_MS;

  // Meta approved templates (Marketing / Utility / Authentication) are billed per delivered
  // message unless covered by an active single-contact 72h CTWA Free Entry Point.
  if (input.kind === "meta-template") {
    const count = Math.max(1, input.recipientCount ?? 1);
    if (count === 1 && freeEntryActive) {
      return {
        risky: false,
        reason: "safe",
        title: "Free entry point active",
        summary: "Covered by the 72-hour Click-to-WhatsApp ad free window.",
        detail: "",
        windowOpen,
        freeEntryActive: true,
        hoursSinceInbound,
      };
    }
    const cat = (input.templateCategory || "template").toLowerCase();
    const plural = count === 1 ? "1 recipient" : `${count} recipients`;
    return {
      risky: true,
      reason: "template_fee",
      title: "Meta Cloud API may charge for this template",
      summary: `Sending a ${cat} template to ${plural} is billed per delivered message by Meta.`,
      detail:
        "Meta charges per delivered Marketing, Utility, and Authentication template (varies by recipient country). Sending manually from the WhatsApp Business app avoids Cloud API fees.",
      windowOpen,
      freeEntryActive,
      hoursSinceInbound,
    };
  }

  // Free-form messages (text, media, quick-reply, product/booking card):
  // 1) Active 72h CTWA Free Entry Point waives fees.
  if (freeEntryActive && windowOpen) {
    return {
      risky: false,
      reason: "safe",
      title: "Free entry point active",
      summary: "Inside the 24h customer window and 72h Click-to-WhatsApp ad free window.",
      detail: "",
      windowOpen: true,
      freeEntryActive: true,
      hoursSinceInbound,
    };
  }

  // 2) Contact never messaged the business → outside 24h window.
  if (!hasInbound) {
    return {
      risky: true,
      reason: "never_messaged",
      title: "Outside 24-hour free window",
      summary: "This contact has not messaged your business on Cloud API yet.",
      detail:
        "Cloud API free-form messages only work for free within 24 hours of a customer message. Outside that window, Cloud API rejects plain messages (#131047) or requires a paid Meta template. Open WhatsApp Business to message for free instead.",
      windowOpen: false,
      freeEntryActive,
      hoursSinceInbound: null,
    };
  }

  // 3) Last customer message is >= 24h old → 24h window closed.
  if (!windowOpen && hoursSinceInbound !== null) {
    return {
      risky: true,
      reason: "window_closed",
      title: "24-hour free window expired",
      summary: `Last customer message was ${formatElapsedHours(hoursSinceInbound)} ago (over 24 hours).`,
      detail:
        "Meta's free 24-hour Customer Service Window has closed. Sending via Cloud API may fail (#131047) or require a paid template charge. Open WhatsApp Business to reply for free instead.",
      windowOpen: false,
      freeEntryActive,
      hoursSinceInbound,
    };
  }

  // 4) Inside 24h, but monthly free service allowance reached or Meta reported billable service.
  const monthlyCount = input.monthlyServiceCount ?? 0;
  if (input.billableServiceSeenThisMonth || monthlyCount >= FREE_SERVICE_MONTHLY_LIMIT) {
    return {
      risky: true,
      reason: "service_quota",
      title: "Monthly free service allowance reached",
      summary: input.billableServiceSeenThisMonth
        ? "Meta has flagged billable service messages on this number this month."
        : `You have sent ${monthlyCount.toLocaleString()} service messages this month (Meta's free tier is ${FREE_SERVICE_MONTHLY_LIMIT.toLocaleString()}/month).`,
      detail:
        "Additional Cloud API replies may incur per-message service charges depending on your region. Open WhatsApp Business to reply with zero API fee, or force send via API.",
      windowOpen: true,
      freeEntryActive: false,
      hoursSinceInbound,
    };
  }

  return {
    risky: false,
    reason: "safe",
    title: "Free 24-hour window open",
    summary: "Within the 24-hour customer service window.",
    detail: "",
    windowOpen: true,
    freeEntryActive: false,
    hoursSinceInbound,
  };
}
