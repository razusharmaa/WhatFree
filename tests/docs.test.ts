import { describe, it, expect } from "vitest";
import { DOCS, DOC_GROUPS, docBySlug, docsByGroup, docForAdminRoute } from "@/server/docs/docs-content";
import { DOC_FOR_ADMIN, docHrefFor } from "@/lib/doc-links";
import { TERMS, PRIVACY, LEGAL_PLACEHOLDER } from "@/server/docs/legal-content";

// The docs are the first thing a stuck operator reads, and the sidebar, sitemap,
// per-page metadata and admin Help buttons all derive from this one array. These
// tests stop a rename in one place silently breaking the other four.

// Every admin screen that exists. A new one must be documented, or this fails.
const ADMIN_ROUTES = [
  "/admin/whatsapp", "/admin/cloudinary", "/admin/branding", "/admin/features",
  "/admin/users", "/admin/routing", "/admin/templates", "/admin/automation",
  "/admin/ai-provider", "/admin/forms", "/admin/booking", "/admin/links",
  "/admin/widget", "/admin/analytics", "/admin/notifications", "/admin/audit",
];

describe("structure", () => {
  it("has no duplicate slugs", () => {
    const slugs = DOCS.map((d) => d.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("keeps every slug URL-safe", () => {
    for (const d of DOCS) expect(d.slug).toMatch(/^[a-z0-9-]+$/);
  });

  it("gives every page a title, summary and content", () => {
    for (const d of DOCS) {
      expect(d.title.length, d.slug).toBeGreaterThan(0);
      expect(d.summary.length, d.slug).toBeGreaterThan(0);
      expect(d.blocks.length, d.slug).toBeGreaterThan(0);
    }
  });

  it("only uses declared groups, so nothing vanishes from the sidebar", () => {
    for (const d of DOCS) expect(DOC_GROUPS).toContain(d.group);
    expect(docsByGroup().reduce((n, g) => n + g.pages.length, 0)).toBe(DOCS.length);
  });

  it("looks pages up by slug", () => {
    expect(docBySlug("whatsapp")?.title).toBe("WhatsApp / Meta");
    expect(docBySlug("no-such-page")).toBeUndefined();
  });
});

describe("every admin screen is documented", () => {
  it("has a Help link for each admin route", () => {
    const missing = ADMIN_ROUTES.filter((r) => !DOC_FOR_ADMIN[r]);
    expect(missing, `undocumented admin screens: ${missing.join(", ")}`).toEqual([]);
  });

  it("never points a Help link at a page that doesn't exist", () => {
    const broken = Object.entries(DOC_FOR_ADMIN).filter(([, slug]) => !docBySlug(slug));
    expect(broken).toEqual([]);
  });

  it("keeps the client-side map and the content in step", () => {
    // These are separate files on purpose (the admin shell is a client
    // component and must not bundle all the prose). Drift would send a stuck
    // user to the wrong page.
    const drift = Object.entries(DOC_FOR_ADMIN).filter(([route, slug]) => docBySlug(slug)?.adminHref !== route);
    expect(drift).toEqual([]);
  });

  it("resolves in both directions", () => {
    for (const r of ADMIN_ROUTES) expect(docForAdminRoute(r)?.slug).toBe(DOC_FOR_ADMIN[r]);
    expect(docHrefFor("/admin/booking")).toBe("/docs/booking");
    expect(docHrefFor("/admin/nothing")).toBeNull();
  });
});

describe("nothing operator-specific ships in the docs", () => {
  const everything = JSON.stringify(DOCS) + JSON.stringify(TERMS) + JSON.stringify(PRIVACY);

  it.each(["Flowmotion", "flowmotion", "eSewa", "Khalti", "Kathmandu", "SecureAuth"])(
    "contains no reference to %s",
    (needle) => expect(everything).not.toContain(needle),
  );

  it("no longer uses the old product name", () => {
    expect(everything).not.toContain("WhatsApp Inbox");
  });
});

describe("the comparison page stays honest", () => {
  const compared = JSON.stringify(docBySlug("compared"));

  it.each(["WATI", "Respond.io", "WhatChimp"])("names %s", (v) => expect(compared).toContain(v));

  it("admits where the competitors win", () => {
    expect(compared).toMatch(/genuinely win/i);
    expect(compared).toMatch(/omnichannel/i);
  });

  it("warns that published prices drift", () => {
    expect(compared).toMatch(/drift|check before/i);
  });
});

describe("the data-ownership claims are the ones we can back up", () => {
  const yourData = JSON.stringify(docBySlug("your-data"));

  it("states there is no telemetry", () => {
    expect(yourData).toMatch(/telemetry/i);
  });

  it("is honest that Meta necessarily sees the messages", () => {
    expect(yourData).toContain("Meta");
  });

  it("states the responsibility that comes with self-hosting", () => {
    expect(yourData).toMatch(/responsibility|backups|patching/i);
  });
});

describe("legal pages", () => {
  it("have enough sections to be usable", () => {
    expect(TERMS.sections.length).toBeGreaterThanOrEqual(6);
    expect(PRIVACY.sections.length).toBeGreaterThanOrEqual(6);
  });

  it("carry a machine-readable updated date", () => {
    expect(TERMS.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(PRIVACY.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("keep the placeholder so operators are prompted to fill it in", () => {
    expect(JSON.stringify(TERMS)).toContain(LEGAL_PLACEHOLDER);
    expect(JSON.stringify(PRIVACY)).toContain(LEGAL_PLACEHOLDER);
  });

  it("cover the obligations that actually apply", () => {
    expect(JSON.stringify(PRIVACY).toLowerCase()).toContain("data controller");
    expect(JSON.stringify(TERMS)).toContain("STOP");   // opt-out is a Meta policy requirement
    expect(JSON.stringify(TERMS)).toContain("AGPL");   // users must be told the licence
  });

  it("substitutes the operator's business name cleanly", () => {
    const swapped = TERMS.intro.map((p) => p.split(LEGAL_PLACEHOLDER).join("Acme Ltd")).join(" ");
    expect(swapped).toContain("Acme Ltd");
    expect(swapped).not.toContain(LEGAL_PLACEHOLDER);
  });
});
