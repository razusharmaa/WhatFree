import { describe, it, expect } from "vitest";
import {
  buildWhatsAppBusinessUrl,
  evaluateWhatsAppChargeRisk,
  formatElapsedHours,
  newestIso,
  FREE_SERVICE_MONTHLY_LIMIT,
} from "@/lib/wa-pricing";

const NOW = Date.parse("2026-12-19T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

describe("evaluateWhatsAppChargeRisk — WhatsApp Cloud API pricing rules", () => {
  it("allows free-form replies inside the 24-hour customer service window", () => {
    const r = evaluateWhatsAppChargeRisk({
      kind: "freeform",
      lastInboundAt: hoursAgo(2),
      monthlyServiceCount: 150,
      nowMs: NOW,
    });
    expect(r.risky).toBe(false);
    expect(r.reason).toBe("safe");
    expect(r.windowOpen).toBe(true);
  });

  it("flags free-form sends when the 24-hour window has expired", () => {
    const r = evaluateWhatsAppChargeRisk({
      kind: "freeform",
      lastInboundAt: hoursAgo(25),
      monthlyServiceCount: 10,
      nowMs: NOW,
    });
    expect(r.risky).toBe(true);
    expect(r.reason).toBe("window_closed");
    expect(r.windowOpen).toBe(false);
    expect(r.summary).toContain("25 hours");
  });

  it("flags free-form sends to contacts who have never messaged the business", () => {
    const r = evaluateWhatsAppChargeRisk({
      kind: "freeform",
      lastInboundAt: "",
      nowMs: NOW,
    });
    expect(r.risky).toBe(true);
    expect(r.reason).toBe("never_messaged");
    expect(r.windowOpen).toBe(false);
  });

  it("flags free-form replies inside 24h once the monthly free service tier is reached", () => {
    const byCount = evaluateWhatsAppChargeRisk({
      kind: "freeform",
      lastInboundAt: hoursAgo(1),
      monthlyServiceCount: FREE_SERVICE_MONTHLY_LIMIT,
      nowMs: NOW,
    });
    expect(byCount.risky).toBe(true);
    expect(byCount.reason).toBe("service_quota");

    const byMetaWebhook = evaluateWhatsAppChargeRisk({
      kind: "freeform",
      lastInboundAt: hoursAgo(1),
      monthlyServiceCount: 5,
      billableServiceSeenThisMonth: true,
      nowMs: NOW,
    });
    expect(byMetaWebhook.risky).toBe(true);
    expect(byMetaWebhook.reason).toBe("service_quota");
  });

  it("flags Meta templates (Marketing, Utility, Auth) as billable per message", () => {
    const r = evaluateWhatsAppChargeRisk({
      kind: "meta-template",
      lastInboundAt: hoursAgo(1),
      templateCategory: "UTILITY",
      recipientCount: 12,
      nowMs: NOW,
    });
    expect(r.risky).toBe(true);
    expect(r.reason).toBe("template_fee");
    expect(r.summary).toContain("utility");
    expect(r.summary).toContain("12 recipients");
  });

  it("treats active 72-hour Click-to-WhatsApp Ad Free Entry Points as safe", () => {
    const singleTemplate = evaluateWhatsAppChargeRisk({
      kind: "meta-template",
      lastInboundAt: hoursAgo(30),
      adEntryAt: hoursAgo(40),
      templateCategory: "MARKETING",
      recipientCount: 1,
      nowMs: NOW,
    });
    expect(singleTemplate.risky).toBe(false);
    expect(singleTemplate.freeEntryActive).toBe(true);

    const expiredAd = evaluateWhatsAppChargeRisk({
      kind: "meta-template",
      lastInboundAt: hoursAgo(30),
      adEntryAt: hoursAgo(75),
      templateCategory: "MARKETING",
      recipientCount: 1,
      nowMs: NOW,
    });
    expect(expiredAd.risky).toBe(true);
    expect(expiredAd.freeEntryActive).toBe(false);
  });
});

describe("WhatsApp Business free link & helpers", () => {
  it("builds desktop wa.me, Android WhatsApp Business APK intent (com.whatsapp.w4b), and iOS whatsapp-smb links", () => {
    expect(buildWhatsAppBusinessUrl("+977 98-1234-5678", "Hello & welcome!", "")).toBe(
      "https://wa.me/9779812345678?text=Hello%20%26%20welcome!",
    );
    expect(buildWhatsAppBusinessUrl("9779812345678", undefined, "")).toBe(
      "https://wa.me/9779812345678",
    );

    const androidUa =
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36";
    const androidUrl = buildWhatsAppBusinessUrl("+977 98-1234-5678", "Hi there", androidUa);
    expect(androidUrl).toBe(
      "intent://send?phone=9779812345678&text=Hi%20there#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=https%3A%2F%2Fwa.me%2F9779812345678%3Ftext%3DHi%2520there;end",
    );

    const iosUa =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
    expect(buildWhatsAppBusinessUrl("9779812345678", "Hi there", iosUa)).toBe(
      "whatsapp-smb://send?phone=9779812345678&text=Hi%20there",
    );
  });

  it("picks the newest ISO timestamp regardless of array order", () => {
    expect(
      newestIso([
        "2026-12-10T01:00:00.000Z",
        "2026-12-19T10:00:00.000Z",
        "2026-12-15T05:00:00.000Z",
      ]),
    ).toBe("2026-12-19T10:00:00.000Z");
    expect(newestIso([])).toBe("");
  });

  it("formats elapsed hours cleanly", () => {
    expect(formatElapsedHours(0.4)).toBe("under 1 hour");
    expect(formatElapsedHours(26.7)).toBe("26 hours");
    expect(formatElapsedHours(72)).toBe("3 days");
  });
});
