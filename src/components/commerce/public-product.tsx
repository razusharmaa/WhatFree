"use client";

// The public product page (/p/<slug>) — the "direct product link" you can drop
// in an Instagram bio, an ad, or a WhatsApp broadcast. No login, no app shell:
// gallery, price, option pickers, and one big "Order on WhatsApp" button.
//
// The button opens wa.me with a prefilled message carrying a reference token
// ([#productId.variantId]) that the webhook turns into a one-tap confirmation
// card — so a click on a link becomes a real order without any typing.
import * as React from "react";
import { ShoppingCart, Check, Share2, ImageIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { waToHtml } from "@/lib/whatsapp-format";

export type PublicVariant = {
  id: string;
  label: string;
  options: Record<string, string>;
  price: number;
  inStock: boolean;
  lowStock: boolean;
};

export type PublicProduct = {
  id: string;
  name: string;
  price: number;
  compareAtPrice: number;
  currency: string;
  description: string;
  category: string;
  brand: string;
  images: string[];
  inStock: boolean;
  lowStock: boolean;
  options: { name: string; values: string[] }[];
  variants: PublicVariant[];
};

const money = (p: number, c: string) =>
  `${c} ${p.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function PublicProductView({
  product,
  businessNumber,
  appName,
}: {
  product: PublicProduct;
  businessNumber: string;
  appName: string;
}) {
  const hasOptions = product.options.length > 0 && product.variants.length > 0;

  // Start on the first sellable variant so the page always shows a buyable price.
  const [picked, setPicked] = React.useState<Record<string, string>>(() => {
    if (!hasOptions) return {};
    const first = product.variants.find((v) => v.inStock) || product.variants[0];
    return { ...first.options };
  });
  const [imgIdx, setImgIdx] = React.useState(0);
  const [copied, setCopied] = React.useState(false);

  const variant = React.useMemo(() => {
    if (!hasOptions) return null;
    return (
      product.variants.find((v) =>
        product.options.every((o) => v.options[o.name] === picked[o.name]),
      ) || null
    );
  }, [hasOptions, picked, product.options, product.variants]);

  /** Is this option value reachable at all (any variant with it in stock)? */
  const valueSellable = (optName: string, value: string) =>
    product.variants.some((v) => v.options[optName] === value && v.inStock);

  const price = variant ? variant.price : product.price;
  const sellable = variant ? variant.inStock : product.inStock;
  const lowStock = variant ? variant.lowStock : product.lowStock;
  const discounted = product.compareAtPrice > price;
  const off = discounted
    ? Math.round(((product.compareAtPrice - price) / product.compareAtPrice) * 100)
    : 0;

  const waText = [
    `Hi! I'd like to order *${product.name}*${variant ? ` (${variant.label})` : ""}`,
    `Price: ${money(price, product.currency)}`,
    "",
    `[#${product.id}${variant ? `.${variant.id}` : ""}]`,
  ].join("\n");
  const waLink = `https://wa.me/${businessNumber.replace(/[^\d]/g, "")}?text=${encodeURIComponent(waText)}`;

  const share = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (navigator.share) {
      await navigator.share({ title: product.name, url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const images = product.images.length ? product.images : [""];

  return (
    <div className="min-h-dvh bg-[#f0f2f5] pb-28 dark:bg-[#0b141a]">
      <header className="flex items-center gap-2 bg-[#008069] px-4 py-3 text-white dark:bg-[#202c33]">
        <h1 className="min-w-0 flex-1 truncate font-semibold">{appName}</h1>
        <button
          onClick={share}
          aria-label="Share this product"
          className="shrink-0 rounded-full p-2 transition hover:bg-white/15"
        >
          {copied ? <Check className="h-5 w-5" /> : <Share2 className="h-5 w-5" />}
        </button>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-5 md:py-8">
        <div className="overflow-hidden rounded-2xl border border-black/6 bg-white shadow-sm dark:border-[#222d34] dark:bg-[#111b21] md:grid md:grid-cols-2">
          {/* gallery */}
          <div className="relative aspect-square bg-black/5 dark:bg-white/5">
            {images[imgIdx] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={images[imgIdx]} alt={product.name} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground/40">
                <ImageIcon className="h-16 w-16" />
              </div>
            )}
            {discounted && (
              <span className="absolute left-3 top-3 rounded-full bg-red-500 px-2.5 py-1 text-[11px] font-bold text-white shadow">
                −{off}%
              </span>
            )}
            {!sellable && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-sm font-semibold text-white">
                Out of stock
              </span>
            )}
            {images.length > 1 && (
              <>
                <button
                  onClick={() => setImgIdx((i) => (i - 1 + images.length) % images.length)}
                  aria-label="Previous image"
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1.5 text-white transition hover:bg-black/60"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setImgIdx((i) => (i + 1) % images.length)}
                  aria-label="Next image"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1.5 text-white transition hover:bg-black/60"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5">
                  {images.map((_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 rounded-full transition-all ${i === imgIdx ? "w-4 bg-white" : "w-1.5 bg-white/60"}`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          {/* details */}
          <div className="p-5 md:p-6">
            {(product.brand || product.category) && (
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {[product.brand, product.category].filter(Boolean).join(" · ")}
              </p>
            )}
            <h2 className="text-xl font-semibold tracking-tight md:text-2xl">{product.name}</h2>

            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <span className="text-2xl font-bold text-[#008069] dark:text-[#25d366]">
                {money(price, product.currency)}
              </span>
              {discounted && (
                <span className="text-sm text-muted-foreground line-through">
                  {money(product.compareAtPrice, product.currency)}
                </span>
              )}
            </div>
            {sellable && lowStock && (
              <p className="mt-1 text-[12px] font-medium text-amber-600 dark:text-amber-500">
                Only a few left in stock
              </p>
            )}

            {product.description && (
              // Stored as WhatsApp markup so the same text formats correctly in
              // chat; waToHtml escapes first, then renders it for the web.
              <div
                className="wa-rich mt-3 text-sm leading-relaxed text-muted-foreground"
                dangerouslySetInnerHTML={{ __html: waToHtml(product.description) }}
              />
            )}

            {/* option pickers */}
            {hasOptions &&
              product.options.map((o) => (
                <div key={o.name} className="mt-4">
                  <p className="mb-1.5 text-[13px] font-medium">
                    {o.name}
                    {picked[o.name] && (
                      <span className="ml-1 text-muted-foreground">· {picked[o.name]}</span>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {o.values.map((v) => {
                      const on = picked[o.name] === v;
                      const available = valueSellable(o.name, v);
                      return (
                        <button
                          key={v}
                          onClick={() => setPicked((p) => ({ ...p, [o.name]: v }))}
                          className={`rounded-xl border px-3.5 py-2 text-sm transition ${
                            on
                              ? "border-[#00a884] bg-[#00a884]/10 font-medium text-[#008069] dark:text-[#25d366]"
                              : "border-black/10 hover:border-[#00a884]/50 dark:border-[#222d34]"
                          } ${available ? "" : "opacity-45 line-through"}`}
                        >
                          {v}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

            {hasOptions && !variant && (
              <p className="mt-3 text-[13px] text-amber-600 dark:text-amber-500">
                That combination isn&apos;t available — try another.
              </p>
            )}

            {/* desktop CTA (mobile gets the sticky bar below) */}
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!sellable}
              onClick={(e) => {
                if (!sellable) e.preventDefault();
              }}
              className={`mt-5 hidden w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 font-semibold text-white transition md:inline-flex ${
                sellable
                  ? "bg-[#00a884] hover:bg-[#008f72]"
                  : "pointer-events-none bg-muted-foreground/40"
              }`}
            >
              <ShoppingCart className="h-5 w-5" />
              {sellable ? "Order on WhatsApp" : "Out of stock"}
            </a>
          </div>
        </div>

        <p className="mt-4 text-center text-[12px] text-muted-foreground">
          You&apos;ll be taken to WhatsApp to confirm — no account or payment details needed here.
        </p>
      </main>

      {/* sticky mobile buy bar */}
      <div className="fixed inset-x-0 bottom-0 border-t border-black/6 bg-white/95 p-3 backdrop-blur md:hidden dark:border-[#222d34] dark:bg-[#111b21]/95">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] text-muted-foreground">
              {variant ? variant.label : product.name}
            </p>
            <p className="text-base font-bold text-[#008069] dark:text-[#25d366]">
              {money(price, product.currency)}
            </p>
          </div>
          <a
            href={waLink}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (!sellable) e.preventDefault();
            }}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-5 py-3 font-semibold text-white transition ${
              sellable
                ? "bg-[#00a884] active:scale-[0.98]"
                : "pointer-events-none bg-muted-foreground/40"
            }`}
          >
            <ShoppingCart className="h-5 w-5" />
            {sellable ? "Order" : "Sold out"}
          </a>
        </div>
      </div>
    </div>
  );
}
