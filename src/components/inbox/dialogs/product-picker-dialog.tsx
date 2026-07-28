"use client";

// Product picker (#43): searchable grid of active catalog products — tap one
// to send it into the open chat as an interactive card with "Order now".
import * as React from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Search, Package, Loader2, ImageIcon, ArrowRight, Layers } from "lucide-react";
import { rowPrice, type ProductRow } from "@/components/commerce/product-types";

export function ProductPickerDialog({
  open,
  onClose,
  onPick,
  sending,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (product: ProductRow) => void;
  sending: boolean;
}) {
  const [products, setProducts] = React.useState<ProductRow[] | null>(null);
  const [q, setQ] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setQ("");
    fetch("/api/products?active=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setProducts(d?.products || []))
      .catch(() => setProducts([]));
  }, [open]);

  const query = q.trim().toLowerCase();
  const filtered = (products || []).filter(
    (p) => !query || p.name.toLowerCase().includes(query) || p.sku.toLowerCase().includes(query),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5 text-[#00a884]" /> Send a product
          </DialogTitle>
          <DialogDescription>
            Sends a tappable card — the customer can order with one tap. Products with options let
            them pick size/colour right in the chat.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search products…"
            className="h-9 pl-8"
          />
        </div>

        <div className="max-h-[50vh] overflow-y-auto">
          {products === null ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
              <Package className="h-10 w-10 opacity-50" />
              <p>{query ? "No products match your search." : "No active products yet."}</p>
              {!query && (
                <Link
                  href="/products"
                  className="inline-flex items-center gap-1 text-[#008069] hover:underline dark:text-[#25d366]"
                >
                  Open the catalog <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {filtered.map((p) => (
                <button
                  key={p.id}
                  onClick={() => onPick(p)}
                  disabled={sending || !p.inStock}
                  title={p.inStock ? `Send ${p.name}` : "Out of stock"}
                  className="group overflow-hidden rounded-xl border text-left transition hover:border-[#00a884]/50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#222d34]"
                >
                  <div className="relative aspect-square bg-black/5 dark:bg-white/5">
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-muted-foreground/40">
                        <ImageIcon className="h-8 w-8" />
                      </div>
                    )}
                    {!p.inStock && (
                      <span className="absolute left-1.5 top-1.5 rounded-full bg-red-500/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                        Out of stock
                      </span>
                    )}
                    {p.variants?.length > 0 && (
                      <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-full bg-black/60 px-1.5 py-0.5 text-[9px] font-medium text-white">
                        <Layers className="h-2.5 w-2.5" /> {p.variants.length}
                      </span>
                    )}
                    {sending && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-white">
                        <Loader2 className="h-5 w-5 animate-spin" />
                      </span>
                    )}
                  </div>
                  <div className="p-2">
                    <p className="truncate text-xs font-medium">{p.name}</p>
                    <p className="truncate text-xs font-semibold text-[#008069] dark:text-[#25d366]">
                      {rowPrice(p)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
