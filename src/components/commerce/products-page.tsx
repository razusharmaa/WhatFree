"use client";

// /products — the catalog (#42). A browse-and-manage grid: search, category and
// status filters, inline stock toggle, copy-link, and quick access to the
// full-page editor (/products/new, /products/<id>). Editors/admins manage;
// agents browse (the API enforces it — manage controls are hidden for them).
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  Plus,
  Search,
  Package,
  Pencil,
  Trash2,
  Loader2,
  ImageIcon,
  Link2,
  Check,
  Layers,
  ExternalLink,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { fmtPrice, rowPrice, type ProductRow } from "@/components/commerce/product-types";

type StatusFilter = "all" | "active" | "draft" | "out";

export function ProductsPage() {
  const [products, setProducts] = React.useState<ProductRow[] | null>(null);
  const [categories, setCategories] = React.useState<string[]>([]);
  const [baseUrl, setBaseUrl] = React.useState("");
  const [isEditor, setIsEditor] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [status, setStatus] = React.useState<StatusFilter>("all");
  const [deleteTarget, setDeleteTarget] = React.useState<ProductRow | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState("");

  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/api/products");
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const d = await res.json();
      setProducts(d.products || []);
      setCategories(d.categories || []);
      setBaseUrl(d.baseUrl || "");
    } catch {
      toast.error("Could not load products");
    }
  }, []);

  React.useEffect(() => {
    load();
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setIsEditor(d?.role === "editor" || d?.role === "admin"))
      .catch(() => {});
  }, [load]);

  const q = search.trim().toLowerCase();
  const filtered = (products || []).filter((p) => {
    if (category && p.category !== category) return false;
    if (status === "active" && !p.active) return false;
    if (status === "draft" && p.active) return false;
    if (status === "out" && p.inStock) return false;
    if (!q) return true;
    return [p.name, p.sku, p.category, p.brand, ...(p.tags || [])]
      .filter(Boolean)
      .some((f) => f.toLowerCase().includes(q));
  });

  const publicUrl = (p: ProductRow) => `${baseUrl}/p/${p.slug || p.id}`;

  const copyLink = async (p: ProductRow) => {
    await navigator.clipboard.writeText(publicUrl(p)).catch(() => {});
    setCopiedId(p.id);
    toast.success("Product link copied — paste it anywhere");
    setTimeout(() => setCopiedId(""), 1800);
  };

  const quickToggle = async (p: ProductRow, patch: { inStock?: boolean; active?: boolean }) => {
    setProducts((list) => (list || []).map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
    const res = await fetch(`/api/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      setProducts((list) => (list || []).map((x) => (x.id === p.id ? p : x))); // revert
      toast.error((await res.json().catch(() => ({}))).error || "Could not update");
    }
  };

  const doDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await fetch(`/api/products/${deleteTarget.id}`, { method: "DELETE" });
    setDeleting(false);
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Product deleted");
      load();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not delete");
  };

  const counts = {
    all: (products || []).length,
    active: (products || []).filter((p) => p.active).length,
    draft: (products || []).filter((p) => !p.active).length,
    out: (products || []).filter((p) => !p.inStock).length,
  };

  return (
    <div className="flex h-dvh flex-col bg-[#f0f2f5] dark:bg-[#0b141a]">
      <header className="flex items-center gap-2 bg-[#008069] px-3 py-3 text-white dark:bg-[#202c33] md:px-4">
        <Link
          href="/"
          className="shrink-0 rounded-full p-2 hover:bg-white/15"
          aria-label="Back to inbox"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
          <Package className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold leading-tight">Products</h1>
          <p className="truncate text-[11px] text-white/75">
            {products === null
              ? "…"
              : `${counts.all} product${counts.all === 1 ? "" : "s"} · each has its own share link`}
          </p>
        </div>
        {baseUrl && (
          <a
            href={`${baseUrl}/shop`}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition hover:bg-white/15 sm:inline-flex"
          >
            <ExternalLink className="h-4 w-4" /> Storefront
          </a>
        )}
        {isEditor && (
          <Link href="/products/new" className="shrink-0">
            <Button variant="ghost" size="sm" className="gap-1.5 text-white hover:bg-white/15">
              <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Add product</span>
            </Button>
          </Link>
        )}
      </header>

      <div className="shrink-0 space-y-2.5 border-b bg-white px-3 py-2.5 dark:border-[#222d34] dark:bg-[#111b21] md:px-5">
        <div className="relative mx-auto max-w-5xl">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name, SKU, brand, tag or category…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 rounded-lg pl-8"
          />
        </div>
        <div className="mx-auto flex max-w-5xl gap-1.5 overflow-x-auto pb-0.5">
          <Chip
            label={`All ${counts.all || ""}`}
            active={status === "all" && !category}
            onClick={() => {
              setStatus("all");
              setCategory("");
            }}
          />
          <Chip
            label={`Active ${counts.active || ""}`}
            active={status === "active"}
            onClick={() => setStatus("active")}
          />
          <Chip
            label={`Draft ${counts.draft || ""}`}
            active={status === "draft"}
            onClick={() => setStatus("draft")}
          />
          <Chip
            label={`Sold out ${counts.out || ""}`}
            active={status === "out"}
            onClick={() => setStatus("out")}
          />
          {categories.length > 0 && (
            <span className="mx-0.5 w-px shrink-0 bg-black/10 dark:bg-white/10" />
          )}
          {categories.map((c) => (
            <Chip
              key={c}
              label={c}
              active={category === c}
              onClick={() => setCategory(category === c ? "" : c)}
            />
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-5">
        <div className="mx-auto max-w-5xl">
          {products === null ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="aspect-4/5 rounded-xl" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex h-full min-h-64 flex-col items-center justify-center gap-2 text-muted-foreground">
              <Package className="h-12 w-12" />
              <p>{q || category || status !== "all" ? "No products match." : "No products yet."}</p>
              {isEditor && !q && !category && status === "all" && (
                <Link href="/products/new">
                  <Button variant="outline" className="mt-1 gap-1.5">
                    <Plus className="h-4 w-4" /> Add your first product
                  </Button>
                </Link>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filtered.map((p, i) => {
                const low =
                  p.stockQty >= 0 && p.stockQty > 0 && p.stockQty <= (p.lowStockThreshold ?? 5);
                return (
                  <div
                    key={p.id}
                    className={`row-in overflow-hidden rounded-xl border bg-white transition dark:border-[#222d34] dark:bg-[#111b21] ${p.active ? "" : "opacity-60"}`}
                    style={{ animationDelay: `${Math.min(i, 12) * 24}ms` }}
                  >
                    <Link href={isEditor ? `/products/${p.id}` : publicUrl(p)} className="block">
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
                            <ImageIcon className="h-10 w-10" />
                          </div>
                        )}
                        {!p.inStock && !p.allowBackorder && (
                          <span className="absolute left-2 top-2 rounded-full bg-red-500/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                            Sold out
                          </span>
                        )}
                        {p.inStock && low && (
                          <span className="absolute left-2 top-2 rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                            {p.stockQty} left
                          </span>
                        )}
                        {!p.active && (
                          <span className="absolute right-2 top-2 rounded-full bg-zinc-700/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                            Draft
                          </span>
                        )}
                        {p.variants?.length > 0 && (
                          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white">
                            <Layers className="h-3 w-3" /> {p.variants.length} options
                          </span>
                        )}
                      </div>
                    </Link>

                    <div className="p-2.5">
                      <p className="truncate text-sm font-medium">{p.name}</p>
                      <div className="flex flex-wrap items-baseline gap-1.5">
                        <p className="text-sm font-semibold text-[#008069] dark:text-[#25d366]">
                          {rowPrice(p)}
                        </p>
                        {p.compareAtPrice > p.price && (
                          <p className="text-[11px] text-muted-foreground line-through">
                            {fmtPrice(p.compareAtPrice, p.currency)}
                          </p>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {[
                          p.brand,
                          p.sku && `SKU ${p.sku}`,
                          p.stockQty >= 0 && `${p.stockQty} in stock`,
                        ]
                          .filter(Boolean)
                          .join(" · ") || " "}
                      </p>

                      <div className="mt-2 flex items-center justify-between gap-1 border-t pt-2 dark:border-[#222d34]">
                        <button
                          onClick={() => copyLink(p)}
                          title="Copy the public product link"
                          className="inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[10px] font-medium text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                        >
                          {copiedId === p.id ? (
                            <Check className="h-3.5 w-3.5 text-[#00a884]" />
                          ) : (
                            <Link2 className="h-3.5 w-3.5" />
                          )}
                          {copiedId === p.id ? "Copied" : "Link"}
                        </button>
                        {isEditor && (
                          <span className="flex items-center gap-0.5">
                            <Switch
                              checked={p.inStock}
                              onCheckedChange={(v) => quickToggle(p, { inStock: !!v })}
                              size="sm"
                              title="In stock"
                              className="mr-1 data-checked:bg-[#00a884]"
                            />
                            <Link
                              href={`/products/${p.id}`}
                              aria-label="Edit"
                              className="rounded-full p-1.5 text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Link>
                            <button
                              onClick={() => setDeleteTarget(p)}
                              aria-label="Delete"
                              className="rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(o) => {
          if (!o) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
            <DialogDescription>
              Its public link stops working immediately. Existing orders keep their item details —
              only the catalog entry is removed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={doDelete}
              disabled={deleting}
              className="gap-1.5"
            >
              {deleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}{" "}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Chip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-full px-3 py-1 text-[12.5px] font-medium transition ${
        active
          ? "bg-[#00a884] text-white"
          : "bg-black/5 text-muted-foreground hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15"
      }`}
    >
      {label.trim()}
    </button>
  );
}
