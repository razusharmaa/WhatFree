import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { envProblems } from "@/server/config/env";

// The whole point of this module is to turn a confusing runtime failure into a
// message a first-time deployer can act on. These tests pin the specific
// mistakes people actually make when copying a connection string.

const ORIGINAL = process.env;

beforeEach(() => {
  process.env = { ...ORIGINAL };
});
afterEach(() => {
  process.env = ORIGINAL;
  vi.restoreAllMocks();
});

const problemsFor = (uri?: string) => {
  if (uri === undefined) delete process.env.MONGODB_URI;
  else process.env.MONGODB_URI = uri;
  return envProblems().join(" | ");
};

describe("MONGODB_URI — the only required variable", () => {
  it("complains when it is missing entirely", () => {
    expect(problemsFor(undefined)).toMatch(/MONGODB_URI/);
  });

  it("complains when it is empty", () => {
    expect(problemsFor("")).toMatch(/MONGODB_URI/);
  });

  it("catches a string that isn't a mongo URI at all", () => {
    expect(problemsFor("https://example.com")).toMatch(/mongodb:\/\/|mongodb\+srv/);
  });

  it("catches the unreplaced <password> placeholder", () => {
    // Atlas hands you the string with <password> in it. Pasting it verbatim is
    // the single most common first-deploy mistake.
    const msg = problemsFor("mongodb+srv://me:<password>@cluster.mongodb.net");
    expect(msg).toMatch(/placeholder/i);
    expect(msg).toMatch(/password/i);
  });

  it("catches the <db_password> variant Atlas also produces", () => {
    expect(problemsFor("mongodb+srv://me:<db_password>@cluster.mongodb.net")).toMatch(/placeholder/i);
  });

  it("catches the example value copied straight from .env.example", () => {
    const msg = problemsFor("mongodb+srv://user:pass@cluster.mongodb.net");
    expect(msg).toMatch(/example/i);
  });

  it("accepts a real Atlas string", () => {
    expect(problemsFor("mongodb+srv://sam:hunter2@cluster0.abcde.mongodb.net/?retryWrites=true")).toBe("");
  });

  it("accepts a plain local mongodb:// string", () => {
    expect(problemsFor("mongodb://localhost:27017")).toBe("");
  });
});

describe("optional variables still get checked when present", () => {
  beforeEach(() => {
    process.env.MONGODB_URI = "mongodb://localhost:27017";
  });

  it("rejects a bare domain for NEXT_PUBLIC_APP_URL", () => {
    // A very common mistake — it must include the scheme or generated
    // QR codes and link previews point nowhere.
    process.env.NEXT_PUBLIC_APP_URL = "example.com";
    expect(envProblems().join(" ")).toMatch(/full URL|https/i);
  });

  it("accepts a proper https URL", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://inbox.example.com";
    expect(envProblems()).toEqual([]);
  });

  it("rejects a nonsensical audit retention", () => {
    process.env.AUDIT_RETENTION_DAYS = "0";
    expect(envProblems().length).toBeGreaterThan(0);
    process.env.AUDIT_RETENTION_DAYS = "not-a-number";
    expect(envProblems().length).toBeGreaterThan(0);
  });

  it("accepts a sane retention", () => {
    process.env.AUDIT_RETENTION_DAYS = "30";
    expect(envProblems()).toEqual([]);
  });
});

describe("envProblems never throws", () => {
  it("returns a list rather than blowing up, so the health check can use it", () => {
    delete process.env.MONGODB_URI;
    expect(() => envProblems()).not.toThrow();
    expect(Array.isArray(envProblems())).toBe(true);
  });
});
