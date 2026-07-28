"use client";

// /orders — the order dashboard (#44/#45): status filter chips with live
// counts, search by order # or phone, pagination, and a detail sheet with the
// status stepper. Advancing a status automatically messages the customer.
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  Search,
  ShoppingCart,
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
  Loader2,
  CheckCircle2,
  Truck,
  PartyPopper,
  XCircle,
  CircleDot,
  BadgeCheck,
  Banknote,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { timeShort } from "@/lib/format";
import { fmtPrice } from "@/components/commerce/product-types";

type OrderItem = {
  productId: string;
  name: string;
  price: number;
  currency: string;
  qty: number;
  variantId?: string;
  variantLabel?: string;
  sku?: string; // set for products with options
};

/** "Cotton Tee (M / Red)" — the variant is part of what was actually bought. */
const itemLabel = (it: OrderItem) =>
  it.variantLabel ? `${it.name} (${it.variantLabel})` : it.name;
type Order = {
  id: string;
  orderNo: number;
  phone: string;
  items: OrderItem[];
  total: number;
  currency: string;
  status: "pending" | "confirmed" | "shipped" | "delivered" | "canceled";
  paid: boolean;
  note: string;
  source: string;
  timeline: { status: string; at: string; by: string }[];
  createdAt: string;
  updatedAt: string;
};

const PER = 30;

const STATUS_META: Record<Order["status"], { label: string; icon: React.ReactNode; chip: string }> =
  {
    pending: {
      label: "Pending",
      icon: <CircleDot className="h-3.5 w-3.5" />,
      chip: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
    },
    confirmed: {
      label: "Confirmed",
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      chip: "bg-blue-500/12 text-blue-600 dark:text-blue-400",
    },
    shipped: {
      label: "Shipped",
      icon: <Truck className="h-3.5 w-3.5" />,
      chip: "bg-violet-500/12 text-violet-600 dark:text-violet-400",
    },
    delivered: {
      label: "Delivered",
      icon: <PartyPopper className="h-3.5 w-3.5" />,
      chip: "bg-[#00a884]/12 text-[#008069] dark:text-[#25d366]",
    },
    canceled: {
      label: "Canceled",
      icon: <XCircle className="h-3.5 w-3.5" />,
      chip: "bg-red-500/12 text-red-600 dark:text-red-400",
    },
  };

// The forward path an order walks; "canceled" sits outside it.
const NEXT_STATUS: Partial<Record<Order["status"], Order["status"]>> = {
  pending: "confirmed",
  confirmed: "shipped",
  shipped: "delivered",
};

export function OrdersPage() {
  const [orders, setOrders] = React.useState<Order[] | null>(null);
  const [total, setTotal] = React.useState(0);
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [statusFilter, setStatusFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);
  const [page, setPage] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [detail, setDetail] = React.useState<Order | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        q: debounced,
        page: String(page),
        per: String(PER),
      });
      const res = await fetch(`/api/orders?${params}`);
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const d = await res.json();
      setOrders(d.orders || []);
      setTotal(d.total || 0);
      setCounts(d.counts || {});
    } catch {
      toast.error("Could not load orders");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debounced, page]);
  React.useEffect(() => {
    load();
  }, [load]);
  React.useEffect(() => {
    setPage(0);
  }, [statusFilter, debounced]);

  const pages = Math.max(1, Math.ceil(total / PER));
  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);

  const chips: [string, string, number][] = [
    ["", "All", allCount],
    ["pending", "Pending", counts.pending || 0],
    ["confirmed", "Confirmed", counts.confirmed || 0],
    ["shipped", "Shipped", counts.shipped || 0],
    ["delivered", "Delivered", counts.delivered || 0],
    ["canceled", "Canceled", counts.canceled || 0],
  ];

  return (
    <div className="flex h-dvh flex-col bg-[#f0f2f5] dark:bg-[#0b141a]">
      <header className="flex items-center gap-2 bg-[#008069] px-3 py-3 text-white dark:bg-[#202c33] md:px-4">
        <Link href="/" className="rounded-full p-2 hover:bg-white/15" aria-label="Back to inbox">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
          <ShoppingCart className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold leading-tight">Orders</h1>
          <p className="text-[11px] text-white/75">
            {counts.pending ? `${counts.pending} pending · ` : ""}
            {allCount} total
          </p>
        </div>
      </header>

      {/* filter bar */}
      <div className="shrink-0 space-y-2 border-b bg-white px-3 py-2.5 dark:border-[#222d34] dark:bg-[#111b21] md:px-5">
        <div className="relative mx-auto max-w-5xl">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by order # or phone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 rounded-lg pl-8"
          />
        </div>
        <div className="scrollbar-none mx-auto flex max-w-5xl gap-1.5 overflow-x-auto">
          {chips.map(([v, label, n]) => (
            <button
              key={v}
              onClick={() => setStatusFilter(v)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition ${statusFilter === v ? "bg-[#00a884]/15 text-[#008069] dark:bg-[#0a332c] dark:text-[#25d366]" : "bg-[#f0f2f5] text-muted-foreground hover:bg-black/5 dark:bg-[#202c33] dark:hover:bg-[#2a3942]"}`}
            >
              {label}
              {n > 0 ? ` ${n}` : ""}
            </button>
          ))}
        </div>
      </div>

      {/* list */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-4">
        <div
          className={`mx-auto max-w-5xl transition-opacity duration-200 ${loading && orders !== null ? "pointer-events-none opacity-60" : ""}`}
        >
          {orders === null ? (
            <div className="space-y-1.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-20 rounded-xl" />
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-2 text-muted-foreground">
              <ShoppingCart className="h-12 w-12" />
              <p>
                {debounced || statusFilter ? "No orders match these filters." : "No orders yet."}
              </p>
              {!debounced && !statusFilter && (
                <p className="max-w-sm text-center text-sm">
                  Send a product into a chat (＋ → Product) — when the customer taps “Order now”,
                  the order appears here.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {orders.map((o, i) => {
                const s = STATUS_META[o.status];
                return (
                  <button
                    key={o.id}
                    onClick={() => setDetail(o)}
                    className="row-in flex w-full items-center gap-3 rounded-xl border bg-white px-3 py-2.5 text-left transition-all duration-150 hover:border-[#00a884]/40 active:scale-[0.99] dark:border-[#222d34] dark:bg-[#111b21] dark:hover:border-[#00a884]/40"
                    style={{ animationDelay: `${Math.min(i, 12) * 24}ms` }}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00a884]/12 text-sm font-bold text-[#008069] dark:text-[#25d366]">
                      #{o.orderNo}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-medium">+{o.phone}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {timeShort(o.createdAt)}
                        </span>
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {o.items.map((it) => `${it.qty}× ${itemLabel(it)}`).join(", ")}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${s.chip}`}
                        >
                          {s.icon} {s.label}
                        </span>
                        {o.paid && (
                          <span className="flex items-center gap-1 rounded-full bg-[#00a884]/12 px-2 py-0.5 text-[11px] font-medium text-[#008069] dark:text-[#25d366]">
                            <BadgeCheck className="h-3 w-3" /> Paid
                          </span>
                        )}
                        <span className="ml-auto text-sm font-semibold">
                          {fmtPrice(o.total, o.currency)}
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })}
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
      </div>

      <OrderDetailSheet
        order={detail}
        onClose={() => setDetail(null)}
        onChanged={(o) => {
          setDetail(o);
          load();
        }}
      />
    </div>
  );
}

function OrderDetailSheet({
  order,
  onClose,
  onChanged,
}: {
  order: Order | null;
  onClose: () => void;
  onChanged: (fresh: Order) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [cancelOpen, setCancelOpen] = React.useState(false);
  React.useEffect(() => {
    setNote(order?.note || "");
    setCancelOpen(false);
  }, [order?.id, order?.note]);

  const patch = async (body: Record<string, unknown>, okMsg: string) => {
    if (!order) return;
    setBusy(true);
    const res = await fetch(`/api/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (res.ok) {
      const d = await res.json();
      toast.success(okMsg);
      onChanged(d.order);
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not update");
  };

  const s = order ? STATUS_META[order.status] : null;
  const next = order ? NEXT_STATUS[order.status] : undefined;
  const canCancel = order && order.status !== "delivered" && order.status !== "canceled";

  return (
    <Sheet
      open={!!order}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md dark:bg-[#111b21]"
      >
        {order && s && (
          <>
            <SheetHeader className="border-b bg-[#f0f2f5] px-5 pb-4 pt-6 dark:border-[#222d34] dark:bg-[#202c33]">
              <SheetTitle className="flex items-center justify-between gap-2">
                <span>Order #{order.orderNo}</span>
                <span
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${s.chip}`}
                >
                  {s.icon} {s.label}
                </span>
              </SheetTitle>
              <SheetDescription className="flex items-center gap-2">
                +{order.phone}
                <Link
                  href={`/?chat=${encodeURIComponent(order.phone)}`}
                  className="inline-flex items-center gap-1 text-[#008069] hover:underline dark:text-[#25d366]"
                >
                  <MessageSquareText className="h-3.5 w-3.5" /> Open chat
                </Link>
              </SheetDescription>
            </SheetHeader>

            <div className="space-y-5 px-5 py-4">
              {/* items */}
              <section>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Items
                </h3>
                <div className="space-y-1.5">
                  {order.items.map((it, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 rounded-lg bg-black/3 px-3 py-2 text-sm dark:bg-white/5"
                    >
                      <span className="min-w-0 truncate">
                        {it.qty}× {it.name}
                        {it.variantLabel && (
                          <span className="ml-1 text-muted-foreground">· {it.variantLabel}</span>
                        )}
                        {it.sku && (
                          <span className="ml-1 text-[11px] text-muted-foreground">({it.sku})</span>
                        )}
                      </span>
                      <span className="shrink-0 font-medium">
                        {fmtPrice(it.price * it.qty, it.currency)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between px-3 pt-1 text-sm font-semibold">
                    <span>Total</span>
                    <span>{fmtPrice(order.total, order.currency)}</span>
                  </div>
                </div>
              </section>

              {/* actions */}
              <section className="space-y-2">
                {next && (
                  <Button
                    onClick={() =>
                      patch(
                        { status: next },
                        `Order → ${STATUS_META[next].label} — customer notified`,
                      )
                    }
                    disabled={busy}
                    className="h-10 w-full gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : STATUS_META[next].icon}
                    Mark as {STATUS_META[next].label.toLowerCase()}
                  </Button>
                )}
                <div className="flex items-center justify-between rounded-xl border px-3.5 py-2.5 dark:border-[#222d34]">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <Banknote className="h-4 w-4 text-[#00a884]" /> Payment received
                  </span>
                  <Switch
                    checked={order.paid}
                    disabled={busy}
                    onCheckedChange={(v) =>
                      patch({ paid: !!v }, v ? "Marked paid" : "Marked unpaid")
                    }
                    className="data-checked:bg-[#00a884]"
                  />
                </div>
                {canCancel && (
                  <Button
                    variant="outline"
                    onClick={() => setCancelOpen(true)}
                    disabled={busy}
                    className="h-10 w-full gap-1.5 text-red-600 hover:text-red-600"
                  >
                    <XCircle className="h-4 w-4" /> Cancel order
                  </Button>
                )}
              </section>

              {/* internal note */}
              <section>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Internal note
                </h3>
                <Textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder="Delivery details, payment ref…"
                  className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
                />
                {note.trim() !== (order.note || "") && (
                  <Button
                    onClick={() => patch({ note }, "Note saved")}
                    disabled={busy}
                    variant="outline"
                    className="mt-2 h-8 px-3 text-xs"
                  >
                    Save note
                  </Button>
                )}
              </section>

              {/* timeline */}
              <section>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Timeline
                </h3>
                <div className="space-y-0">
                  {order.timeline.map((t, i) => {
                    const tm = STATUS_META[t.status as Order["status"]];
                    return (
                      <div key={i} className="relative flex gap-3 pb-4 last:pb-0">
                        {i < order.timeline.length - 1 && (
                          <span className="absolute left-[7px] top-5 h-full w-px bg-black/10 dark:bg-white/10" />
                        )}
                        <span
                          className={`mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full ${i === order.timeline.length - 1 ? "bg-[#00a884]" : "bg-black/20 dark:bg-white/20"}`}
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium capitalize">
                            {tm?.label || t.status}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {new Date(t.at).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            · by {t.by}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <p className="pb-2 text-center text-[11px] text-muted-foreground">
                Source:{" "}
                {order.source === "chat-button"
                  ? "customer tapped Order now"
                  : order.source === "meta-cart"
                    ? "Meta catalog cart"
                    : "created by the team"}
              </p>
            </div>

            {/* cancel confirm */}
            <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>Cancel order #{order.orderNo}?</DialogTitle>
                  <DialogDescription>
                    The customer is messaged that the order was canceled. This can&apos;t be
                    reopened.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setCancelOpen(false)} disabled={busy}>
                    Keep order
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={async () => {
                      await patch({ status: "canceled" }, "Order canceled — customer notified");
                      setCancelOpen(false);
                    }}
                    className="gap-1.5"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}{" "}
                    Cancel order
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
