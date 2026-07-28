import { describe, it, expect } from "vitest";
import { validateProductDraft, validateVariantDraft, toNumber } from "@/lib/product-schema";

// Regression tests for a bug that shipped: a typo in a price box silently
// created a product priced at zero. The chain was
//   parseFloat("abc") -> NaN -> JSON.stringify -> null -> Number(null) -> 0
// and every `Number.isFinite` guard in the codebase passed it.

const draft = (over: Record<string, string> = {}) => ({
  name: "Test", price: "100", compareAt: "", cost: "", stockQty: "",
  lowStockThreshold: "5", weight: "", slug: "", seoTitle: "", seoDescription: "",
  ...over,
});

describe("the null-to-zero trap", () => {
  it("proves the mechanism still exists in JS", () => {
    expect(JSON.stringify({ x: NaN })).toBe('{"x":null}');
    expect(Number(null)).toBe(0);
    expect(Number("")).toBe(0);
    // ...which is why every isFinite check let it through
    expect(Number.isFinite(Number(null))).toBe(true);
  });

  it("rejects an unparseable price before it can be sent", () => {
    expect(validateProductDraft(draft({ price: "abc" })).price).toBeTruthy();
    expect(validateProductDraft(draft({ price: "" })).price).toBeTruthy();
    expect(validateProductDraft(draft({ price: "-5" })).price).toBeTruthy();
  });

  it("accepts a real price", () => {
    expect(validateProductDraft(draft({ price: "249.99" }))).toEqual({});
  });

  it("rejects garbage in optional money fields instead of silently zeroing", () => {
    expect(validateProductDraft(draft({ cost: "abc" })).cost).toBeTruthy();
    expect(validateProductDraft(draft({ weight: "heavy" })).weight).toBeTruthy();
  });

  it("still allows those fields to be blank", () => {
    expect(validateProductDraft(draft({ cost: "", weight: "", compareAt: "" }))).toEqual({});
  });
});

describe("stock", () => {
  it("rejects non-numeric and fractional stock", () => {
    expect(validateProductDraft(draft({ stockQty: "abc" })).stockQty).toBeTruthy();
    expect(validateProductDraft(draft({ stockQty: "1.5" })).stockQty).toBeTruthy();
    expect(validateProductDraft(draft({ stockQty: "-3" })).stockQty).toBeTruthy();
  });

  it("treats blank as valid — it means 'not tracked'", () => {
    expect(validateProductDraft(draft({ stockQty: "" }))).toEqual({});
  });

  it("accepts zero, which legitimately means sold out", () => {
    expect(validateProductDraft(draft({ stockQty: "0" }))).toEqual({});
  });
});

describe("compare-at price", () => {
  it("must be above the real price, or it renders as a negative discount", () => {
    expect(validateProductDraft(draft({ price: "100", compareAt: "80" })).compareAt).toBeTruthy();
    expect(validateProductDraft(draft({ price: "100", compareAt: "150" }))).toEqual({});
  });

  it("allows blank or zero to mean 'no discount'", () => {
    expect(validateProductDraft(draft({ price: "100", compareAt: "" }))).toEqual({});
    expect(validateProductDraft(draft({ price: "100", compareAt: "0" }))).toEqual({});
  });
});

describe("public link slug", () => {
  it("only allows url-safe characters", () => {
    expect(validateProductDraft(draft({ slug: "Red Shirt!" })).slug).toBeTruthy();
    expect(validateProductDraft(draft({ slug: "red-shirt-2" }))).toEqual({});
    expect(validateProductDraft(draft({ slug: "" }))).toEqual({});
  });
});

describe("SEO limits match what search engines actually show", () => {
  it("caps the title at 70 and description at 160", () => {
    expect(validateProductDraft(draft({ seoTitle: "x".repeat(71) })).seoTitle).toBeTruthy();
    expect(validateProductDraft(draft({ seoDescription: "x".repeat(161) })).seoDescription).toBeTruthy();
    expect(validateProductDraft(draft({ seoTitle: "x".repeat(70) }))).toEqual({});
  });
});

describe("variants", () => {
  it("rejects a bad variant price", () => {
    expect(validateVariantDraft({ price: "abc", stockQty: "" })).toBeTruthy();
  });

  it("allows blank so the variant inherits the base price", () => {
    expect(validateVariantDraft({ price: "", stockQty: "" })).toBe("");
  });
});

describe("toNumber — the conversion the form actually uses", () => {
  it("uses the blank fallback for empty and unparseable input", () => {
    expect(toNumber("", -1)).toBe(-1);   // stock: not tracked
    expect(toNumber("abc", -1)).toBe(-1);
    expect(toNumber("", 0)).toBe(0);     // money: zero
    expect(toNumber("   ", 0)).toBe(0);
  });

  it("never returns NaN", () => {
    for (const v of ["", "abc", "1.2.3", "--5", "NaN", "Infinity"]) {
      expect(Number.isFinite(toNumber(v, 0))).toBe(true);
    }
  });

  it("passes real numbers through", () => {
    expect(toNumber("249.99", 0)).toBe(249.99);
    expect(toNumber("0", -1)).toBe(0);
  });
});
