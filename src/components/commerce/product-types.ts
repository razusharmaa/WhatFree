// Shared catalog types + money formatting for every commerce surface (list,
// editor, chat picker, orders). Kept in its own module so importing a type
// doesn't drag a whole page component into the bundle.
import type { OptionDef } from "@/lib/variants";

export type WeightUnit = "g" | "kg" | "lb" | "oz";
export const WEIGHT_UNITS: WeightUnit[] = ["g", "kg", "lb", "oz"];

export type VariantRow = {
  id: string;
  label: string;
  options: Record<string, string>;
  price: number;
  sku: string;
  stockQty: number;
  inStock: boolean;
};

export type ProductRow = {
  id: string;
  slug: string;
  name: string;
  price: number;
  compareAtPrice: number;
  costPerItem: number;
  currency: string;
  description: string;
  category: string;
  brand: string;
  tags: string[];
  imageUrl: string;
  images: string[];
  sku: string;
  barcode: string;
  stockQty: number;
  lowStockThreshold: number;
  allowBackorder: boolean;
  inStock: boolean;
  weight: number;
  weightUnit: WeightUnit;
  active: boolean;
  seoTitle: string;
  seoDescription: string;
  options: OptionDef[];
  variants: VariantRow[];
  createdAt: string;
  updatedAt: string;
};

/** "Rs. 1,299" — matches the server's formatPrice exactly. */
export const fmtPrice = (p: number, c: string) =>
  `${c} ${p.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** "Rs. 999" or "Rs. 999 – Rs. 1,499" — mirrors the server's displayPrice. */
export function rowPrice(p: ProductRow): string {
  if (!p.variants?.length) return fmtPrice(p.price, p.currency);
  const sellable = p.variants.filter((v) => v.inStock);
  const prices = (sellable.length ? sellable : p.variants).map((v) => v.price);
  const min = Math.min(...prices),
    max = Math.max(...prices);
  return min === max
    ? fmtPrice(min, p.currency)
    : `${fmtPrice(min, p.currency)} – ${fmtPrice(max, p.currency)}`;
}

/** Profit + margin from the cost price — internal only, mirrors server margin(). */
export function marginOf(price: number, cost: number): { profit: number; percent: number } | null {
  if (!cost || price <= 0) return null;
  const profit = Math.round((price - cost) * 100) / 100;
  return { profit, percent: Math.round((profit / price) * 1000) / 10 };
}
