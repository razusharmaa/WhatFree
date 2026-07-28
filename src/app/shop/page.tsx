import type { Metadata } from "next";
import Link from "next/link";
import { Package } from "lucide-react";
import {
  listProducts,
  listCategories,
  displayPrice,
  productPath,
  formatPrice,
} from "@/server/commerce/products";
import { getAppConfig } from "@/server/config/app-config";
import { requireCommercePage } from "@/server/config/features";

export const dynamic = "force-dynamic";

// PUBLIC storefront index — the browsable companion to the per-product share
// links. Server-rendered so it is crawlable, and it only ever lists `active`
// products (the same ones whose /p/<slug> links are already public).

export async function generateMetadata(): Promise<Metadata> {
  const cfg = await getAppConfig();
  return {
    title: `Shop — ${cfg.appName}`,
    description: `Browse products from ${cfg.appName} and order on WhatsApp.`,
  };
}

type Props = { searchParams: Promise<{ category?: string }> };

export default async function ShopPage({ searchParams }: Props) {
  await requireCommercePage(); // storefront disappears when the module is off
  const { category } = await searchParams;
  const [products, categories, cfg] = await Promise.all([
    listProducts(true, category ? { category } : {}),
    listCategories(true),
    getAppConfig(),
  ]);

  return (
    <div className="min-h-dvh bg-[#f0f2f5] dark:bg-[#0b141a]">
      <header className="bg-[#008069] px-4 py-4 text-white dark:bg-[#202c33]">
        <div className="mx-auto max-w-5xl">
          <h1 className="text-lg font-semibold tracking-tight">{cfg.appName}</h1>
          <p className="text-[12px] text-white/75">Tap any product to order on WhatsApp</p>
        </div>
      </header>

      {categories.length > 0 && (
        <nav className="border-b border-black/6 bg-white px-4 py-2.5 dark:border-[#222d34] dark:bg-[#111b21]">
          <div className="mx-auto flex max-w-5xl gap-2 overflow-x-auto">
            <CategoryChip href="/shop" label="All" active={!category} />
            {categories.map((c) => (
              <CategoryChip
                key={c}
                href={`/shop?category=${encodeURIComponent(c)}`}
                label={c}
                active={category === c}
              />
            ))}
          </div>
        </nav>
      )}

      <main className="mx-auto max-w-5xl p-4 md:p-6">
        {products.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-20 text-muted-foreground">
            <Package className="h-12 w-12" />
            <p>Nothing here yet — check back soon.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => {
              const discounted = p.compareAtPrice > p.price;
              return (
                <Link
                  key={p.id}
                  href={productPath(p)}
                  className="group overflow-hidden rounded-xl border border-black/6 bg-white transition hover:shadow-md dark:border-[#222d34] dark:bg-[#111b21]"
                >
                  <div className="relative aspect-square bg-black/5 dark:bg-white/5">
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-muted-foreground/40">
                        <Package className="h-10 w-10" />
                      </div>
                    )}
                    {!p.inStock && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-xs font-semibold text-white">
                        Out of stock
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="text-sm font-semibold text-[#008069] dark:text-[#25d366]">
                      {displayPrice(p)}
                    </p>
                    {discounted && (
                      <p className="text-[11px] text-muted-foreground line-through">
                        {formatPrice(p.compareAtPrice, p.currency)}
                      </p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

function CategoryChip({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
        active
          ? "bg-[#00a884] text-white"
          : "bg-black/5 text-muted-foreground hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15"
      }`}
    >
      {label}
    </Link>
  );
}
