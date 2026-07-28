import "server-only";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Environment validation — fail loudly, at startup, with a fixable message.
//
// The failure this prevents: a missing or malformed MONGODB_URI produces a
// MongoServerSelectionError several layers deep, on whichever request happens
// to touch the database first. The stack trace points at the driver, not at
// the actual mistake, and a first-time deployer has no way to know that the
// answer is "you pasted the connection string without replacing <password>".
//
// Only variables the SERVER genuinely requires are checked here. Everything
// else is configured in the app and stored in the database, so it deliberately
// has no business being a startup requirement.
// ---------------------------------------------------------------------------

const EnvSchema = z.object({
  MONGODB_URI: z
    .string({ message: "MONGODB_URI is not set" })
    .min(1, "MONGODB_URI is empty")
    .refine(
      (s) => s.startsWith("mongodb://") || s.startsWith("mongodb+srv://"),
      "must start with mongodb:// or mongodb+srv://",
    )
    .refine(
      (s) => !s.includes("<password>") && !s.includes("<db_password>"),
      "still contains the <password> placeholder — replace it with your real database password",
    )
    .refine(
      (s) => !s.includes("user:pass@cluster.mongodb.net"),
      "is still the example value from .env.example — replace it with your own connection string",
    ),

  DB_NAME: z.string().min(1).default("whatfree"),

  // Optional, but wrong values here cause confusing behaviour rather than a
  // crash, so they are worth catching too.
  NEXT_PUBLIC_APP_URL: z
    .string()
    .refine((s) => {
      try {
        const u = new URL(s);
        return u.protocol === "http:" || u.protocol === "https:";
      } catch {
        return false;
      }
    }, "must be a full URL including https://")
    .optional(),

  AUDIT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).optional(),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

/**
 * Validate the environment once, and print something a human can act on.
 * Throws on a genuinely unusable configuration.
 */
export function getEnv(): Env {
  if (cached) return cached;

  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".") || "env"}: ${i.message}`);
    const message = [
      "",
      "─".repeat(64),
      "  Configuration problem — the app cannot start.",
      "─".repeat(64),
      ...lines,
      "",
      "  Fix: copy .env.example to .env.local and set MONGODB_URI.",
      "  Get a free connection string at https://www.mongodb.com/atlas",
      "  (Connect → Drivers → copy, then replace <password>).",
      "─".repeat(64),
      "",
    ].join("\n");

    // Printed as well as thrown: on some hosts the thrown message is truncated
    // in the log viewer, and this is exactly when a person needs to read it.
    console.error(message);
    throw new Error("Invalid environment configuration — see the message above.");
  }

  cached = parsed.data;
  return cached;
}

/**
 * Non-throwing check for surfaces that must degrade rather than crash —
 * the health endpoint, for instance.
 */
export function envProblems(): string[] {
  const parsed = EnvSchema.safeParse(process.env);
  if (parsed.success) return [];
  return parsed.error.issues.map((i) => `${i.path.join(".") || "env"}: ${i.message}`);
}
