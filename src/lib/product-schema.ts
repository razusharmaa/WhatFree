import { z } from "zod";

// ---------------------------------------------------------------------------
// Product form validation, shared by the editor UI.
//
// Deliberately NOT in @/server — the browser needs it too, and the whole point
// is that the same rule is applied in the form and on the server rather than
// being written twice and drifting.
//
// Everything here takes a STRING, because that is what an <input> holds. The
// old form did `parseFloat(value)` and shipped the result; when the value was
// unparseable that produced NaN, which `JSON.stringify` sends as null, which
// the server read as 0. A price typo became a free product. Rejecting the
// string up front is both a better error message and a real safety net.
// ---------------------------------------------------------------------------

/** A required money field: must be present and a real, non-negative number. */
const requiredMoney = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .refine((s) => Number.isFinite(Number(s)), `${label} must be a number`)
    .refine((s) => Number(s) >= 0, `${label} can't be negative`);

/** An optional money field: blank is fine, but garbage is not. */
const optionalMoney = (label: string) =>
  z
    .string()
    .trim()
    .refine((s) => s === "" || Number.isFinite(Number(s)), `${label} must be a number`)
    .refine((s) => s === "" || Number(s) >= 0, `${label} can't be negative`);

/** Stock: blank means "not tracked". A whole number otherwise. */
const stock = z
  .string()
  .trim()
  .refine((s) => s === "" || Number.isFinite(Number(s)), "Stock must be a number")
  .refine((s) => s === "" || Number.isInteger(Number(s)), "Stock must be a whole number")
  .refine((s) => s === "" || Number(s) >= 0, "Stock can't be negative");

export const ProductDraftSchema = z
  .object({
    name: z.string().trim().min(1, "Product name is required").max(120, "Name is too long"),
    price: requiredMoney("Price"),
    compareAt: optionalMoney("Compare-at price"),
    cost: optionalMoney("Cost per item"),
    stockQty: stock,
    lowStockThreshold: optionalMoney("Low-stock threshold"),
    weight: optionalMoney("Weight"),
    slug: z
      .string()
      .trim()
      .max(120)
      .refine(
        (s) => s === "" || /^[a-z0-9-]+$/.test(s),
        "Link can only use lowercase letters, numbers and dashes",
      ),
    seoTitle: z.string().trim().max(70, "Search title is limited to 70 characters"),
    seoDescription: z.string().trim().max(160, "Search description is limited to 160 characters"),
  })
  // A compare-at price is the "was" price — below the real price it renders as
  // a negative discount, which looks like a bug to customers.
  .refine(
    (d) => d.compareAt === "" || Number(d.compareAt) === 0 || Number(d.compareAt) > Number(d.price),
    { path: ["compareAt"], message: "Compare-at price must be higher than the price" },
  );

export type ProductDraftInput = z.infer<typeof ProductDraftSchema>;

/** Per-variant overrides. Blank inherits from the product. */
export const VariantDraftSchema = z.object({
  price: optionalMoney("Variant price"),
  stockQty: stock,
});

/**
 * Validate the parts of the editor's draft that are numeric or length-limited.
 * Returns a map of field → first error, empty when everything is fine.
 */
export function validateProductDraft(draft: Record<string, unknown>): Record<string, string> {
  const result = ProductDraftSchema.safeParse(draft);
  if (result.success) return {};
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

/** Validate one variant row. Returns the first error, or "". */
export function validateVariantDraft(v: { price: string; stockQty: string }): string {
  const result = VariantDraftSchema.safeParse(v);
  return result.success ? "" : result.error.issues[0]?.message || "";
}

/**
 * Turn a validated string field into the number the API expects.
 * `blank` is what an empty box means for this field (0 for money, -1 for stock).
 */
export function toNumber(value: string, blank: number): number {
  const s = value.trim();
  if (s === "") return blank;
  const n = Number(s);
  return Number.isFinite(n) ? n : blank;
}
