"use client";

// Full-page product editor — the Shopify/Daraz-shaped workspace that replaced
// the cramped "add product" dialog. Two columns on desktop (content left,
// meta right), one column on mobile with a sticky save bar.
//
// Everything a real store needs lives here: media with reordering, pricing with
// live profit/margin, inventory with backorders and low-stock alerts, options →
// variants, shipping weight, organisation (brand/category/tags) and the public
// link + SEO block.
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { validateProductDraft, toNumber } from "@/lib/product-schema";
import {
  ArrowLeft,
  Loader2,
  Upload,
  X,
  Trash2,
  Plus,
  Star,
  ChevronLeft,
  ChevronRight,
  Link2,
  Check,
  ExternalLink,
  ImageIcon,
  AlertTriangle,
  GripVertical,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { RichTextArea } from "@/components/commerce/rich-text-area";
import {
  variantKeys,
  MAX_OPTIONS,
  MAX_OPTION_VALUES,
  slugify,
  type OptionDef,
} from "@/lib/variants";
import {
  fmtPrice,
  marginOf,
  WEIGHT_UNITS,
  type ProductRow,
  type WeightUnit,
} from "@/components/commerce/product-types";

const MAX_IMAGES = 8;

type VariantEdit = { price: string; sku: string; stockQty: string; inStock: boolean };
const blankVariant: VariantEdit = { price: "", sku: "", stockQty: "", inStock: true };

/** Everything the form holds, in the string shapes inputs actually want. */
type Draft = {
  name: string;
  description: string;
  price: string;
  compareAt: string;
  cost: string;
  currency: string;
  sku: string;
  barcode: string;
  stockQty: string;
  lowStockThreshold: string;
  allowBackorder: boolean;
  weight: string;
  weightUnit: WeightUnit;
  category: string;
  brand: string;
  tags: string[];
  slug: string;
  seoTitle: string;
  seoDescription: string;
  active: boolean;
  images: string[];
  options: OptionDef[];
  variantEdits: Record<string, VariantEdit>;
};

const emptyDraft: Draft = {
  name: "",
  description: "",
  price: "",
  compareAt: "",
  cost: "",
  currency: "Rs.",
  sku: "",
  barcode: "",
  stockQty: "",
  lowStockThreshold: "5",
  allowBackorder: false,
  weight: "",
  weightUnit: "kg",
  category: "",
  brand: "",
  tags: [],
  slug: "",
  seoTitle: "",
  seoDescription: "",
  active: true,
  images: [],
  options: [],
  variantEdits: {},
};

function toDraft(p: ProductRow): Draft {
  return {
    name: p.name,
    description: p.description,
    price: String(p.price),
    compareAt: p.compareAtPrice ? String(p.compareAtPrice) : "",
    cost: p.costPerItem ? String(p.costPerItem) : "",
    currency: p.currency,
    sku: p.sku,
    barcode: p.barcode,
    stockQty: p.stockQty >= 0 ? String(p.stockQty) : "",
    lowStockThreshold: String(p.lowStockThreshold ?? 5),
    allowBackorder: p.allowBackorder,
    weight: p.weight ? String(p.weight) : "",
    weightUnit: p.weightUnit || "kg",
    category: p.category,
    brand: p.brand,
    tags: p.tags || [],
    slug: p.slug,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    active: p.active,
    images: [p.imageUrl, ...(p.images || [])].filter(Boolean),
    options: (p.options || []).map((o) => ({ ...o, values: [...o.values] })),
    variantEdits: Object.fromEntries(
      (p.variants || []).map((v) => [
        v.id,
        {
          price: String(v.price),
          sku: v.sku || "",
          stockQty: v.stockQty >= 0 ? String(v.stockQty) : "",
          inStock: v.inStock,
        },
      ]),
    ),
  };
}

export function ProductEditor({ productId }: { productId?: string }) {
  const router = useRouter();
  const isNew = !productId;

  const [draft, setDraft] = React.useState<Draft>(emptyDraft);
  const [loaded, setLoaded] = React.useState(isNew);
  const [categories, setCategories] = React.useState<string[]>([]);
  const [baseUrl, setBaseUrl] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [dropping, setDropping] = React.useState(false); // files hovering the media box
  const [dragIdx, setDragIdx] = React.useState<number | null>(null); // thumbnail being reordered
  const fileRef = React.useRef<HTMLInputElement>(null);
  // Lets the window-level paste listener call the latest uploader without
  // re-subscribing on every render.
  const uploadFilesRef = React.useRef<(files: FileList) => void>(() => {});

  const set = React.useCallback(<K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setDirty(true);
  }, []);

  // ---- load ---------------------------------------------------------------
  React.useEffect(() => {
    let alive = true;
    fetch("/api/products")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d) {
          setCategories(d.categories || []);
          setBaseUrl(d.baseUrl || "");
        }
      })
      .catch(() => {});
    if (productId) {
      fetch(`/api/products/${productId}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("not found"))))
        .then((d) => {
          if (!alive) return;
          setDraft(toDraft(d.product));
          setBaseUrl(d.baseUrl || "");
          setLoaded(true);
        })
        .catch(() => {
          toast.error("Product not found");
          router.push("/products");
        });
    }
    return () => {
      alive = false;
    };
  }, [productId, router]);

  // Warn before losing unsaved edits.
  React.useEffect(() => {
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  // Paste a screenshot or copied image anywhere on the page to add it. Only
  // fires when the clipboard actually holds an image, so pasting text into any
  // field behaves completely normally.
  React.useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.items || [])
        .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
        .map((it) => it.getAsFile())
        .filter((f): f is File => !!f);
      if (files.length === 0) return;
      e.preventDefault();
      const dt = new DataTransfer();
      for (const f of files) dt.items.add(f);
      uploadFilesRef.current(dt.files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  // The variant grid the current options imply — same ids the server will store.
  const keys = React.useMemo(
    () => variantKeys(draft.options.filter((o) => o.name.trim() && o.values.length > 0)),
    [draft.options],
  );

  const priceNum = parseFloat(draft.price) || 0;
  const marginInfo = marginOf(priceNum, parseFloat(draft.cost) || 0);
  const discount =
    parseFloat(draft.compareAt) > priceNum && priceNum > 0
      ? Math.round(((parseFloat(draft.compareAt) - priceNum) / parseFloat(draft.compareAt)) * 100)
      : 0;
  const effectiveSlug = draft.slug || slugify(draft.name) || "product";
  const publicUrl = `${baseUrl}/p/${effectiveSlug}`;

  // ---- media --------------------------------------------------------------
  const uploadFiles = async (files: FileList) => {
    setUploading(true);
    const urls: string[] = [];
    for (const f of Array.from(files).slice(0, MAX_IMAGES)) {
      const fd = new FormData();
      fd.append("file", f);
      const res = await fetch("/api/products/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url) urls.push(data.url);
      else toast.error(data.error || `Could not upload ${f.name}`);
    }
    setUploading(false);
    if (urls.length) {
      // The same photo dedupes server-side to one asset — drop repeats here too.
      setDraft((d) => ({
        ...d,
        images: [...new Set([...d.images, ...urls])].slice(0, MAX_IMAGES),
      }));
      setDirty(true);
    }
  };
  // Keep the paste listener pointing at the newest closure (refs must not be
  // written during render).
  React.useEffect(() => {
    uploadFilesRef.current = uploadFiles;
  });

  const moveImage = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.images.length) return;
    const next = [...draft.images];
    [next[i], next[j]] = [next[j], next[i]];
    set("images", next);
  };

  /** Promote any photo to the featured slot — position 0 is the main image. */
  const makeFeatured = (i: number) => {
    if (i === 0) return;
    const next = [...draft.images];
    const [pick] = next.splice(i, 1);
    set("images", [pick, ...next]);
    toast.success("Featured image updated");
  };

  /** Drag a thumbnail onto another to reorder. */
  const dropReorder = (from: number, to: number) => {
    if (from === to || from < 0) return;
    const next = [...draft.images];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    set("images", next);
  };

  // ---- save ---------------------------------------------------------------
  // Validated against the shared schema rather than a hand-rolled check, so
  // "abc" in a price box is caught here with a message naming the field —
  // instead of becoming NaN, serialising to null, and being read as 0 by the
  // server. That is how a typo used to create a product priced at zero.
  const fieldErrors = validateProductDraft(draft);
  const valid = Object.keys(fieldErrors).length === 0;

  const save = async () => {
    if (!valid) {
      // The schema's message names the field and says what's wrong with it,
      // which the old "A name and price are required" could not.
      toast.error(Object.values(fieldErrors)[0]);
      return;
    }
    setSaving(true);
    const cleanOptions = draft.options
      .map((o) => ({ name: o.name.trim(), values: o.values.filter(Boolean) }))
      .filter((o) => o.name && o.values.length > 0);

    const body = {
      name: draft.name,
      description: draft.description,
      price: parseFloat(draft.price),
      compareAtPrice: toNumber(draft.compareAt, 0),
      costPerItem: toNumber(draft.cost, 0),
      currency: draft.currency,
      sku: draft.sku,
      barcode: draft.barcode,
      stockQty: toNumber(draft.stockQty, -1),
      lowStockThreshold: toNumber(draft.lowStockThreshold, 0),
      allowBackorder: draft.allowBackorder,
      weight: toNumber(draft.weight, 0),
      weightUnit: draft.weightUnit,
      category: draft.category,
      brand: draft.brand,
      tags: draft.tags,
      slug: draft.slug || slugify(draft.name),
      seoTitle: draft.seoTitle,
      seoDescription: draft.seoDescription,
      active: draft.active,
      imageUrl: draft.images[0] || "",
      images: draft.images.slice(1),
      options: cleanOptions,
      variants: keys.map((k) => {
        const e = draft.variantEdits[k.id] || blankVariant;
        return {
          id: k.id,
          price: toNumber(e.price, toNumber(draft.price, 0)),
          sku: e.sku,
          stockQty: toNumber(e.stockQty, -1),
          inStock: e.inStock,
        };
      }),
    };

    const res = productId
      ? await fetch(`/api/products/${productId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      : await fetch("/api/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      toast.error(data.error || "Could not save");
      return;
    }
    setDirty(false);
    toast.success(productId ? "Product saved" : "Product created");
    router.push("/products");
    router.refresh();
  };

  const doDelete = async () => {
    if (!productId) return;
    const res = await fetch(`/api/products/${productId}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Product deleted");
      setDirty(false);
      router.push("/products");
    } else toast.error("Could not delete");
  };

  if (!loaded) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#f0f2f5] dark:bg-[#0b141a]">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#f0f2f5] pb-24 md:pb-10 dark:bg-[#0b141a]">
      {/* top bar */}
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-[#008069] px-3 py-3 text-white shadow-sm dark:bg-[#202c33] md:px-5">
        <Link
          href="/products"
          className="shrink-0 rounded-full p-2 transition hover:bg-white/15"
          aria-label="Back to products"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold leading-tight">
            {draft.name.trim() || (isNew ? "New product" : "Untitled product")}
          </h1>
          <p className="text-[11px] text-white/75">
            {isNew ? "Draft — not saved yet" : dirty ? "Unsaved changes" : "All changes saved"}
          </p>
        </div>
        <Button
          onClick={save}
          disabled={saving || !valid || uploading}
          size="sm"
          className="shrink-0 gap-1.5 bg-white text-[#008069] hover:bg-white/90 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save
        </Button>
      </header>

      <div className="mx-auto grid max-w-6xl gap-4 p-3 md:p-5 lg:grid-cols-3">
        {/* ---------------- left column ---------------- */}
        <div className="space-y-4 lg:col-span-2">
          <Section title="Product details">
            <Field label="Title" hint="What the customer sees on the card and the link page.">
              <Input
                value={draft.name}
                onChange={(e) => set("name", e.target.value)}
                maxLength={120}
                placeholder="Cotton T-shirt"
                className="h-11"
              />
            </Field>
            <Field
              label="Description"
              hint={`${draft.description.length}/2000 — bold, italics and lists render on the link page AND inside WhatsApp.`}
            >
              <RichTextArea
                value={draft.description}
                onChange={(v) => set("description", v)}
                rows={6}
                maxLength={2000}
                placeholder={
                  "100% combed cotton, *pre-shrunk*.\n\n- Ships in 2–3 days\n- Free returns for 7 days"
                }
              />
            </Field>
          </Section>

          <Section
            title="Media"
            desc={`${draft.images.length}/${MAX_IMAGES} photos — drag to reorder, drop files here, or just paste (Ctrl+V). The ★ photo is the featured one.`}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) uploadFiles(e.target.files);
                e.target.value = "";
              }}
            />

            {/* One drop target for both jobs: files from the OS upload, a dragged
                thumbnail reorders. */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (e.dataTransfer.types.includes("Files")) setDropping(true);
              }}
              onDragLeave={(e) => {
                if (e.currentTarget === e.target) setDropping(false);
              }}
              onDrop={(e) => {
                if (e.dataTransfer.files?.length) {
                  e.preventDefault();
                  setDropping(false);
                  uploadFiles(e.dataTransfer.files);
                }
              }}
              className={`rounded-xl transition ${dropping ? "ring-2 ring-[#00a884] ring-offset-2 ring-offset-white dark:ring-offset-[#111b21]" : ""}`}
            >
              {draft.images.length === 0 ? (
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-black/15 py-10 text-muted-foreground transition hover:border-[#00a884]/60 hover:text-foreground dark:border-white/15"
                >
                  {uploading ? (
                    <Loader2 className="h-7 w-7 animate-spin" />
                  ) : (
                    <ImageIcon className="h-7 w-7" />
                  )}
                  <span className="text-sm font-medium">
                    {uploading ? "Uploading…" : dropping ? "Drop to upload" : "Add photos"}
                  </span>
                  <span className="text-[11px]">
                    Click, drag files in, or paste — PNG/JPG up to 5MB
                  </span>
                </button>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {draft.images.map((url, i) => (
                    <div
                      key={url}
                      draggable
                      onDragStart={(e) => {
                        setDragIdx(i);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => setDragIdx(null)}
                      onDragOver={(e) => {
                        if (dragIdx !== null) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        if (dragIdx === null || e.dataTransfer.files?.length) return;
                        e.preventDefault();
                        e.stopPropagation();
                        dropReorder(dragIdx, i);
                        setDragIdx(null);
                      }}
                      className={`group relative aspect-square cursor-grab overflow-hidden rounded-xl border transition active:cursor-grabbing dark:border-[#222d34] ${
                        dragIdx === i ? "opacity-40" : ""
                      } ${i === 0 ? "ring-2 ring-[#00a884]" : ""}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt=""
                        className="pointer-events-none h-full w-full object-cover"
                      />

                      {i === 0 ? (
                        <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded-full bg-[#00a884] px-1.5 py-0.5 text-[9px] font-semibold text-white">
                          <Star className="h-2.5 w-2.5 fill-current" /> Featured
                        </span>
                      ) : (
                        <button
                          onClick={() => makeFeatured(i)}
                          title="Use as the featured image"
                          aria-label="Use as the featured image"
                          className="absolute left-1 top-1 rounded-full bg-black/55 p-1 text-white opacity-0 transition hover:bg-[#00a884] group-hover:opacity-100 focus-visible:opacity-100"
                        >
                          <Star className="h-3 w-3" />
                        </button>
                      )}

                      <button
                        onClick={() =>
                          set(
                            "images",
                            draft.images.filter((_, j) => j !== i),
                          )
                        }
                        aria-label="Remove photo"
                        className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition hover:bg-red-500 group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        <X className="h-3 w-3" />
                      </button>

                      {/* Keyboard/touch fallback for reordering — dragging isn't
                          available to every input method. */}
                      <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/50 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          onClick={() => moveImage(i, -1)}
                          disabled={i === 0}
                          aria-label="Move left"
                          className="p-1 text-white disabled:opacity-30"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <GripVertical className="h-3 w-3 text-white/70" />
                        <button
                          onClick={() => moveImage(i, 1)}
                          disabled={i === draft.images.length - 1}
                          aria-label="Move right"
                          className="p-1 text-white disabled:opacity-30"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </div>
                  ))}
                  {draft.images.length < MAX_IMAGES && (
                    <button
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-black/15 text-muted-foreground transition hover:border-[#00a884]/60 dark:border-white/15"
                    >
                      {uploading ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <Upload className="h-5 w-5" />
                      )}
                      <span className="text-[10px]">
                        {uploading ? "…" : dropping ? "Drop" : "Add"}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </Section>

          <Section title="Pricing">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Price">
                <MoneyInput
                  currency={draft.currency}
                  value={draft.price}
                  onChange={(v) => set("price", v)}
                  placeholder="999"
                />
              </Field>
              <Field label="Compare at" hint={discount > 0 ? `${discount}% off` : "Original price"}>
                <MoneyInput
                  currency={draft.currency}
                  value={draft.compareAt}
                  onChange={(v) => set("compareAt", v)}
                  placeholder="1299"
                />
              </Field>
              <Field label="Cost per item" hint="Never shown to customers">
                <MoneyInput
                  currency={draft.currency}
                  value={draft.cost}
                  onChange={(v) => set("cost", v)}
                  placeholder="600"
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Currency">
                <Input
                  value={draft.currency}
                  onChange={(e) => set("currency", e.target.value)}
                  maxLength={8}
                  placeholder="Rs."
                  className="h-10"
                />
              </Field>
              {marginInfo && (
                <div className="sm:col-span-2 flex items-end">
                  <div className="flex w-full items-center justify-between rounded-xl bg-[#00a884]/8 px-3.5 py-2.5 text-sm dark:bg-[#00a884]/12">
                    <span className="text-muted-foreground">Profit per sale</span>
                    <span className="font-semibold text-[#008069] dark:text-[#25d366]">
                      {fmtPrice(marginInfo.profit, draft.currency)} · {marginInfo.percent}% margin
                    </span>
                  </div>
                </div>
              )}
            </div>
          </Section>

          <Section title="Inventory">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="SKU" hint="Your internal code">
                <Input
                  value={draft.sku}
                  onChange={(e) => set("sku", e.target.value)}
                  maxLength={60}
                  placeholder="TEE-001"
                  className="h-10"
                />
              </Field>
              <Field label="Barcode" hint="ISBN, UPC, GTIN…">
                <Input
                  value={draft.barcode}
                  onChange={(e) => set("barcode", e.target.value)}
                  maxLength={60}
                  placeholder="8901234567890"
                  className="h-10"
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Quantity in stock" hint="Leave empty for unlimited">
                <Input
                  value={draft.stockQty}
                  onChange={(e) => set("stockQty", e.target.value.replace(/[^\d]/g, ""))}
                  inputMode="numeric"
                  placeholder="∞"
                  className="h-10"
                />
              </Field>
              <Field label="Low-stock alert at" hint="Shows “only a few left”">
                <Input
                  value={draft.lowStockThreshold}
                  onChange={(e) => set("lowStockThreshold", e.target.value.replace(/[^\d]/g, ""))}
                  inputMode="numeric"
                  placeholder="5"
                  className="h-10"
                />
              </Field>
            </div>
            <ToggleRow
              label="Continue selling when out of stock"
              hint="For pre-orders and made-to-order items."
              checked={draft.allowBackorder}
              onChange={(v) => set("allowBackorder", v)}
            />
            {draft.options.length > 0 && (
              <p className="flex items-start gap-1.5 rounded-lg bg-amber-500/10 p-2.5 text-[12px] text-amber-700 dark:text-amber-500">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                This product has options — stock is tracked per variant below, not here.
              </p>
            )}
          </Section>

          <Section
            title="Options & variants"
            desc="Add Size, Colour or Material to sell several versions of this product."
          >
            <OptionsEditor options={draft.options} onChange={(next) => set("options", next)} />
            {keys.length > 0 && (
              <div className="mt-1">
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground">
                    {keys.length} variants
                  </p>
                  <p className="text-[11px] text-muted-foreground">blank = inherits the product</p>
                </div>
                <div className="overflow-hidden rounded-xl border dark:border-[#222d34]">
                  <div className="hidden bg-black/3 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground sm:grid sm:grid-cols-[1fr_6rem_5rem_4rem] sm:gap-2 dark:bg-white/5">
                    <span>Variant</span>
                    <span>Price</span>
                    <span>Stock</span>
                    <span className="text-right">Active</span>
                  </div>
                  <div className="max-h-80 divide-y overflow-y-auto dark:divide-[#222d34]">
                    {keys.map((k) => {
                      const e = draft.variantEdits[k.id] || blankVariant;
                      const upd = (patch: Partial<VariantEdit>) =>
                        set("variantEdits", {
                          ...draft.variantEdits,
                          [k.id]: { ...blankVariant, ...e, ...patch },
                        });
                      return (
                        <div
                          key={k.id}
                          className="grid grid-cols-[1fr_auto] items-center gap-2 px-2.5 py-2 sm:grid-cols-[1fr_6rem_5rem_4rem]"
                        >
                          <span className="min-w-0 truncate text-[13px] font-medium">
                            {k.label}
                          </span>
                          <Input
                            value={e.price}
                            onChange={(ev) =>
                              upd({ price: ev.target.value.replace(/[^\d.]/g, "") })
                            }
                            inputMode="decimal"
                            placeholder={draft.price || "price"}
                            className="col-start-1 h-8 text-xs sm:col-start-2"
                          />
                          <Input
                            value={e.stockQty}
                            onChange={(ev) =>
                              upd({ stockQty: ev.target.value.replace(/[^\d]/g, "") })
                            }
                            inputMode="numeric"
                            placeholder="∞"
                            title="Stock left"
                            className="h-8 text-xs"
                          />
                          <span className="flex justify-end">
                            <Switch
                              checked={e.inStock}
                              onCheckedChange={(v) => upd({ inStock: !!v })}
                              size="sm"
                              className="data-checked:bg-[#00a884]"
                            />
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </Section>

          <Section title="Shipping">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Weight" hint="Used for delivery quotes">
                <div className="flex gap-2">
                  <Input
                    value={draft.weight}
                    onChange={(e) => set("weight", e.target.value.replace(/[^\d.]/g, ""))}
                    inputMode="decimal"
                    placeholder="0.5"
                    className="h-10 min-w-0 flex-1"
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger className="h-10 shrink-0 rounded-lg border px-3 text-sm font-medium transition hover:bg-muted dark:border-[#222d34] dark:bg-[#202c33]">
                      {draft.weightUnit}
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuRadioGroup
                        value={draft.weightUnit}
                        onValueChange={(v) => set("weightUnit", (v as WeightUnit) || "kg")}
                      >
                        {WEIGHT_UNITS.map((u) => (
                          <DropdownMenuRadioItem key={u} value={u}>
                            {u}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </Field>
            </div>
          </Section>
        </div>

        {/* ---------------- right column ---------------- */}
        <div className="space-y-4">
          <Section title="Status">
            <ToggleRow
              label={draft.active ? "Active" : "Draft"}
              hint={
                draft.active
                  ? "Visible in chats and on its public link."
                  : "Hidden everywhere — the public link 404s."
              }
              checked={draft.active}
              onChange={(v) => set("active", v)}
            />
          </Section>

          <Section title="Organisation">
            <Field label="Category">
              <Input
                value={draft.category}
                onChange={(e) => set("category", e.target.value)}
                maxLength={40}
                placeholder="T-shirts"
                list="wa-categories"
                className="h-10"
              />
              <datalist id="wa-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Brand / vendor">
              <Input
                value={draft.brand}
                onChange={(e) => set("brand", e.target.value)}
                maxLength={60}
                placeholder="Acme"
                className="h-10"
              />
            </Field>
            <Field label="Tags" hint="Type and press Enter — helps you search the catalog.">
              <TagInput tags={draft.tags} onChange={(t) => set("tags", t)} />
            </Field>
          </Section>

          <Section title="Link & search" desc="How this product looks when the link is shared.">
            <Field label="URL handle">
              <Input
                value={draft.slug}
                onChange={(e) => set("slug", slugify(e.target.value))}
                placeholder={slugify(draft.name) || "cotton-t-shirt"}
                className="h-10"
              />
            </Field>
            {baseUrl && (
              <div className="flex items-center gap-1.5 rounded-lg bg-black/3 px-2.5 py-2 dark:bg-white/5">
                <span className="min-w-0 flex-1 truncate text-[11.5px] text-muted-foreground">
                  {publicUrl}
                </span>
                <button
                  onClick={async () => {
                    await navigator.clipboard.writeText(publicUrl).catch(() => {});
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                  aria-label="Copy link"
                  className="shrink-0 rounded p-1 text-muted-foreground transition hover:text-foreground"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[#00a884]" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                </button>
                {!isNew && (
                  <a
                    href={publicUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open link"
                    className="shrink-0 rounded p-1 text-muted-foreground transition hover:text-foreground"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            )}
            <Field
              label="Search title"
              hint={`${draft.seoTitle.length}/70 — blank uses the product name.`}
            >
              <Input
                value={draft.seoTitle}
                onChange={(e) => set("seoTitle", e.target.value)}
                maxLength={70}
                placeholder={draft.name || "Cotton T-shirt"}
                className="h-10"
              />
            </Field>
            <Field
              label="Search description"
              hint={`${draft.seoDescription.length}/160 — the preview text in WhatsApp and Google.`}
            >
              <Textarea
                value={draft.seoDescription}
                onChange={(e) => set("seoDescription", e.target.value)}
                rows={3}
                maxLength={160}
                placeholder={
                  draft.description.slice(0, 120) || "Soft cotton tee, ships in 2–3 days."
                }
                className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
              />
            </Field>
          </Section>

          {!isNew && (
            <Section title="Danger zone">
              <Button
                variant="outline"
                onClick={() => setConfirmDelete(true)}
                className="w-full gap-1.5 border-red-500/30 text-red-500 hover:bg-red-500/10 hover:text-red-500"
              >
                <Trash2 className="h-4 w-4" /> Delete product
              </Button>
            </Section>
          )}
        </div>
      </div>

      {/* sticky mobile save bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-black/6 bg-white/95 p-3 backdrop-blur md:hidden dark:border-[#222d34] dark:bg-[#111b21]/95">
        <div className="flex items-center gap-2">
          <Link href="/products" className="flex-1">
            <Button variant="outline" className="w-full">
              Cancel
            </Button>
          </Link>
          <Button
            onClick={save}
            disabled={saving || !valid || uploading}
            className="flex-1 gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{" "}
            {isNew ? "Create" : "Save"}
          </Button>
        </div>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete “{draft.name}”?</DialogTitle>
            <DialogDescription>
              Its public link stops working immediately. Existing orders keep their item details.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={doDelete} className="gap-1.5">
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

function Section({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-black/6 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] md:p-5 dark:border-[#222d34] dark:bg-[#111b21] dark:shadow-none">
      <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
      {desc && <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{desc}</p>}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-[12.5px] font-medium text-foreground/80">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Money field with the currency sitting inside the input, like every real store. */
function MoneyInput({
  currency,
  value,
  onChange,
  placeholder,
}: {
  currency: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-muted-foreground">
        {currency}
      </span>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
        inputMode="decimal"
        placeholder={placeholder}
        className="h-10 pl-[calc(0.75rem+var(--cur-w))] text-right font-medium tabular-nums"
        style={{ ["--cur-w" as string]: `${Math.max(currency.length, 2) * 0.55}rem` }}
      />
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 transition hover:bg-black/2 dark:border-[#222d34] dark:hover:bg-white/3">
      <span className="min-w-0">
        <span className="block text-[13.5px] font-medium">{label}</span>
        {hint && (
          <span className="block text-[11.5px] leading-relaxed text-muted-foreground">{hint}</span>
        )}
      </span>
      <Switch
        checked={checked}
        onCheckedChange={(v) => onChange(!!v)}
        className="shrink-0 data-checked:bg-[#00a884]"
      />
    </label>
  );
}

function TagInput({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [draft, setDraft] = React.useState("");
  const commit = () => {
    const incoming = draft
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (!incoming.length) return;
    const merged = [...tags];
    for (const t of incoming) {
      if (merged.length >= 20) break;
      if (!merged.some((x) => x.toLowerCase() === t.toLowerCase())) merged.push(t);
    }
    onChange(merged);
    setDraft("");
  };
  return (
    <div>
      {tags.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <span
              key={t}
              className="inline-flex items-center gap-1 rounded-full bg-black/5 py-1 pl-2.5 pr-1 text-[12px] font-medium dark:bg-white/10"
            >
              {t}
              <button
                onClick={() => onChange(tags.filter((x) => x !== t))}
                aria-label={`Remove ${t}`}
                className="rounded-full p-0.5 transition hover:bg-black/10 dark:hover:bg-white/15"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
        placeholder="summer, cotton"
        className="h-10"
      />
    </div>
  );
}

/** Size / Colour / Material — each with its own value chips. */
function OptionsEditor({
  options,
  onChange,
}: {
  options: OptionDef[];
  onChange: (o: OptionDef[]) => void;
}) {
  const [drafts, setDrafts] = React.useState<Record<number, string>>({});

  const setOption = (i: number, patch: Partial<OptionDef>) =>
    onChange(options.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  const addValue = (i: number) => {
    const raw = (drafts[i] || "").trim();
    if (!raw) return;
    const incoming = raw
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    const merged = [...options[i].values];
    for (const v of incoming) {
      if (merged.length >= MAX_OPTION_VALUES) break;
      if (!merged.some((x) => x.toLowerCase() === v.toLowerCase())) merged.push(v);
    }
    setOption(i, { values: merged });
    setDrafts((d) => ({ ...d, [i]: "" }));
  };

  return (
    <div>
      {options.length === 0 ? (
        <button
          onClick={() => onChange([{ name: "", values: [] }])}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed py-3 text-[13px] font-medium text-[#008069] transition hover:bg-[#00a884]/8 dark:border-white/15 dark:text-[#25d366]"
        >
          <Plus className="h-4 w-4" /> Add options like Size or Colour
        </button>
      ) : (
        <div className="space-y-2">
          {options.map((o, i) => (
            <div key={i} className="rounded-xl border p-3 dark:border-[#222d34]">
              <div className="flex items-center gap-2">
                <Input
                  value={o.name}
                  onChange={(e) => setOption(i, { name: e.target.value })}
                  maxLength={30}
                  placeholder="Option name (Size)"
                  className="h-9 min-w-0 flex-1 text-sm"
                />
                <button
                  onClick={() => onChange(options.filter((_, j) => j !== i))}
                  aria-label="Remove option"
                  className="shrink-0 rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {o.values.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {o.values.map((v) => (
                    <span
                      key={v}
                      className="inline-flex items-center gap-1 rounded-full bg-[#00a884]/12 py-1 pl-2.5 pr-1 text-[12px] font-medium text-[#008069] dark:text-[#25d366]"
                    >
                      {v}
                      <button
                        onClick={() => setOption(i, { values: o.values.filter((x) => x !== v) })}
                        aria-label={`Remove ${v}`}
                        className="rounded-full p-0.5 transition hover:bg-black/10 dark:hover:bg-white/15"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-2 flex gap-1.5">
                <Input
                  value={drafts[i] || ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [i]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addValue(i);
                    }
                  }}
                  onBlur={() => addValue(i)}
                  placeholder="S, M, L — type or paste, then Enter"
                  className="h-9 min-w-0 flex-1 text-sm"
                />
                <Button
                  variant="outline"
                  onClick={() => addValue(i)}
                  className="h-9 shrink-0 px-3 text-xs"
                >
                  Add
                </Button>
              </div>
            </div>
          ))}
          {options.length < MAX_OPTIONS && (
            <button
              onClick={() => onChange([...options, { name: "", values: [] }])}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] font-medium text-[#008069] transition hover:bg-[#00a884]/10 dark:text-[#25d366]"
            >
              <Plus className="h-3.5 w-3.5" /> Add another option
            </button>
          )}
        </div>
      )}
    </div>
  );
}
