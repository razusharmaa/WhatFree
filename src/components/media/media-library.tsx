"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import {
  ArrowLeft,
  Trash2,
  CheckSquare,
  Square,
  Loader2,
  ImageOff,
  Search,
  Cloud,
  X,
  Eye,
  CalendarDays,
  LayoutGrid,
  Grid2x2,
  List as ListIcon,
  ChevronDown,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { MediaLightbox, type LightboxImg } from "@/components/media/media-lightbox";

type Img = {
  publicId: string;
  url: string;
  bytes: number;
  createdAt: string;
  width: number;
  height: number;
  phone: string;
  name: string;
  direction: string; // "in" (received) | "out" (sent)
};
type Usage = {
  plan: string;
  creditsUsed: number | null;
  creditsLimit: number | null;
  creditsPercent: number | null;
  storageBytes: number | null;
  storageLimit: number | null;
  objects: number | null;
} | null;
type View = "grid" | "compact" | "list";

function humanSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const endOfDay = (d: Date) => startOfDay(d) + 86400000 - 1;

export function MediaLibrary() {
  const [images, setImages] = React.useState<Img[]>([]);
  const [cursor, setCursor] = React.useState<string | null>(null); // next page token; null = no more
  const cursorRef = React.useRef<string | null>(null);
  const [total, setTotal] = React.useState<number | null>(null); // server-side total for this group/type
  const [usage, setUsage] = React.useState<Usage>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const loadingMoreRef = React.useRef(false);
  const [group, setGroup] = React.useState<"chat" | "templates">("chat");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [lightbox, setLightbox] = React.useState<LightboxImg>(null);

  // Server-side filters — changing these refetches from the first page.
  const [typeFilter, setTypeFilter] = React.useState<"all" | "in" | "out">("all");
  const [sortBy, setSortBy] = React.useState<"new" | "old" | "big">("new");
  // Client-side filters — refine the already-loaded pages, no refetch.
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);
  const [contact, setContact] = React.useState("all");
  const [range, setRange] = React.useState<DateRange | undefined>(undefined);
  const [view, setView] = React.useState<View>("grid");

  React.useEffect(() => {
    try {
      const v = localStorage.getItem("media-view");
      if (v === "grid" || v === "compact" || v === "list") setView(v);
    } catch {
      /* ignore */
    }
  }, []);
  const changeView = (v: View) => {
    setView(v);
    try {
      localStorage.setItem("media-view", v);
    } catch {
      /* ignore */
    }
  };

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const sentinelRef = React.useRef<HTMLDivElement>(null);

  // Fetch one page. reset=true starts over (new group/type/sort); else appends the next page.
  const fetchPage = React.useCallback(
    async (reset: boolean) => {
      if (reset) {
        setLoading(true);
      } else {
        if (loadingMoreRef.current || !cursorRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }
      const params = new URLSearchParams({ group, type: typeFilter, sort: sortBy });
      if (!reset && cursorRef.current) params.set("cursor", cursorRef.current);
      try {
        const res = await fetch(`/api/media-library?${params.toString()}`);
        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }
        const data = await res.json();
        const next: string | null = data.nextCursor || null;
        setImages((prev) => (reset ? data.images || [] : [...prev, ...(data.images || [])]));
        setCursor(next);
        cursorRef.current = next;
        if (typeof data.total === "number") setTotal(data.total);
        if (data.usage !== undefined) setUsage(data.usage ?? null);
      } catch {
        toast.error("Could not load media");
      } finally {
        setLoading(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    },
    [group, typeFilter, sortBy],
  );

  // Refetch from the first page whenever a server-side filter changes.
  React.useEffect(() => {
    cursorRef.current = null;
    setCursor(null);
    setSelected(new Set());
    fetchPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, typeFilter, sortBy]);

  // Switching folders resets the client-side filters (contacts differ per folder).
  React.useEffect(() => {
    setSearch("");
    setContact("all");
    setRange(undefined);
  }, [group]);

  // Infinite scroll: load the next page as the sentinel nears the viewport.
  React.useEffect(() => {
    if (!cursor) return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) fetchPage(false);
      },
      { root: scrollRef.current, rootMargin: "800px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, fetchPage]);

  // phone -> raw contact name (may be ""), from the pages loaded so far.
  const contacts = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const i of images) {
      if (!i.phone) continue;
      const existing = m.get(i.phone);
      if (existing === undefined || (!existing && i.name)) m.set(i.phone, i.name || "");
    }
    return [...m.entries()].sort((a, b) => (a[1] || a[0]).localeCompare(b[1] || b[0]));
  }, [images]);

  // Client-side refinement over the loaded pages (contact / text / date). Order is
  // already correct from the server sort, so no re-sorting here.
  const filtered = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const from = range?.from ? startOfDay(range.from) : null;
    const to = range?.to ? endOfDay(range.to) : range?.from ? endOfDay(range.from) : null;
    return images.filter((i) => {
      const t = new Date(i.createdAt).getTime();
      return (
        (!q || i.name.toLowerCase().includes(q) || i.phone.includes(q)) &&
        (contact === "all" || i.phone === contact) &&
        (from === null || t >= from) &&
        (to === null || t <= to)
      );
    });
  }, [images, debouncedSearch, contact, range]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const allSelected = filtered.length > 0 && filtered.every((i) => selected.has(i.publicId));
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(filtered.map((i) => i.publicId)));

  const doDelete = async () => {
    setDeleting(true);
    const res = await fetch("/api/media-library/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicIds: [...selected] }),
    });
    setDeleting(false);
    setConfirmOpen(false);
    if (res.ok) {
      const d = await res.json();
      toast.success(`Deleted ${d.deleted} image${d.deleted === 1 ? "" : "s"}`);
      setImages((prev) => prev.filter((i) => !selected.has(i.publicId)));
      setTotal((t) => (t != null ? Math.max(0, t - (d.deleted || 0)) : t));
      setSelected(new Set());
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Delete failed");
    }
  };

  const loadedBytes = images.reduce((a, i) => a + i.bytes, 0);
  const pct =
    usage?.creditsPercent != null ? Math.min(100, Math.round(usage.creditsPercent)) : null;
  const filtersActive = !!(search || contact !== "all" || range?.from);
  const openLightbox = (i: Img) =>
    setLightbox({
      url: i.url,
      name: i.name,
      direction: i.direction,
      createdAt: i.createdAt,
      bytes: i.bytes,
    });

  const dateLabel = range?.from
    ? range.to
      ? `${format(range.from, "MMM d")} – ${format(range.to, "MMM d")}`
      : format(range.from, "MMM d")
    : "Any date";
  const setPreset = (days: number | null) => {
    if (days === null) return setRange(undefined);
    const to = new Date();
    const from = days === 0 ? new Date() : new Date(Date.now() - days * 86400000);
    setRange({ from, to });
  };

  const gridCols =
    view === "compact"
      ? "grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-10"
      : "grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6";

  return (
    <div className="flex h-dvh flex-col bg-[#f0f2f5] dark:bg-[#0b141a]">
      <header className="flex items-center gap-2 bg-[#008069] px-3 py-3 text-white dark:bg-[#202c33] md:px-4">
        <Link href="/" className="rounded-full p-2 hover:bg-white/15" aria-label="Back to inbox">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold leading-tight">Media Library</h1>
          <p className="text-[11px] text-white/75">
            {filtersActive
              ? `${filtered.length} of ${total ?? "…"}`
              : total != null
                ? total.toLocaleString()
                : "…"}{" "}
            images{loadedBytes > 0 ? ` · ${humanSize(loadedBytes)} loaded` : ""}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={toggleAll}
          className="gap-1.5 text-white hover:bg-white/15"
        >
          {allSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
          <span className="hidden sm:inline">{allSelected ? "Unselect" : "Select all"}</span>
        </Button>
      </header>

      {/* Cloudinary storage usage */}
      {usage && (
        <div className="shrink-0 border-b bg-white px-3 py-3 dark:border-[#222d34] dark:bg-[#111b21] md:px-5">
          <div className="mx-auto flex max-w-4xl flex-col gap-2 sm:flex-row sm:items-center sm:gap-6">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Cloud className="h-4 w-4 text-[#00a884]" /> Cloudinary
              {usage.plan ? ` · ${usage.plan}` : ""}
            </div>
            {pct != null && (
              <div className="flex flex-1 items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all ${pct > 85 ? "bg-red-500" : pct > 60 ? "bg-amber-500" : "bg-[#00a884]"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="shrink-0 text-xs font-medium text-muted-foreground">
                  {pct}% of plan used
                </span>
              </div>
            )}
            <div className="flex shrink-0 gap-4 text-xs text-muted-foreground">
              {usage.storageBytes != null && (
                <span>
                  <b className="text-foreground">{humanSize(usage.storageBytes)}</b> stored
                </span>
              )}
              {usage.objects != null && (
                <span>
                  <b className="text-foreground">{usage.objects.toLocaleString()}</b> files
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Folder tabs */}
      <div className="flex shrink-0 gap-1 border-b bg-white px-3 pt-2 dark:border-[#222d34] dark:bg-[#111b21]">
        {(
          [
            ["chat", "💬 Chat images"],
            ["templates", "📋 Template images"],
          ] as const
        ).map(([g, label]) => (
          <button
            key={g}
            onClick={() => setGroup(g)}
            className={`rounded-t-lg px-4 py-2 text-sm font-medium transition ${
              group === g
                ? "border-b-2 border-[#00a884] text-[#008069] dark:text-[#25d366]"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-white px-3 py-2.5 dark:border-[#222d34] dark:bg-[#111b21] md:px-5">
        <div className="relative w-full sm:w-auto sm:min-w-[200px] sm:flex-1">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search images…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 rounded-lg pl-8"
          />
        </div>

        {group === "chat" && (
          <>
            <ContactFilter value={contact} onChange={setContact} contacts={contacts} />
            <FilterSelect
              value={typeFilter}
              onChange={setTypeFilter}
              width="w-[150px]"
              options={[
                ["all", "Sent & received"],
                ["in", "Received"],
                ["out", "Sent"],
              ]}
            />
          </>
        )}

        {/* Date range */}
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant="outline"
                className="h-9 min-w-[130px] justify-start gap-2 rounded-lg font-normal"
              />
            }
          >
            <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />{" "}
            <span className="truncate">{dateLabel}</span>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <div className="flex flex-wrap gap-1 border-b p-2">
              {(
                [
                  ["Today", 0],
                  ["7 days", 7],
                  ["30 days", 30],
                  ["All", null],
                ] as const
              ).map(([label, d]) => (
                <button
                  key={label}
                  onClick={() => setPreset(d)}
                  className="rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  {label}
                </button>
              ))}
            </div>
            <Calendar
              mode="range"
              selected={range}
              onSelect={setRange}
              numberOfMonths={1}
              autoFocus
            />
          </PopoverContent>
        </Popover>

        <FilterSelect
          value={sortBy}
          onChange={setSortBy}
          width="w-[140px]"
          options={[
            ["new", "Newest first"],
            ["old", "Oldest first"],
            ["big", "Largest first"],
          ]}
        />

        {/* View toggle */}
        <div className="flex items-center gap-0.5 rounded-lg border p-0.5">
          {(
            [
              ["grid", LayoutGrid],
              ["compact", Grid2x2],
              ["list", ListIcon],
            ] as const
          ).map(([v, Icon]) => (
            <button
              key={v}
              onClick={() => changeView(v)}
              aria-label={v}
              title={v}
              className={cn(
                "rounded-md p-1.5 transition",
                view === v
                  ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]"
                  : "text-muted-foreground hover:bg-muted",
              )}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>

        {filtersActive && (
          <button
            onClick={() => {
              setSearch("");
              setContact("all");
              setRange(undefined);
            }}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 md:p-5">
        {loading && images.length === 0 ? (
          <div className={cn("grid", gridCols)}>
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton key={i} className="aspect-square rounded-xl" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          // While more pages are still streaming in, defer to the sentinel spinner below.
          cursor ? null : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground">
              <ImageOff className="h-12 w-12" />
              <p>{total === 0 ? "No images stored yet." : "No images match these filters."}</p>
              <p className="text-sm">
                {total === 0
                  ? "Images sent or received on WhatsApp appear here."
                  : "Try clearing the filters."}
              </p>
            </div>
          )
        ) : view === "list" ? (
          <div className="mx-auto max-w-4xl space-y-1.5">
            {filtered.map((img) => {
              const sel = selected.has(img.publicId);
              return (
                <div
                  key={img.publicId}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border bg-white p-2 dark:border-[#222d34] dark:bg-[#111b21]",
                    sel && "ring-2 ring-[#00a884]/40",
                  )}
                >
                  <button onClick={() => toggle(img.publicId)} className="shrink-0">
                    <span
                      className={cn(
                        "flex h-5 w-5 items-center justify-center rounded-md border",
                        sel
                          ? "border-[#00a884] bg-[#00a884] text-white"
                          : "border-muted-foreground/40",
                      )}
                    >
                      {sel && <CheckSquare className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt=""
                    onClick={() => openLightbox(img)}
                    className="h-12 w-12 shrink-0 cursor-pointer rounded-lg object-cover"
                    loading="lazy"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {img.name || (img.phone ? "+" + img.phone : "Image")}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {img.direction && <>{img.direction === "in" ? "Received" : "Sent"} · </>}
                      {shortDate(img.createdAt)} · {humanSize(img.bytes)}
                    </p>
                  </div>
                  <button
                    onClick={() => openLightbox(img)}
                    title="View"
                    className="shrink-0 rounded-full p-2 text-muted-foreground transition hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className={cn("grid", gridCols)}>
            {filtered.map((img) => {
              const sel = selected.has(img.publicId);
              return (
                <div
                  key={img.publicId}
                  className={cn(
                    "group relative aspect-square overflow-hidden rounded-xl border-2 transition",
                    sel
                      ? "border-[#00a884] ring-2 ring-[#00a884]/40"
                      : "border-transparent hover:border-black/10",
                  )}
                >
                  <button
                    onClick={() => toggle(img.publicId)}
                    className="absolute inset-0 h-full w-full"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.url}
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                    <span className="absolute inset-0 bg-black/0 transition group-hover:bg-black/10" />
                  </button>
                  <span
                    className={cn(
                      "pointer-events-none absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-md",
                      sel ? "bg-[#00a884] text-white" : "bg-white/80",
                    )}
                  >
                    {sel && <CheckSquare className="h-3.5 w-3.5" />}
                  </span>
                  <button
                    onClick={() => openLightbox(img)}
                    title="View"
                    className="absolute right-1.5 top-1.5 rounded-md bg-black/55 p-1 text-white opacity-0 transition hover:bg-black/75 group-hover:opacity-100"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  {view !== "compact" && (
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/70 to-transparent px-1.5 pb-1 pt-4 text-left text-white">
                      {img.name && (
                        <span className="block truncate text-[10px] font-medium">{img.name}</span>
                      )}
                      <span className="block text-[9px] text-white/80">
                        {shortDate(img.createdAt)} · {humanSize(img.bytes)}
                      </span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Infinite-scroll sentinel — mounted whenever the server has more pages.
            The observer watches it and fetches the next page as it nears view. */}
        {!loading && cursor && (
          <div
            ref={sentinelRef}
            className="flex items-center justify-center py-6 text-xs text-muted-foreground"
          >
            <span className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading more…
            </span>
          </div>
        )}
        {!loading && !cursor && total != null && total > 0 && images.length > 0 && (
          <p className="py-6 text-center text-xs text-muted-foreground">
            {filtersActive && filtered.length === 0
              ? "No matches — end of library"
              : `All ${total.toLocaleString()} images loaded`}
          </p>
        )}
      </div>

      {/* Delete action bar */}
      {selected.size > 0 && (
        <div className="flex items-center justify-between gap-3 border-t bg-white px-4 py-3 shadow-lg dark:border-[#222d34] dark:bg-[#111b21]">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button variant="destructive" onClick={() => setConfirmOpen(true)} className="gap-1.5">
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>
        </div>
      )}

      <MediaLightbox img={lightbox} onClose={() => setLightbox(null)} />

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete {selected.size} image{selected.size === 1 ? "" : "s"}?
            </DialogTitle>
            <DialogDescription>
              This permanently removes the selected images from Cloudinary and frees storage. This
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={deleting}>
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
              )}
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Fixed-width dropdown filter (correct label shown, no width jump). */
function FilterSelect<T extends string>({
  value,
  onChange,
  options,
  width,
}: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
  width?: string;
}) {
  const label = options.find(([v]) => v === value)?.[1] ?? String(value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex h-9 shrink-0 items-center justify-between gap-2 rounded-lg border bg-background px-3 text-sm outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-[#00a884]/30 dark:border-[#222d34] dark:bg-[#202c33]",
          width,
        )}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[180px]">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as T)}>
          {options.map(([v, l]) => (
            <DropdownMenuRadioItem key={v} value={v}>
              {l}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Searchable contact filter (combobox) — shows name + number, capped for perf. */
function ContactFilter({
  value,
  onChange,
  contacts,
}: {
  value: string;
  onChange: (v: string) => void;
  contacts: [string, string][]; // [phone, rawName]
}) {
  const LIMIT = 50; // never render more than this many rows at once
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");

  const sel = contacts.find(([p]) => p === value);
  const label = value === "all" ? "All contacts" : sel ? sel[1] || "+" + sel[0] : "Contact";

  const matches = React.useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return contacts;
    return contacts.filter(([p, n]) => n.toLowerCase().includes(query) || p.includes(query));
  }, [q, contacts]);
  const rows = matches.slice(0, LIMIT);
  const overflow = matches.length - rows.length;

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    setQ("");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQ("");
      }}
    >
      <PopoverTrigger
        render={
          <button className="inline-flex h-9 w-[160px] shrink-0 items-center justify-between gap-2 rounded-lg border bg-background px-3 text-sm outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-[#00a884]/30 dark:border-[#222d34] dark:bg-[#202c33]" />
        }
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[260px] p-0">
        <div className="border-b p-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name or number…"
              className="h-8 pl-7"
            />
          </div>
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          <ContactRow selected={value === "all"} onClick={() => pick("all")} name="All contacts" />
          {rows.map(([p, n]) => (
            <ContactRow
              key={p}
              selected={value === p}
              onClick={() => pick(p)}
              name={n || "+" + p}
              phone={n ? p : undefined}
            />
          ))}
          {matches.length === 0 && (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">No contacts found</p>
          )}
          {overflow > 0 && (
            <p className="px-3 py-2 text-center text-[11px] text-muted-foreground">
              +{overflow} more — type to narrow
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** One contact row: name on top, number underneath (when a name exists). */
function ContactRow({
  selected,
  onClick,
  name,
  phone,
}: {
  selected: boolean;
  onClick: () => void;
  name: string;
  phone?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left transition hover:bg-muted",
        selected && "text-[#008069] dark:text-[#25d366]",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm", selected && "font-medium")}>{name}</span>
        {phone && (
          <span className="block truncate text-[11px] text-muted-foreground">+{phone}</span>
        )}
      </span>
      {selected && <Check className="h-4 w-4 shrink-0" />}
    </button>
  );
}
