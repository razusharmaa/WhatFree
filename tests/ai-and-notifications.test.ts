import { describe, it, expect, vi } from "vitest";

// Prevent mongo.ts's import-time MONGODB_URI check when importing pure helpers.
vi.mock("@/server/db/mongo", () => ({
  getDb: () => {
    throw new Error("DB not used in pure unit tests");
  },
}));

import { extractWebhookReply } from "@/server/config/ai-config";
import {
  normalizeWebPushContact,
  emitInboundEvent,
  subscribeInboundEvents,
  type InboundEvent,
} from "@/server/notifications/notify";
import { urlBase64ToUint8Array, subscriptionKeyMatches } from "@/lib/notifications";

describe("extractWebhookReply — never echo webhook errors to customers", () => {
  it("rejects n8n 404 unregistered webhook JSON instead of sending d.message as a reply", () => {
    const n8n404 = JSON.stringify({
      code: 404,
      message: 'The requested webhook "POST whatsapp-in" is not registered.',
      hint: "The workflow must be active for a production URL to run successfully.",
    });
    const res = extractWebhookReply(false, 404, "application/json", n8n404);
    expect(res.ok).toBe(false);
    expect(res.reply).toBe("");
    expect(res.error).toContain("404");
    expect(res.error).toContain("whatsapp-in");
  });

  it("rejects HTTP 500 HTML error pages", () => {
    const res = extractWebhookReply(false, 502, "text/html", "<html><body>Bad Gateway</body></html>");
    expect(res.ok).toBe(false);
    expect(res.reply).toBe("");
    expect(res.error).toBe("Webhook returned HTTP 502");
  });

  it("rejects HTTP 200 HTML pages (e.g. proxy login screen)", () => {
    const res = extractWebhookReply(true, 200, "text/html", "<!DOCTYPE html><html><body>Login</body></html>");
    expect(res.ok).toBe(false);
    expect(res.reply).toBe("");
  });

  it("rejects HTTP 200 JSON error envelopes without an explicit reply", () => {
    const res = extractWebhookReply(
      true,
      200,
      "application/json",
      JSON.stringify({ code: 404, message: "webhook not registered" }),
    );
    expect(res.ok).toBe(false);
    expect(res.reply).toBe("");
  });

  it("extracts output / reply / text / message on valid 200 JSON responses", () => {
    expect(extractWebhookReply(true, 200, "application/json", JSON.stringify({ output: "Hi!" }))).toEqual({
      ok: true,
      reply: "Hi!",
      error: "",
    });
    expect(extractWebhookReply(true, 200, "application/json", JSON.stringify({ reply: "Hello" })).reply).toBe("Hello");
    expect(extractWebhookReply(true, 200, "application/json", JSON.stringify({ text: "Thanks" })).reply).toBe("Thanks");
    expect(extractWebhookReply(true, 200, "application/json", JSON.stringify({ message: "Sure" })).reply).toBe("Sure");
  });

  it("accepts plain text replies and rejects empty bodies", () => {
    expect(extractWebhookReply(true, 200, "text/plain", "  Plain answer  ")).toEqual({
      ok: true,
      reply: "Plain answer",
      error: "",
    });
    expect(extractWebhookReply(true, 200, "text/plain", "   ").ok).toBe(false);
  });
});

describe("normalizeWebPushContact", () => {
  it("normalizes plain emails, keeps valid mailto/https, and falls back on malformed values", () => {
    expect(normalizeWebPushContact("")).toBe("mailto:admin@example.com");
    expect(normalizeWebPushContact("team@example.com")).toBe("mailto:team@example.com");
    expect(normalizeWebPushContact("mailto:ops@example.com")).toBe("mailto:ops@example.com");
    expect(normalizeWebPushContact("https://example.com")).toBe("https://example.com");
    expect(normalizeWebPushContact("not-an-email")).toBe("mailto:admin@example.com");
  });
});

describe("in-process inbound event bus", () => {
  it("delivers events immediately and stops after unsubscribe", () => {
    const received: InboundEvent[] = [];
    const unsub = subscribeInboundEvents((ev) => received.push(ev));
    const sample: InboundEvent = {
      id: "m1",
      phone: "9779800000000",
      name: "Test User",
      text: "Hello",
      muted: false,
      createdAt: new Date().toISOString(),
    };
    emitInboundEvent(sample);
    unsub();
    emitInboundEvent({ ...sample, id: "m2" });
    expect(received.map((e) => e.id)).toEqual(["m1"]);
  });
});

describe("VAPID key matching for browser push subscriptions", () => {
  it("detects matching vs rotated VAPID public keys", () => {
    const keyA = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
    const keyB = "BOr72iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
    const fakeSub = {
      options: { applicationServerKey: urlBase64ToUint8Array(keyA).buffer },
    } as unknown as PushSubscription;

    expect(subscriptionKeyMatches(fakeSub, keyA)).toBe(true);
    expect(subscriptionKeyMatches(fakeSub, keyB)).toBe(false);
    expect(subscriptionKeyMatches({ options: {} } as unknown as PushSubscription, keyA)).toBe(false);
  });
});
