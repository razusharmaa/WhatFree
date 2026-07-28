import { NextResponse } from "next/server";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Request validation.
//
// Route handlers used to do this:
//
//     const body = (await req.json().catch(() => ({}))) as { id?: string };
//
// That cast is a promise to the compiler, not a check. At runtime `id` can be
// a number, an object, an array, or absent, and the handler carries on as if
// it were a string — writing the wrong shape into the database, or throwing
// somewhere far away from the actual mistake.
//
// `parseBody` replaces the cast with a real parse: either you get typed data
// that genuinely matches the schema, or the caller gets a 400 naming the field
// that was wrong. Handlers stay as readable as before.
// ---------------------------------------------------------------------------

export type Parsed<T> = { ok: true; data: T } | { ok: false; response: NextResponse };

/**
 * Turn Zod's issue list into one short, human sentence per field.
 * Exported for routes that dispatch on an `action` field and so must parse a
 * body once and then validate it against several schemas.
 */
export function zodMessage(error: z.ZodError): string {
  const parts = error.issues.slice(0, 4).map((i) => {
    const path = i.path.join(".");
    return path ? `${path}: ${i.message.toLowerCase()}` : i.message.toLowerCase();
  });
  const more = error.issues.length > 4 ? ` (+${error.issues.length - 4} more)` : "";
  return parts.join("; ") + more;
}

/**
 * Parse and validate a JSON request body.
 *
 * Returns a discriminated union rather than throwing, so handlers keep their
 * early-return style:
 *
 *     const parsed = await parseBody(req, SomeSchema);
 *     if (!parsed.ok) return parsed.response;
 *     const { id } = parsed.data;   // genuinely a string
 */
export async function parseBody<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<Parsed<z.infer<S>>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Expected a JSON body" }, { status: 400 }),
    };
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      response: NextResponse.json({ error: zodMessage(result.error) }, { status: 400 }),
    };
  }
  return { ok: true, data: result.data };
}

/** Same, for query strings. Every value arrives as a string — coerce in the schema. */
export function parseQuery<S extends z.ZodType>(req: Request, schema: S): Parsed<z.infer<S>> {
  const sp = new URL(req.url).searchParams;
  const raw: Record<string, string> = {};
  for (const [k, v] of sp.entries()) raw[k] = v;

  const result = schema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      response: NextResponse.json({ error: zodMessage(result.error) }, { status: 400 }),
    };
  }
  return { ok: true, data: result.data };
}

// ---------------------------------------------------------------------------
// Shared field schemas — the same rules the rest of the app already enforces,
// in one place so they can't drift between routes.
// ---------------------------------------------------------------------------

/** Digits-only international number, matching normPhone() in contacts.ts. */
export const zPhone = z
  .string()
  .transform((s) => s.replace(/[^\d]/g, ""))
  .refine((s) => s.length >= 8 && s.length <= 15, "must be a valid number with country code");

/** Mongo ObjectId as a hex string. */
export const zObjectId = z.string().regex(/^[a-f\d]{24}$/i, "must be a valid id");

/** Trimmed, length-capped text. */
export const zText = (max: number) => z.string().trim().max(max);

/** Optional text that treats "" as absent. */
export const zOptionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

/**
 * An http(s) URL.
 *
 * NOT `z.string().url()` — that accepts any valid URI, so `javascript:alert(1)`
 * and `data:text/html,...` pass it. Anything we store and later render or hand
 * to WhatsApp must be restricted to real web schemes.
 */
export const zHttpUrl = z
  .string()
  .max(2000)
  .refine((s) => {
    try {
      const u = new URL(s);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }, "must be an http(s) URL");

/** ISO-8601 timestamp that must actually parse as a date. */
export const zIsoDate = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), "must be a valid date");

/** Config toggles are stored as the literal strings "true" / "false" / "". */
export const zToggle = z.enum(["true", "false", ""]);

export const zRole = z.enum(["agent", "editor", "admin"]);

/** Page number from a query string. */
export const zPage = z.coerce.number().int().min(0).max(100_000).catch(0);

/** Page size from a query string, clamped to a sane window. */
export const zPer = (def: number, max: number) =>
  z.coerce.number().int().min(1).max(max).catch(def);
