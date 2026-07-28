import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { slugify, variantKeys, MAX_OPTIONS, MAX_OPTION_VALUES as MAX_VALUES } from "@/lib/variants";

export { slugify };

// ---------------------------------------------------------------------------
// Product catalog (#42) — lives in OUR database, not Meta Commerce Manager.
//
// Why in-app instead of a Meta catalog: native catalog messages require a
// catalog created and linked in Commerce Manager plus a product feed — heavy
// manual setup that most small teams never finish. This catalog works the
// moment a product is added: products are sent into chats as interactive
// image-header messages with an "Order now" button (see send-product), and
// the tap creates a real order. If a Meta catalog is connected later, the
// webhook already ingests its native cart messages too (orders.ts).
//
// A product is either SIMPLE (one price, one stock number) or has OPTIONS
// (Size / Colour / …). Options generate VARIANTS — the cartesian product of
// every value — and each variant carries its own price, SKU and stock. The
// variant list is always rebuilt on the server from the options, so a client
// can never inject a combination that doesn't exist.
//
// Every product also has a `slug` powering its public share link (/p/<slug>),
// which is what makes a product sendable anywhere — WhatsApp, Instagram bio,
// ads — not just inside a chat.
// ---------------------------------------------------------------------------

export type ProductOption = { name: string; values: string[] };

export type ProductVariant = {
  id: string; // stable, derived from the option values ("m-red") — used in button ids
  label: string; // "M / Red"
  options: Record<string, string>; // { Size: "M", Colour: "Red" }
  price: number;
  sku: string;
  stockQty: number; // -1 = not tracked
  inStock: boolean;
};

export type Product = {
  id: string;
  slug: string; // public share link: /p/<slug>
  name: string;
  price: number; // base price (also the price of a simple product)
  compareAtPrice: number; // 0 = no discount; when > price it renders struck-through
  costPerItem: number; // 0 = unset; drives the profit/margin readout (never public)
  currency: string; // display label, e.g. "Rs." or "$"
  description: string;
  category: string;
  brand: string;
  tags: string[];
  imageUrl: string; // primary image
  images: string[]; // extra gallery images (public product page)
  sku: string;
  barcode: string;
  stockQty: number; // simple products only; -1 = not tracked
  lowStockThreshold: number; // "only a few left" cutoff on the public page
  allowBackorder: boolean; // keep selling after stock hits zero
  inStock: boolean;
  weight: number; // 0 = unset
  weightUnit: WeightUnit;
  active: boolean; // inactive products are hidden from the chat picker + public pages
  seoTitle: string; // falls back to the product name
  seoDescription: string; // falls back to the description
  options: ProductOption[];
  variants: ProductVariant[];
  createdAt: string;
  updatedAt: string;
};

export type WeightUnit = "g" | "kg" | "lb" | "oz";
const WEIGHT_UNITS: WeightUnit[] = ["g", "kg", "lb", "oz"];

const MAX_PRODUCTS = 500;
const MAX_IMAGES = 8;
const MAX_TAGS = 20;
const DEFAULT_LOW_STOCK = 5;

function docToProduct(d: Record<string, unknown>): Product {
  const variants = Array.isArray(d.variants) ? (d.variants as ProductVariant[]) : [];
  return {
    id: String(d._id),
    slug: (d.slug as string) || "",
    name: (d.name as string) || "",
    price: typeof d.price === "number" ? d.price : 0,
    compareAtPrice: typeof d.compareAtPrice === "number" ? d.compareAtPrice : 0,
    costPerItem: typeof d.costPerItem === "number" ? d.costPerItem : 0,
    currency: (d.currency as string) || "Rs.",
    description: (d.description as string) || "",
    category: (d.category as string) || "",
    brand: (d.brand as string) || "",
    tags: Array.isArray(d.tags) ? (d.tags as string[]).filter(Boolean).slice(0, MAX_TAGS) : [],
    imageUrl: (d.imageUrl as string) || "",
    images: Array.isArray(d.images)
      ? (d.images as string[]).filter(Boolean).slice(0, MAX_IMAGES)
      : [],
    sku: (d.sku as string) || "",
    barcode: (d.barcode as string) || "",
    stockQty: typeof d.stockQty === "number" ? d.stockQty : -1,
    lowStockThreshold:
      typeof d.lowStockThreshold === "number" ? d.lowStockThreshold : DEFAULT_LOW_STOCK,
    allowBackorder: d.allowBackorder === true,
    inStock: d.inStock !== false,
    weight: typeof d.weight === "number" ? d.weight : 0,
    weightUnit: WEIGHT_UNITS.includes(d.weightUnit as WeightUnit)
      ? (d.weightUnit as WeightUnit)
      : "kg",
    active: d.active !== false,
    seoTitle: (d.seoTitle as string) || "",
    seoDescription: (d.seoDescription as string) || "",
    options: Array.isArray(d.options) ? (d.options as ProductOption[]) : [],
    variants,
    createdAt: (d.createdAt as string) || "",
    updatedAt: (d.updatedAt as string) || "",
  };
}

export type ProductInput = {
  name?: unknown;
  price?: unknown;
  compareAtPrice?: unknown;
  costPerItem?: unknown;
  currency?: unknown;
  description?: unknown;
  category?: unknown;
  brand?: unknown;
  tags?: unknown;
  imageUrl?: unknown;
  images?: unknown;
  sku?: unknown;
  barcode?: unknown;
  stockQty?: unknown;
  lowStockThreshold?: unknown;
  allowBackorder?: unknown;
  inStock?: unknown;
  weight?: unknown;
  weightUnit?: unknown;
  active?: unknown;
  seoTitle?: unknown;
  seoDescription?: unknown;
  slug?: unknown;
  options?: unknown;
  variants?: unknown;
};

/** Money → 2dp, never negative. Returns null when the input isn't a number. */
/**
 * Strict numeric coercion. Returns null for anything that is not a real number.
 *
 * The subtle case this exists for: a form that does `parseFloat("abc")` produces
 * NaN, and `JSON.stringify` serialises NaN as **null**. `Number(null)` is 0, and
 * 0 passes every `Number.isFinite(n) && n >= 0` check — so a typo in a price
 * box silently became a product priced at zero, and a typo in a stock box
 * silently marked it out of stock. Empty string has the same problem.
 */
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function money(v: unknown): number | null {
  const n = num(v);
  return n !== null && n >= 0 ? Math.round(n * 100) / 100 : null;
}

// ---- options & variants ---------------------------------------------------

function normalizeOptions(raw: unknown): ProductOption[] {
  if (!Array.isArray(raw)) return [];
  const out: ProductOption[] = [];
  const seenName = new Set<string>();
  for (const o of raw.slice(0, MAX_OPTIONS)) {
    const rec = (o || {}) as { name?: unknown; values?: unknown };
    const name = String(rec.name ?? "")
      .trim()
      .slice(0, 30);
    if (!name || seenName.has(name.toLowerCase())) continue;
    const values: string[] = [];
    const seenVal = new Set<string>();
    const rawValues = Array.isArray(rec.values) ? rec.values : [];
    for (const v of rawValues.slice(0, MAX_VALUES)) {
      const val = String(v ?? "")
        .trim()
        .slice(0, 40);
      if (!val || seenVal.has(val.toLowerCase())) continue;
      seenVal.add(val.toLowerCase());
      values.push(val);
    }
    if (values.length === 0) continue; // an option with no values is meaningless
    seenName.add(name.toLowerCase());
    out.push({ name, values });
  }
  return out;
}

/**
 * Rebuild the variant list from the options — the server is authoritative, so a
 * client can never inject a combination that doesn't exist. Per-variant price /
 * sku / stock the client sent are merged back in by id (the ids come from the
 * shared `variantKeys` helper the form uses too), so editing a product keeps
 * the numbers you already typed.
 */
function buildVariants(
  options: ProductOption[],
  basePrice: number,
  incoming: unknown,
  existing: ProductVariant[] = [],
): ProductVariant[] {
  if (options.length === 0) return [];
  // Stored variants are the baseline; the payload only OVERRIDES what it names.
  // Without this, a partial update (say, toggling one variant) would silently
  // reset every other variant's price and stock back to the product defaults.
  const prev = new Map<string, Partial<ProductVariant>>();
  for (const v of existing) prev.set(v.id, { ...v });
  if (Array.isArray(incoming)) {
    for (const v of incoming) {
      const rec = (v || {}) as Partial<ProductVariant>;
      if (!rec.id) continue;
      const id = String(rec.id);
      prev.set(id, { ...prev.get(id), ...rec });
    }
  }
  return variantKeys(options).map(({ id, label, options: opts }) => {
    const p = prev.get(id) || {};
    // num(), not Number(): a blank or unparseable variant price must fall back
    // to the product's base price, never to a free product.
    const rawPrice = num(p.price);
    const price = rawPrice !== null && rawPrice >= 0 ? Math.round(rawPrice * 100) / 100 : basePrice;
    const rawQty = num(p.stockQty);
    const stockQty = rawQty !== null ? Math.max(-1, Math.trunc(rawQty)) : -1;
    const inStock = p.inStock === false ? false : stockQty < 0 || stockQty > 0;
    return {
      id,
      label,
      options: opts,
      price,
      sku: String(p.sku || "")
        .trim()
        .slice(0, 60),
      stockQty,
      inStock,
    };
  });
}

/** Validate + normalize product fields. Returns an error string or the clean patch. */
function normalizeInput(
  input: ProductInput,
  partial: boolean,
  current?: Product,
): string | Record<string, unknown> {
  const set: Record<string, unknown> = {};

  if (input.name !== undefined || !partial) {
    const name = String(input.name || "")
      .trim()
      .slice(0, 120);
    if (!name) return "Product name is required";
    set.name = name;
  }
  if (input.price !== undefined || !partial) {
    const price = num(input.price);
    if (price === null || price < 0) return "Enter a valid price";
    set.price = Math.round(price * 100) / 100;
  }
  if (input.compareAtPrice !== undefined) set.compareAtPrice = money(input.compareAtPrice) ?? 0;
  if (input.costPerItem !== undefined) set.costPerItem = money(input.costPerItem) ?? 0;
  if (input.currency !== undefined)
    set.currency =
      String(input.currency || "Rs.")
        .trim()
        .slice(0, 8) || "Rs.";
  if (input.description !== undefined)
    set.description = String(input.description || "")
      .trim()
      .slice(0, 2000);
  if (input.category !== undefined)
    set.category = String(input.category || "")
      .trim()
      .slice(0, 40);
  if (input.brand !== undefined)
    set.brand = String(input.brand || "")
      .trim()
      .slice(0, 60);
  if (input.tags !== undefined) {
    const seen = new Set<string>();
    set.tags = (Array.isArray(input.tags) ? input.tags : [])
      .map((t) =>
        String(t || "")
          .trim()
          .slice(0, 30),
      )
      .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
      .slice(0, MAX_TAGS);
  }
  if (input.barcode !== undefined)
    set.barcode = String(input.barcode || "")
      .trim()
      .slice(0, 60);
  if (input.lowStockThreshold !== undefined) {
    const n = num(input.lowStockThreshold);
    set.lowStockThreshold = n !== null && n >= 0 ? Math.trunc(n) : DEFAULT_LOW_STOCK;
  }
  if (input.allowBackorder !== undefined) set.allowBackorder = input.allowBackorder === true;
  if (input.weight !== undefined) {
    const w = num(input.weight);
    set.weight = w !== null && w >= 0 ? Math.round(w * 1000) / 1000 : 0;
  }
  if (input.weightUnit !== undefined) {
    set.weightUnit = WEIGHT_UNITS.includes(input.weightUnit as WeightUnit)
      ? input.weightUnit
      : "kg";
  }
  if (input.seoTitle !== undefined)
    set.seoTitle = String(input.seoTitle || "")
      .trim()
      .slice(0, 70);
  if (input.seoDescription !== undefined)
    set.seoDescription = String(input.seoDescription || "")
      .trim()
      .slice(0, 160);
  if (input.imageUrl !== undefined)
    set.imageUrl = String(input.imageUrl || "")
      .trim()
      .slice(0, 500);
  if (input.images !== undefined) {
    set.images = (Array.isArray(input.images) ? input.images : [])
      .map((u) =>
        String(u || "")
          .trim()
          .slice(0, 500),
      )
      .filter(Boolean)
      .slice(0, MAX_IMAGES);
  }
  if (input.sku !== undefined)
    set.sku = String(input.sku || "")
      .trim()
      .slice(0, 60);
  if (input.stockQty !== undefined) {
    // A blank or unparseable stock box means "not tracked" (-1), NOT zero.
    // Number(null) is 0, which would silently mark the product out of stock.
    const q = num(input.stockQty);
    set.stockQty = q !== null ? Math.max(-1, Math.trunc(q)) : -1;
  }
  if (input.inStock !== undefined) set.inStock = input.inStock !== false;
  if (input.active !== undefined) set.active = input.active !== false;

  // Options drive variants: whenever options are supplied, the variant list is
  // regenerated from them (never trusted from the client).
  if (input.options !== undefined) {
    const options = normalizeOptions(input.options);
    const basePrice = (set.price as number) ?? current?.price ?? 0;
    set.options = options;
    set.variants = buildVariants(options, basePrice, input.variants, current?.variants);
  } else if (input.variants !== undefined && current) {
    // Only per-variant numbers changed (inline edits) — rebuild from the stored options.
    set.variants = buildVariants(
      current.options,
      (set.price as number) ?? current.price,
      input.variants,
      current.variants,
    );
  }

  // A tracked simple product with 0 left is out of stock, full stop.
  const qty = set.stockQty as number | undefined;
  if (qty !== undefined && qty === 0) set.inStock = false;

  return set;
}

/** Reserve a unique slug (product-1, product-2, … on collision). */
async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
  const db = await getDb();
  const root = base || "product";
  for (let n = 1; n <= 50; n++) {
    const slug = n === 1 ? root : `${root}-${n}`;
    const clash = await db.collection("wa_products").findOne({
      slug,
      ...(excludeId && ObjectId.isValid(excludeId)
        ? { _id: { $ne: new ObjectId(excludeId) } }
        : {}),
    });
    if (!clash) return slug;
  }
  return `${root}-${Date.now().toString(36)}`;
}

// ---- queries --------------------------------------------------------------

export type ListOpts = { activeOnly?: boolean; category?: string };

/** List products. `activeOnly` = the chat picker / storefront view (sellable items only). */
export async function listProducts(activeOnly = false, opts: ListOpts = {}): Promise<Product[]> {
  const db = await getDb();
  const filter: Record<string, unknown> = activeOnly ? { active: { $ne: false } } : {};
  if (opts.category) filter.category = opts.category;
  const rows = await db
    .collection("wa_products")
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(MAX_PRODUCTS)
    .toArray();
  return rows.map(docToProduct);
}

/** Distinct category names (for the catalog filter + storefront nav). */
export async function listCategories(activeOnly = false): Promise<string[]> {
  const db = await getDb();
  const raw = await db
    .collection("wa_products")
    .distinct("category", activeOnly ? { active: { $ne: false } } : {});
  return (raw as unknown[])
    .map((c) => String(c || ""))
    .filter(Boolean)
    .sort();
}

export async function getProduct(id: string): Promise<Product | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  const d = await db.collection("wa_products").findOne({ _id: new ObjectId(id) });
  return d ? docToProduct(d) : null;
}

/**
 * Public lookup for /p/<handle>. Accepts a slug OR a raw id, so products
 * created before slugs existed still resolve at /p/<id> without a migration.
 */
export async function getProductByHandle(handle: string): Promise<Product | null> {
  const h = String(handle || "").trim();
  if (!h) return null;
  const db = await getDb();
  const bySlug = await db.collection("wa_products").findOne({ slug: h });
  if (bySlug) return docToProduct(bySlug);
  return getProduct(h);
}

// ---- writes ---------------------------------------------------------------

export async function createProduct(input: ProductInput): Promise<string | Product> {
  const set = normalizeInput(input, false);
  if (typeof set === "string") return set;
  const db = await getDb();
  const count = await db.collection("wa_products").countDocuments({});
  if (count >= MAX_PRODUCTS) return `You can keep at most ${MAX_PRODUCTS} products`;

  const wanted = slugify(String(input.slug || "") || (set.name as string));
  const slug = await uniqueSlug(wanted);
  const now = new Date().toISOString();
  const doc = {
    currency: "Rs.",
    description: "",
    category: "",
    brand: "",
    tags: [] as string[],
    imageUrl: "",
    images: [] as string[],
    sku: "",
    barcode: "",
    compareAtPrice: 0,
    costPerItem: 0,
    stockQty: -1,
    lowStockThreshold: DEFAULT_LOW_STOCK,
    allowBackorder: false,
    inStock: true,
    weight: 0,
    weightUnit: "kg" as WeightUnit,
    active: true,
    seoTitle: "",
    seoDescription: "",
    options: [] as ProductOption[],
    variants: [] as ProductVariant[],
    ...set,
    slug,
    createdAt: now,
    updatedAt: now,
  };
  const r = await db.collection("wa_products").insertOne(doc);
  return docToProduct({ _id: r.insertedId, ...doc });
}

export async function updateProduct(id: string, input: ProductInput): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid product";
  const current = await getProduct(id);
  if (!current) return "Product not found";

  const set = normalizeInput(input, true, current);
  if (typeof set === "string") return set;

  // Re-slug only when explicitly asked (renaming shouldn't silently break links
  // that are already out in the world).
  if (input.slug !== undefined) {
    set.slug = await uniqueSlug(slugify(String(input.slug || "") || current.name), id);
  } else if (!current.slug) {
    set.slug = await uniqueSlug(slugify(current.name), id); // backfill legacy rows
  }

  // Checked AFTER the slug work above — a slug-only change is a real change.
  if (Object.keys(set).length === 0) return "Nothing to update";

  const db = await getDb();
  const r = await db
    .collection("wa_products")
    .updateOne(
      { _id: new ObjectId(id) },
      { $set: { ...set, updatedAt: new Date().toISOString() } },
    );
  if (r.matchedCount === 0) return "Product not found";
  return null;
}

export async function deleteProduct(id: string): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid product";
  const db = await getDb();
  const r = await db.collection("wa_products").deleteOne({ _id: new ObjectId(id) });
  if (r.deletedCount === 0) return "Product not found";
  return null;
}

// ---- selling helpers (shared by chat, storefront and orders) ---------------

/** "Rs. 1,299" — one shared money formatter so every surface renders identically. */
export function formatPrice(price: number, currency: string): string {
  return `${currency} ${price.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export const hasOptions = (p: Product) => p.options.length > 0 && p.variants.length > 0;

export function findVariant(p: Product, variantId?: string | null): ProductVariant | null {
  if (!variantId) return null;
  return p.variants.find((v) => v.id === variantId) || null;
}

/** The price actually charged for a product (+ variant, when one is chosen). */
export function priceOf(p: Product, variantId?: string | null): number {
  return findVariant(p, variantId)?.price ?? p.price;
}

/** Cheapest → dearest across sellable variants (used for "from Rs. X" labels). */
export function priceRange(p: Product): { min: number; max: number } {
  if (!hasOptions(p)) return { min: p.price, max: p.price };
  const sellable = p.variants.filter((v) => v.inStock);
  const prices = (sellable.length ? sellable : p.variants).map((v) => v.price);
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

/** "Rs. 999" or "Rs. 999 – Rs. 1,499" for products whose variants differ. */
export function displayPrice(p: Product): string {
  const { min, max } = priceRange(p);
  return min === max
    ? formatPrice(min, p.currency)
    : `${formatPrice(min, p.currency)} – ${formatPrice(max, p.currency)}`;
}

/**
 * Can this be bought right now? Variant products need a sellable variant.
 * `allowBackorder` keeps a product orderable after stock runs out (pre-orders,
 * made-to-order goods) — the shop decides, not the counter.
 */
export function isSellable(p: Product, variantId?: string | null): boolean {
  if (!p.active) return false;
  if (p.allowBackorder) return true;
  if (hasOptions(p)) {
    if (variantId) return findVariant(p, variantId)?.inStock === true;
    return p.variants.some((v) => v.inStock);
  }
  return p.inStock;
}

/** Profit + margin from the cost price — internal only, never sent to customers. */
export function margin(p: Product): { profit: number; percent: number } | null {
  if (!p.costPerItem || p.price <= 0) return null;
  const profit = Math.round((p.price - p.costPerItem) * 100) / 100;
  return { profit, percent: Math.round((profit / p.price) * 1000) / 10 };
}

/** Public share path — slug when present, id as the legacy fallback. */
export const productPath = (p: Product) => `/p/${p.slug || p.id}`;

/**
 * Reserve stock for an order. Only touches products/variants that TRACK stock
 * (stockQty >= 0); untracked ones are unlimited. The decrement is a guarded
 * atomic update, so two simultaneous orders can never push stock negative.
 * Returns false when there wasn't enough left.
 */
export async function reserveStock(
  productId: string,
  variantId: string | null,
  qty: number,
): Promise<boolean> {
  if (!ObjectId.isValid(productId) || qty <= 0) return true; // nothing to reserve
  const db = await getDb();
  const _id = new ObjectId(productId);

  // Backorders are allowed to run the counter negative — the shop opted in, and
  // the oversold quantity is exactly what tells them how much to restock.
  const backorder = (await getProduct(productId))?.allowBackorder === true;
  if (backorder) {
    if (variantId) {
      await db
        .collection("wa_products")
        .updateOne(
          { _id, variants: { $elemMatch: { id: variantId, stockQty: { $gte: 0 } } } },
          { $inc: { "variants.$[v].stockQty": -qty } },
          { arrayFilters: [{ "v.id": variantId, "v.stockQty": { $gte: 0 } }] },
        );
    } else {
      await db
        .collection("wa_products")
        .updateOne({ _id, stockQty: { $gte: 0 } }, { $inc: { stockQty: -qty } });
    }
    return true;
  }

  if (variantId) {
    const r = await db
      .collection("wa_products")
      .updateOne(
        { _id, variants: { $elemMatch: { id: variantId, stockQty: { $gte: qty } } } },
        { $inc: { "variants.$[v].stockQty": -qty } },
        { arrayFilters: [{ "v.id": variantId, "v.stockQty": { $gte: qty } }] },
      );
    if (r.matchedCount === 0) {
      // Either untracked (stockQty -1 → nothing to reserve) or genuinely short.
      const p = await getProduct(productId);
      const v = p ? findVariant(p, variantId) : null;
      return !!v && v.stockQty < 0;
    }
    await syncStockFlags(productId);
    return true;
  }

  const r = await db
    .collection("wa_products")
    .updateOne({ _id, stockQty: { $gte: qty } }, { $inc: { stockQty: -qty } });
  if (r.matchedCount === 0) {
    const p = await getProduct(productId);
    return !!p && p.stockQty < 0;
  }
  await syncStockFlags(productId);
  return true;
}

/**
 * Give stock back — a canceled order returns its items to the shelf. Only
 * touches tracked stock, and re-enables anything that was auto-marked sold out.
 */
export async function releaseStock(
  productId: string,
  variantId: string | null,
  qty: number,
): Promise<void> {
  if (!ObjectId.isValid(productId) || qty <= 0) return;
  const db = await getDb();
  const _id = new ObjectId(productId);

  if (variantId) {
    await db
      .collection("wa_products")
      .updateOne(
        { _id, variants: { $elemMatch: { id: variantId, stockQty: { $gte: 0 } } } },
        { $inc: { "variants.$[v].stockQty": qty }, $set: { "variants.$[v].inStock": true } },
        { arrayFilters: [{ "v.id": variantId, "v.stockQty": { $gte: 0 } }] },
      );
  } else {
    await db
      .collection("wa_products")
      .updateOne(
        { _id, stockQty: { $gte: 0 } },
        { $inc: { stockQty: qty }, $set: { inStock: true } },
      );
  }
}

/** Flip inStock off for anything that just hit zero (and the product when all variants are gone). */
async function syncStockFlags(productId: string): Promise<void> {
  const p = await getProduct(productId);
  if (!p) return;
  const db = await getDb();
  const set: Record<string, unknown> = {};

  if (hasOptions(p)) {
    const variants = p.variants.map((v) => ({
      ...v,
      inStock: v.stockQty === 0 ? false : v.inStock,
    }));
    set.variants = variants;
    if (!variants.some((v) => v.inStock)) set.inStock = false;
  } else if (p.stockQty === 0) {
    set.inStock = false;
  }
  if (Object.keys(set).length === 0) return;
  await db
    .collection("wa_products")
    .updateOne(
      { _id: new ObjectId(productId) },
      { $set: { ...set, updatedAt: new Date().toISOString() } },
    );
}
