import type { MetadataRoute } from "next";
import { DOCS } from "@/server/docs/docs-content";
import { isCommerceOn } from "@/server/config/features";
import { listProducts, productPath } from "@/server/commerce/products";

const BASE = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");

/** Cap: a sitemap is a discovery aid, not a database dump. */
const MAX_PRODUCTS = 2000;

// Only the genuinely public surface belongs here. The inbox, admin area and
// every authenticated route are excluded — listing them would just advertise
// login pages to crawlers.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticPages: MetadataRoute.Sitemap = [
    { url: `${BASE}/docs`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    ...DOCS.map((d) => ({
      url: `${BASE}/docs/${d.slug}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    { url: `${BASE}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];

  // Storefront pages only exist while the Commerce module is on. Never let a
  // failure here take down the whole sitemap.
  try {
    if (!(await isCommerceOn())) return staticPages;
    const products = await listProducts(true);
    return [
      ...staticPages,
      { url: `${BASE}/shop`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
      ...products.slice(0, MAX_PRODUCTS).map((p) => ({
        url: `${BASE}${productPath(p)}`,
        lastModified: now,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      })),
    ];
  } catch {
    return staticPages;
  }
}
