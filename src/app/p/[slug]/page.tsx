import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProductByHandle, displayPrice, type Product } from "@/server/commerce/products";
import { getAppConfig } from "@/server/config/app-config";
import { getBaseUrl } from "@/server/config/base-url";
import { isCommerceOn, requireCommercePage } from "@/server/config/features";
import { waToPlain } from "@/lib/whatsapp-format";
import { PublicProductView, type PublicProduct } from "@/components/commerce/public-product";

export const dynamic = "force-dynamic";

// PUBLIC product page (#42b) — the shareable "direct product link". Deliberately
// unauthenticated: this is the page you paste into an ad, a bio or a broadcast.
// Only `active` products resolve; everything else 404s, so unpublishing a
// product instantly kills its public link.

/** Strip the catalog record down to what a stranger is allowed to see. */
function toPublicProduct(p: Product): PublicProduct {
  const gallery = [p.imageUrl, ...p.images].filter(Boolean);
  const low = (qty: number) => qty >= 0 && qty > 0 && qty <= p.lowStockThreshold;
  return {
    id: p.id,
    name: p.name,
    price: p.price,
    compareAtPrice: p.compareAtPrice,
    currency: p.currency,
    description: p.description,
    category: p.category,
    brand: p.brand,
    images: Array.from(new Set(gallery)),
    // Backorder keeps the buy button live even at zero stock.
    inStock: p.inStock || p.allowBackorder,
    lowStock: low(p.stockQty),
    options: p.options,
    // Internal numbers (exact stock, cost price, barcodes) never leave the server.
    variants: p.variants.map((v) => ({
      id: v.id,
      label: v.label,
      options: v.options,
      price: v.price,
      inStock: v.inStock || p.allowBackorder,
      lowStock: low(v.stockQty),
    })),
  };
}

type Props = { params: Promise<{ slug: string }> };

/**
 * OpenGraph tags matter more than usual here: this link is pasted INTO WhatsApp,
 * so these tags are the rich preview (photo + name + price) the customer sees.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!(await isCommerceOn())) return { title: "Product not found" };
  const product = await getProductByHandle(slug);
  if (!product || !product.active) return { title: "Product not found" };

  const cfg = await getAppConfig();
  const baseUrl = await getBaseUrl();
  const title = product.seoTitle || `${product.name} — ${displayPrice(product)}`;
  // Markers like *bold* must never leak into a link preview — strip to plain.
  const description = product.seoDescription
    || waToPlain(product.description).slice(0, 200)
    || `Order ${product.name} on WhatsApp.`;
  const image = product.imageUrl || product.images[0] || "";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: cfg.appName,
      url: `${baseUrl}/p/${product.slug || product.id}`,
      ...(image ? { images: [{ url: image, alt: product.name }] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
    robots: { index: true, follow: true },
    alternates: { canonical: `${baseUrl}/p/${product.slug || product.id}` },
  };
}

export default async function PublicProductPage({ params }: Props) {
  await requireCommercePage(); // every public product link dies with the module
  const { slug } = await params;
  const product = await getProductByHandle(slug);
  if (!product || !product.active) notFound();

  const cfg = await getAppConfig();
  const baseUrl = await getBaseUrl();

  // schema.org Product — what earns the price/availability rich result in
  // search. Built from the same public projection the page renders, so it can
  // never advertise a field the page itself hides.
  const pub = toPublicProduct(product);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: waToPlain(product.description).slice(0, 400) || product.name,
    ...(pub.images.length ? { image: pub.images } : {}),
    ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
    ...(product.sku ? { sku: product.sku } : {}),
    ...(product.category ? { category: product.category } : {}),
    offers: {
      "@type": "Offer",
      price: String(product.price),
      priceCurrency: product.currency,
      availability: pub.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      url: `${baseUrl}/p/${product.slug || product.id}`,
      seller: { "@type": "Organization", name: cfg.appName },
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        // JSON.stringify does not escape "</script>", which would break out of
        // the tag — neutralise the sequence before it reaches the DOM.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <PublicProductView
        product={pub}
        businessNumber={cfg.businessNumber}
        appName={cfg.appName}
      />
    </>
  );
}
