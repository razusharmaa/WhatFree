import { describe, it, expect } from "vitest";
import {
  CreateUserBody, UpdateUserBody, UpdateContactBody, ImportContactsBody,
  CreateCampaignBody, BookManuallyBody, SetAppointmentStatusBody,
  SendToBody, RewriteBody, ContactsQuery, AuditQuery,
} from "@/server/validation/schemas";
import { zPhone, zObjectId, zIsoDate, zHttpUrl, zodMessage } from "@/server/validation/http";

// These schemas replaced `as` casts on 46 request bodies. A cast is a promise to
// the compiler; these tests are the proof that the promise now holds at runtime.

const ok = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => s.safeParse(v).success;

describe("user management — the privilege-escalation surface", () => {
  it("rejects a role that isn't one of the three", () => {
    expect(ok(CreateUserBody, { role: "superadmin", username: "a", password: "longenough" })).toBe(false);
    expect(ok(CreateUserBody, { role: 1, username: "a", password: "longenough" })).toBe(false);
  });

  it("requires either a Google email or a username AND password", () => {
    expect(ok(CreateUserBody, { role: "agent" })).toBe(false);
    expect(ok(CreateUserBody, { role: "agent", username: "sam" })).toBe(false);
    expect(ok(CreateUserBody, { role: "agent", email: "a@b.com" })).toBe(true);
    expect(ok(CreateUserBody, { role: "agent", username: "sam", password: "longenough" })).toBe(true);
  });

  it("enforces the 8-character password floor", () => {
    expect(ok(CreateUserBody, { role: "agent", username: "a", password: "short" })).toBe(false);
  });

  it("rejects a malformed email", () => {
    expect(ok(CreateUserBody, { role: "agent", email: "not-an-email" })).toBe(false);
  });

  it("only accepts a real ObjectId as a user id", () => {
    expect(ok(UpdateUserBody, { id: "../../etc/passwd" })).toBe(false);
    expect(ok(UpdateUserBody, { id: 12345 })).toBe(false);
    expect(ok(UpdateUserBody, { id: "507f1f77bcf86cd799439011" })).toBe(true);
  });

  it("will not accept 'disabled' as a string", () => {
    expect(ok(UpdateUserBody, { id: "a".repeat(24), disabled: "yes" })).toBe(false);
    expect(ok(UpdateUserBody, { id: "a".repeat(24), disabled: true })).toBe(true);
  });
});

describe("contacts", () => {
  it("refuses nested objects and arrays as attribute values", () => {
    // These used to be written straight into MongoDB.
    expect(ok(UpdateContactBody, { setAttrs: { city: { deep: 1 } } })).toBe(false);
    expect(ok(UpdateContactBody, { setAttrs: { city: ["a"] } })).toBe(false);
  });

  it("accepts the primitives a form or CSV actually produces", () => {
    expect(ok(UpdateContactBody, { setAttrs: { city: "Pokhara", age: 30, vip: true } })).toBe(true);
  });

  it("caps an import at 5000 rows and rejects an empty one", () => {
    expect(ok(ImportContactsBody, { rows: [] })).toBe(false);
    expect(ok(ImportContactsBody, { rows: { phone: "1" } })).toBe(false);
    expect(ok(ImportContactsBody, { rows: new Array(5001).fill({ phone: "9779800000000" }) })).toBe(false);
    expect(ok(ImportContactsBody, { rows: [{ phone: "9779800000000", name: "A" }] })).toBe(true);
  });
});

describe("campaigns — the highest blast radius in the app", () => {
  it("requires a template and a language", () => {
    expect(ok(CreateCampaignBody, { language: "en" })).toBe(false);
    expect(ok(CreateCampaignBody, { templateName: "promo" })).toBe(false);
  });

  it("rejects a scheduledAt that isn't a real date", () => {
    expect(ok(CreateCampaignBody, { templateName: "p", language: "en", scheduledAt: "next tuesday" })).toBe(false);
    expect(ok(CreateCampaignBody, { templateName: "p", language: "en", scheduledAt: new Date().toISOString() })).toBe(true);
  });
});

describe("booking", () => {
  it("rejects an unparseable start time", () => {
    // This is the bug: "tomorrow" became NaN and travelled into the slot maths.
    expect(ok(BookManuallyBody, {
      action: "book-manually", phone: "9779800000000", serviceId: "s1", startsAt: "tomorrow",
    })).toBe(false);
  });

  it("normalises a formatted phone number", () => {
    const r = BookManuallyBody.safeParse({
      action: "book-manually", phone: "+977 98-1234-5678", serviceId: "s1",
      startsAt: new Date().toISOString(),
    });
    expect(r.success && r.data.phone).toBe("9779812345678");
  });

  it("only allows cancelled or completed", () => {
    expect(ok(SetAppointmentStatusBody, { action: "set-status", appointmentId: "a1", status: "deleted" })).toBe(false);
    expect(ok(SetAppointmentStatusBody, { action: "set-status", appointmentId: "a1", status: "cancelled" })).toBe(true);
  });
});

describe("outbound messages", () => {
  it("refuses a send with no content at all", () => {
    expect(ok(SendToBody, { to: "9779800000000" })).toBe(false);
  });

  it("blocks non-http URL schemes", () => {
    // z.string().url() accepts these — that is why zHttpUrl exists.
    expect(ok(SendToBody, { to: "9779800000000", imageUrl: "javascript:alert(1)" })).toBe(false);
    expect(ok(SendToBody, { to: "9779800000000", imageUrl: "data:text/html,<script>" })).toBe(false);
    expect(ok(SendToBody, { to: "9779800000000", imageUrl: "https://res.cloudinary.com/x.jpg" })).toBe(true);
  });

  it("trims text", () => {
    const r = SendToBody.safeParse({ to: "9779800000000", text: "  padded  " });
    expect(r.success && r.data.text).toBe("padded");
  });

  it("only allows known rewrite actions", () => {
    expect(ok(RewriteBody, { text: "hi", action: "delete_everything" })).toBe(false);
    expect(ok(RewriteBody, { text: "   ", action: "fix" })).toBe(false);
    expect(ok(RewriteBody, { text: "hi", action: "translate_local" })).toBe(true);
  });
});

describe("query strings — everything arrives as a string", () => {
  it("coerces page to a number", () => {
    const r = ContactsQuery.safeParse({ page: "3", per: "50", sort: "name" });
    expect(r.success && r.data.page).toBe(3);
    expect(r.success && typeof r.data.page).toBe("number");
  });

  it("falls back instead of throwing on garbage", () => {
    const r = ContactsQuery.safeParse({ page: "-5", per: "99999", sort: "nonsense" });
    expect(r.success).toBe(true);
    expect(r.success && r.data.page).toBe(0);
    expect(r.success && r.data.per).toBe(50);
    expect(r.success && r.data.sort).toBe("recent");
  });

  it("supplies defaults for an empty query", () => {
    const r = AuditQuery.safeParse({});
    expect(r.success && r.data.page).toBe(0);
    expect(r.success && r.data.per).toBe(50);
  });
});

describe("shared field types", () => {
  it("zPhone strips formatting and enforces a length range", () => {
    expect(zPhone.safeParse("+977 98-1234-5678").success).toBe(true);
    expect(zPhone.safeParse("123").success).toBe(false);
    expect(zPhone.safeParse("9".repeat(16)).success).toBe(false);
  });

  it("zObjectId wants exactly 24 hex characters", () => {
    expect(zObjectId.safeParse("507f1f77bcf86cd799439011").success).toBe(true);
    expect(zObjectId.safeParse("507f").success).toBe(false);
  });

  it("zIsoDate rejects prose", () => {
    expect(zIsoDate.safeParse(new Date().toISOString()).success).toBe(true);
    expect(zIsoDate.safeParse("sometime next week").success).toBe(false);
  });

  it("zHttpUrl allows only http and https", () => {
    expect(zHttpUrl.safeParse("https://example.com/a.png").success).toBe(true);
    expect(zHttpUrl.safeParse("http://example.com").success).toBe(true);
    expect(zHttpUrl.safeParse("javascript:alert(1)").success).toBe(false);
    expect(zHttpUrl.safeParse("file:///etc/passwd").success).toBe(false);
    expect(zHttpUrl.safeParse("not a url").success).toBe(false);
  });
});

describe("error messages reach the user", () => {
  it("names the offending field", () => {
    const r = UpdateUserBody.safeParse({ id: "nope" });
    expect(r.success).toBe(false);
    if (!r.success) expect(zodMessage(r.error)).toContain("id");
  });

  it("summarises rather than dumping every issue", () => {
    const r = CreateUserBody.safeParse({ role: "bad", email: "bad", password: "x" });
    if (!r.success) expect(zodMessage(r.error).length).toBeLessThan(300);
  });
});
