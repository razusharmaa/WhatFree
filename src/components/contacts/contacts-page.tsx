"use client";

// /contacts — the CRM home (#12): every contact (chatted or imported) in one
// searchable, filterable, sortable table with bulk labeling (#11), CSV
// import/export (#13) and the profile drawer (#9/#10) on row click.
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  Search,
  Users,
  Upload,
  Download,
  ChevronDown,
  Check,
  Tag,
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
  BellOff,
  Ban,
  Loader2,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { initials, timeShort } from "@/lib/format";
import { ContactDrawer } from "@/components/contacts/contact-drawer";
import { ImportDialog } from "@/components/contacts/import-dialog";
import type { Label } from "@/components/inbox/types";
import type { Contact } from "@/server/contacts/contacts";

const PER = 50;

export function ContactsPage() {
  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [labels, setLabels] = React.useState<Label[]>([]);
  const [isEditor, setIsEditor] = React.useState(false);

  // filters
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);
  const [labelFilter, setLabelFilter] = React.useState("");
  const [sort, setSort] = React.useState<"recent" | "name" | "messages">("recent");
  const [page, setPage] = React.useState(0);

  // selection + dialogs
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [drawerPhone, setDrawerPhone] = React.useState<string | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);
  const [bulkBusy, setBulkBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        q: debounced,
        label: labelFilter,
        sort,
        page: String(page),
        per: String(PER),
      });
      const res = await fetch(`/api/contacts?${params}`);
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const d = await res.json();
      setContacts(d.contacts || []);
      setTotal(d.total || 0);
    } catch {
      toast.error("Could not load contacts");
    } finally {
      setLoading(false);
    }
  }, [debounced, labelFilter, sort, page]);

  React.useEffect(() => {
    load();
  }, [load]);
  React.useEffect(() => {
    setPage(0);
    setSelected(new Set());
  }, [debounced, labelFilter, sort]);

  React.useEffect(() => {
    fetch("/api/labels")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.labels) setLabels(d.labels);
      })
      .catch(() => {});
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setIsEditor(d?.role === "editor" || d?.role === "admin"))
      .catch(() => {});
  }, []);

  const labelName = (id: string) => labels.find((l) => l.id === id);
  const pages = Math.max(1, Math.ceil(total / PER));

  const toggleRow = (phone: string) =>
    setSelected((s) => {
      const n = new Set(s);
      n.has(phone) ? n.delete(phone) : n.add(phone);
      return n;
    });
  const allSelected = contacts.length > 0 && contacts.every((c) => selected.has(c.phone));
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(contacts.map((c) => c.phone)));

  const bulkLabel = async (labelId: string, on: boolean) => {
    setBulkBusy(true);
    const res = await fetch("/api/contacts/bulk-label", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phones: [...selected], labelId, on }),
    });
    setBulkBusy(false);
    if (res.ok) {
      const d = await res.json();
      toast.success(
        `${on ? "Labeled" : "Unlabeled"} ${d.count} contact${d.count === 1 ? "" : "s"}`,
      );
      setSelected(new Set());
      load();
    } else toast.error((await res.json().catch(() => ({}))).error || "Bulk update failed");
  };

  const exportCsv = () => {
    const params = new URLSearchParams({ q: debounced, label: labelFilter, sort });
    window.open(`/api/contacts/export?${params}`, "_blank");
  };

  const filterBtn =
    "inline-flex h-9 shrink-0 items-center justify-between gap-2 rounded-lg border bg-background px-3 text-sm outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-[#00a884]/30 dark:border-[#222d34] dark:bg-[#202c33]";

  return (
    <div className="flex h-dvh flex-col bg-[#f0f2f5] dark:bg-[#0b141a]">
      {/* header */}
      <header className="flex items-center gap-2 bg-[#008069] px-3 py-3 text-white dark:bg-[#202c33] md:px-4">
        <Link href="/" className="rounded-full p-2 hover:bg-white/15" aria-label="Back to inbox">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
          <Users className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold leading-tight">Contacts</h1>
          <p className="text-[11px] text-white/75">
            {total.toLocaleString()} contact{total === 1 ? "" : "s"}
          </p>
        </div>
        {isEditor && (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setImportOpen(true)}
              className="gap-1.5 text-white hover:bg-white/15"
            >
              <Upload className="h-4 w-4" /> <span className="hidden sm:inline">Import</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={exportCsv}
              className="gap-1.5 text-white hover:bg-white/15"
            >
              <Download className="h-4 w-4" /> <span className="hidden sm:inline">Export</span>
            </Button>
          </>
        )}
      </header>

      {/* filter bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-white px-3 py-2.5 dark:border-[#222d34] dark:bg-[#111b21] md:px-5">
        <div className="relative w-full sm:w-auto sm:min-w-[220px] sm:flex-1">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search name, number or attribute…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 rounded-lg pl-8"
          />
        </div>
        {/* label filter */}
        <DropdownMenu>
          <DropdownMenuTrigger className={`${filterBtn} w-[150px]`}>
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <Tag className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              {labelFilter === ""
                ? "All labels"
                : labelFilter === "none"
                  ? "No label"
                  : (labelName(labelFilter)?.name ?? "Label")}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[180px]">
            <DropdownMenuRadioGroup
              value={labelFilter}
              onValueChange={(v) => setLabelFilter(v ?? "")}
            >
              <DropdownMenuRadioItem value="">All labels</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="none">No label</DropdownMenuRadioItem>
              {labels.length > 0 && <DropdownMenuSeparator />}
              {labels.map((l) => (
                <DropdownMenuRadioItem key={l.id} value={l.id}>
                  <span className="mr-1 h-2 w-2 rounded-full" style={{ background: l.color }} />{" "}
                  {l.name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* sort */}
        <DropdownMenu>
          <DropdownMenuTrigger className={`${filterBtn} w-[150px]`}>
            <span className="truncate">
              {sort === "recent"
                ? "Recent activity"
                : sort === "name"
                  ? "Name A–Z"
                  : "Most messages"}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[170px]">
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(v) => setSort((v as typeof sort) ?? "recent")}
            >
              <DropdownMenuRadioItem value="recent">Recent activity</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="name">Name A–Z</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="messages">Most messages</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* bulk action bar */}
      {selected.size > 0 && (
        <div className="flex shrink-0 items-center gap-3 border-b bg-[#00a884]/8 px-3 py-2 dark:border-[#222d34] md:px-5">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={bulkBusy || labels.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#00a884] px-3 text-sm font-medium text-white transition hover:bg-[#008f72] disabled:opacity-50"
            >
              {bulkBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Tag className="h-3.5 w-3.5" />
              )}
              Label
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-[190px]">
              <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Add label
              </p>
              {labels.map((l) => (
                <DropdownMenuItem key={l.id} onClick={() => bulkLabel(l.id, true)}>
                  <span className="h-2 w-2 rounded-full" style={{ background: l.color }} /> {l.name}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Remove label
              </p>
              {labels.map((l) => (
                <DropdownMenuItem key={l.id} onClick={() => bulkLabel(l.id, false)}>
                  <X className="h-3.5 w-3.5" /> {l.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            onClick={() => setSelected(new Set())}
            className="ml-auto text-sm text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        </div>
      )}

      {/* contact list */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && contacts.length === 0 ? (
          <div className="mx-auto max-w-3xl space-y-1.5 p-3 md:p-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="row-in flex items-center gap-3 rounded-xl border bg-white px-3 py-3 dark:border-[#222d34] dark:bg-[#111b21]"
                style={{ animationDelay: `${i * 40}ms` }}
              >
                <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-1/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        ) : contacts.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground">
            <Users className="h-12 w-12" />
            <p>
              {debounced || labelFilter ? "No contacts match these filters." : "No contacts yet."}
            </p>
            {isEditor && !debounced && !labelFilter && (
              <Button
                onClick={() => setImportOpen(true)}
                variant="outline"
                className="mt-1 gap-1.5"
              >
                <Upload className="h-4 w-4" /> Import from CSV
              </Button>
            )}
          </div>
        ) : (
          <div
            className={`mx-auto max-w-3xl p-3 transition-opacity duration-200 md:p-4 ${loading ? "pointer-events-none opacity-60" : ""}`}
          >
            {/* select-all strip */}
            <button
              onClick={toggleAll}
              className="mb-1.5 flex items-center gap-2 rounded-lg px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground transition hover:text-foreground"
            >
              <Checkbox
                checked={allSelected}
                aria-label="Select all"
                className="pointer-events-none"
              />
              {allSelected ? "Unselect all" : "Select all"}
            </button>
            <div className="space-y-1.5">
              {contacts.map((c, i) => (
                <div
                  key={c.phone}
                  onClick={() => setDrawerPhone(c.phone)}
                  className={`row-in flex cursor-pointer items-center gap-2.5 rounded-xl border bg-white px-3 py-2.5 transition-all duration-150 hover:border-[#00a884]/40 active:scale-[0.985] dark:border-[#222d34] dark:bg-[#111b21] dark:hover:border-[#00a884]/40 ${selected.has(c.phone) ? "ring-2 ring-[#00a884]/40" : ""}`}
                  style={{ animationDelay: `${Math.min(i, 12) * 24}ms` }}
                >
                  <span onClick={(e) => e.stopPropagation()} className="shrink-0">
                    <Checkbox
                      checked={selected.has(c.phone)}
                      onCheckedChange={() => toggleRow(c.phone)}
                      aria-label={`Select ${c.name || c.phone}`}
                    />
                  </span>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00a884]/15 text-sm font-semibold text-[#008069] dark:text-[#25d366]">
                    {initials(c.name, c.phone)}
                  </span>
                  <div className="min-w-0 flex-1">
                    {/* name · time — like a chat row */}
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-medium">
                        <span className="truncate">{c.name || "+" + c.phone}</span>
                        {c.optedOut && (
                          <BellOff
                            className="h-3 w-3 shrink-0 text-amber-500"
                            aria-label="Opted out"
                          />
                        )}
                        {c.blocked && (
                          <Ban className="h-3 w-3 shrink-0 text-red-500" aria-label="Blocked" />
                        )}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {c.lastAt ? timeShort(c.lastAt) : "never chatted"}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs text-muted-foreground">
                        {c.name
                          ? `+${c.phone}`
                          : `${c.messages > 0 ? `${c.messages.toLocaleString()} messages` : "no messages yet"}`}
                      </span>
                      {c.name && c.messages > 0 && (
                        <span className="hidden shrink-0 text-[11px] tabular-nums text-muted-foreground sm:block">
                          {c.messages.toLocaleString()} msg{c.messages === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                    {/* labels + attributes, only when present */}
                    {(c.labels.length > 0 || Object.keys(c.attributes).length > 0) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {c.labels.map((id) => {
                          const l = labelName(id);
                          return l ? (
                            <span
                              key={id}
                              className="flex items-center gap-1 rounded-full bg-black/4 px-1.5 py-px text-[10px] font-medium dark:bg-white/8"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ background: l.color }}
                              />{" "}
                              {l.name}
                            </span>
                          ) : null;
                        })}
                        {Object.entries(c.attributes)
                          .slice(0, 2)
                          .map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded-full bg-[#00a884]/8 px-1.5 py-px text-[10px] text-[#008069] dark:text-[#25d366]"
                            >
                              {k}: {v.length > 12 ? v.slice(0, 12) + "…" : v}
                            </span>
                          ))}
                        {Object.keys(c.attributes).length > 2 && (
                          <span className="text-[10px] text-muted-foreground">
                            +{Object.keys(c.attributes).length - 2}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <span onClick={(e) => e.stopPropagation()} className="shrink-0">
                    <Link
                      href={`/?chat=${encodeURIComponent(c.phone)}`}
                      aria-label="Open chat"
                      title="Open chat"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition hover:bg-[#00a884]/10 hover:text-[#00a884] active:scale-90"
                    >
                      <MessageSquareText className="h-4 w-4" />
                    </Link>
                  </span>
                </div>
              ))}
            </div>
            {/* pagination */}
            {pages > 1 && (
              <div className="flex items-center justify-center gap-3 py-4 text-sm text-muted-foreground">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  disabled={page === 0}
                  onClick={() => setPage((p) => p - 1)}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                Page {page + 1} of {pages}
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  disabled={page >= pages - 1}
                  onClick={() => setPage((p) => p + 1)}
                  aria-label="Next page"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <ContactDrawer
        phone={drawerPhone}
        open={!!drawerPhone}
        onClose={() => setDrawerPhone(null)}
        labels={labels}
        onChanged={load}
        showOpenChat
      />
      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        labels={labels}
        onImported={() => {
          setImportOpen(false);
          load();
        }}
      />
    </div>
  );
}
