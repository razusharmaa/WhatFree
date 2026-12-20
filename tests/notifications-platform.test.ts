import { describe, it, expect, vi } from "vitest";

vi.mock("@/server/db/mongo", () => ({
  getDb: () => {
    throw new Error("DB not used in pure unit tests");
  },
}));

import {
  buildDeclarativePushPayload,
  classifyPushError,
  parseDeviceLabel,
} from "@/server/notifications/notify";
import {
  DEFAULT_USER_NOTIFY_PREFS,
  isInQuietHours,
  sanitizeUserNotifyPrefs,
  shouldNotifyUser,
} from "@/server/notifications/prefs";
import {
  buildExternalWebhookRequest,
  buildTelegramPayload,
  escapeTelegramHtml,
  isNtfyUrl,
  sendTelegramAlert,
} from "@/server/notifications/channels";

describe("Declarative Web Push (web_push: 8030) payload builder", () => {
  it("emits both W3C Declarative 8030 notification object and backward-compatible top-level fields", () => {
    const payload = buildDeclarativePushPayload(
      {
        kind: "message",
        title: "Aarav",
        body: "Hello, is this available?",
        phone: "9779800000000",
        badge: 3,
      },
      "https://inbox.example.com",
      1700000000000,
    );

    expect(payload.web_push).toBe(8030);
    expect(payload.title).toBe("Aarav");
    expect(payload.phone).toBe("9779800000000");
    expect(payload.url).toBe("/?chat=9779800000000");

    const notif = payload.notification as Record<string, unknown>;
    expect(notif.title).toBe("Aarav");
    expect(notif.navigate).toBe("https://inbox.example.com/?chat=9779800000000");
    expect(notif.icon).toBe("https://inbox.example.com/icon-192.png");
    expect(notif.silent).toBe(false);
    expect(notif.mutable).toBe(true);
    expect(notif.app_badge).toBe(3);
  });
});

describe("classifyPushError & parseDeviceLabel", () => {
  it("prunes dead/mismatched endpoints and retries transient push service blips", () => {
    expect(classifyPushError(410)).toBe("prune");
    expect(classifyPushError(404)).toBe("prune");
    expect(classifyPushError(401)).toBe("prune");
    expect(classifyPushError(403)).toBe("prune");
    expect(classifyPushError(429)).toBe("retry");
    expect(classifyPushError(503)).toBe("retry");
    expect(classifyPushError(undefined)).toBe("retry");
    expect(classifyPushError(400)).toBe("fail");
  });

  it("parses clean browser and OS labels from User-Agent strings", () => {
    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe("Chrome · Android");
    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 Version/18.4 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari · iOS");
    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      ),
    ).toBe("Edge · Windows");
  });
});

describe("per-user notification preferences & quiet hours", () => {
  it("sanitizes invalid times and scopes safely", () => {
    const clean = sanitizeUserNotifyPrefs({
      scope: "bogus" as never,
      quietOn: true,
      quietStart: "99:99",
      quietEnd: "07:30",
    });
    expect(clean.scope).toBe("all");
    expect(clean.quietStart).toBe(DEFAULT_USER_NOTIFY_PREFS.quietStart);
    expect(clean.quietEnd).toBe("07:30");
  });

  it("handles overnight quiet hours wrapping across midnight", () => {
    const prefs = sanitizeUserNotifyPrefs({
      quietOn: true,
      quietStart: "22:00",
      quietEnd: "07:00",
      urgentBypassQuiet: true,
    });
    expect(isInQuietHours(prefs, "UTC", new Date("2026-12-19T23:15:00Z"))).toBe(true);
    expect(isInQuietHours(prefs, "UTC", new Date("2026-12-19T06:30:00Z"))).toBe(true);
    expect(isInQuietHours(prefs, "UTC", new Date("2026-12-19T12:00:00Z"))).toBe(false);

    // Normal message muted during quiet hours, but human handoff pierces through when bypass is on.
    expect(
      shouldNotifyUser(prefs, {
        eventKind: "message",
        tz: "UTC",
        now: new Date("2026-12-19T23:15:00Z"),
      }),
    ).toBe(false);
    expect(
      shouldNotifyUser(prefs, {
        eventKind: "handoff",
        tz: "UTC",
        now: new Date("2026-12-19T23:15:00Z"),
      }),
    ).toBe(true);
  });

  it("filters routing scopes accurately (mine vs handoff vs test)", () => {
    const mine = sanitizeUserNotifyPrefs({ scope: "mine" });
    expect(
      shouldNotifyUser(mine, {
        eventKind: "message",
        assignedTo: "sam",
        username: "sam",
        tz: "UTC",
      }),
    ).toBe(true);
    expect(
      shouldNotifyUser(mine, { eventKind: "message", assignedTo: "", username: "sam", tz: "UTC" }),
    ).toBe(true);
    expect(
      shouldNotifyUser(mine, {
        eventKind: "message",
        assignedTo: "alex",
        username: "sam",
        tz: "UTC",
      }),
    ).toBe(false);

    const handoffOnly = sanitizeUserNotifyPrefs({ scope: "handoff" });
    expect(shouldNotifyUser(handoffOnly, { eventKind: "message", tz: "UTC" })).toBe(false);
    expect(shouldNotifyUser(handoffOnly, { eventKind: "handoff", tz: "UTC" })).toBe(true);
    expect(shouldNotifyUser(handoffOnly, { eventKind: "test", tz: "UTC" })).toBe(true);
  });
});

describe("external fallback channels (Telegram + ntfy / webhook)", () => {
  it("escapes HTML safely in Telegram alerts and attaches inline Open Chat button for HTTPS URLs", () => {
    expect(escapeTelegramHtml("<script>&a>b")).toBe("&lt;script&gt;&amp;a&gt;b");
    const p = buildTelegramPayload("-100123", {
      kind: "message",
      title: "Ram <VIP>",
      body: "Price & details?",
      phone: "9779800000000",
      url: "https://inbox.example.com/?chat=9779800000000",
      ts: 1700000000000,
    });
    expect(p.chat_id).toBe("-100123");
    expect(p.parse_mode).toBe("HTML");
    expect(String(p.text)).toContain("Ram &lt;VIP&gt;");
    expect(String(p.text)).toContain("Price &amp; details?");
    expect(p.reply_markup).toBeDefined();
  });

  it("auto-detects ntfy URLs and sends urgent headers vs JSON for generic webhooks", () => {
    expect(isNtfyUrl("https://ntfy.sh/my-secret-topic")).toBe(true);
    expect(isNtfyUrl("https://ntfy.myhost.com/alerts")).toBe(true);
    expect(isNtfyUrl("https://hooks.example.com/notify")).toBe(false);

    const ntfyReq = buildExternalWebhookRequest("https://ntfy.sh/team-topic", "tk_abc", {
      kind: "handoff",
      title: "🙋 Agent requested",
      body: "Customer wants a human",
      phone: "9779800000000",
      url: "https://inbox.example.com/?chat=9779800000000",
      ts: 1700000000000,
    });
    expect(ntfyReq.mode).toBe("ntfy");
    expect(ntfyReq.headers.Priority).toBe("5");
    expect(ntfyReq.headers.Authorization).toBe("Bearer tk_abc");
    expect(ntfyReq.headers.Click).toBe("https://inbox.example.com/?chat=9779800000000");

    const jsonReq = buildExternalWebhookRequest("https://hooks.example.com/push", "Bearer xyz", {
      kind: "message",
      title: "Aarav",
      body: "Hi",
      phone: "9779800000000",
      url: "https://inbox.example.com/?chat=9779800000000",
      ts: 1700000000000,
    });
    expect(jsonReq.mode).toBe("json");
    expect(jsonReq.headers.Authorization).toBe("Bearer xyz");
    expect(JSON.parse(jsonReq.body).event).toBe("whatsapp.message");
  });

  it("rejects malformed Telegram tokens and preserves literal colon in Telegram Bot API URL", async () => {
    const bad = await sendTelegramAlert("not-a-valid-token", "12345", {
      kind: "test",
      title: "Test",
      body: "Hello",
      url: "https://example.com",
      ts: 1700000000000,
    });
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain("Invalid Telegram bot token");

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    try {
      const ok = await sendTelegramAlert("123456789:ABCdefGHI_jklMNOpqrSTUvwx", "999", {
        kind: "test",
        title: "Test",
        body: "Hello",
        url: "https://example.com",
        ts: 1700000000000,
      });
      expect(ok.ok).toBe(true);
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://api.telegram.org/bot123456789:ABCdefGHI_jklMNOpqrSTUvwx/sendMessage",
        expect.any(Object),
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
