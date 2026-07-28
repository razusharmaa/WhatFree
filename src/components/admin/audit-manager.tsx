"use client";

// Admin → Audit log (Service L #70).
//
// The question this page answers is "who deleted / exported / broadcast what".
// So it is a filterable ledger, not a dashboard: no charts, no totals, just a
// scannable list where the severe rows are visually obvious and every row says
// WHO, WHAT, TO WHAT and WHEN. It is read-only by construction — entries are
// written server-side by the action being audited and there is no edit path.
import * as React from "react";
import {
  ShieldCheck,
  Search,
  Loader2,
  Trash2,
  Download,
  Upload,
  Megaphone,
  Users,
  Settings2,
  ToggleRight,
  Package,
  ClipboardList,
  CalendarClock,
  KeyRound,
  UserMinus,
  ChevronLeft,
  ChevronRight,
  Info,
  AlertTriangle,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CARD, FIELD, FIELD_TRIGGER } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { apiGet, qs } from "@/lib/api-client";

type Entry = {
  id: string;
  action: string;
  label: string;
  category: string;
  severity: "info" | "warn" | "critical";
  actor: string;
  actorName: string;
  target: string;
  detail: string;
  ip: string;
  createdAt: string;
};
type Payload = {
  entries: Entry[];
  total: number;
  actors: { actor: string; name: string }[];
  categories: string[];
  retentionDays: number;
};

const ICON: Record<string, React.ReactNode> = {
  "chat.delete": <Trash2 className="h-4 w-4" />,
  "contacts.export": <Download className="h-4 w-4" />,
  "contacts.import": <Upload className="h-4 w-4" />,
  "contact.update": <ClipboardList className="h-4 w-4" />,
  "media.delete": <Trash2 className="h-4 w-4" />,
  "campaign.create": <Megaphone className="h-4 w-4" />,
  "campaign.cancel": <Megaphone className="h-4 w-4" />,
  "scheduled.create": <CalendarClock className="h-4 w-4" />,
  "user.create": <Users className="h-4 w-4" />,
  "user.role": <KeyRound className="h-4 w-4" />,
  "user.disable": <UserMinus className="h-4 w-4" />,
  "user.delete": <UserMinus className="h-4 w-4" />,
  "session.revoke": <KeyRound className="h-4 w-4" />,
  "settings.update": <Settings2 className="h-4 w-4" />,
  "feature.toggle": <ToggleRight className="h-4 w-4" />,
  "product.delete": <Package className="h-4 w-4" />,
  "order.update": <Package className="h-4 w-4" />,
};

// Severity drives a left rule + icon tint, never colour alone — the label text
// always states what happened, so this is emphasis rather than encoding.
const SEV: Record<Entry["severity"], { rule: string; chip: string; icon: string }> = {
  critical: {
    rule: "bg-[#d92d20]",
    chip: "border-[#d92d20]/25 bg-[#d92d20]/10 text-[#b42318] dark:text-[#f97066]",
    icon: "bg-[#d92d20]/10 text-[#b42318] dark:text-[#f97066]",
  },
  warn: {
    rule: "bg-[#dc6803]",
    chip: "border-[#dc6803]/25 bg-[#dc6803]/10 text-[#b54708] dark:text-[#fdb022]",
    icon: "bg-[#dc6803]/10 text-[#b54708] dark:text-[#fdb022]",
  },
  info: {
    rule: "bg-[#00a884]",
    chip: "border-[#00a884]/25 bg-[#00a884]/10 text-[#027a48] dark:text-[#25d366]",
    icon: "bg-[#00a884]/10 text-[#027a48] dark:text-[#25d366]",
  },
};

const PER = 50;

function when(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  if (mins < 10080) return `${Math.round(mins / 1440)}d ago`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function initials(name: string): string {
  return (name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function AuditManager() {
  const [category, setCategory] = React.useState("all");
  const [actor, setActor] = React.useState("all");
  const [q, setQ] = React.useState("");
  const [page, setPage] = React.useState(0);

  // Debounce the search box so typing doesn't fire a request per keystroke.
  const [debouncedQ, setDebouncedQ] = React.useState("");
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  // Changing a filter resets to page 0. Done in the handlers rather than an
  // effect, so there is never a render where page and filter disagree.
  const pickCategory = (v: string | null) => {
    setCategory(v ?? "all");
    setPage(0);
  };
  const pickActor = (v: string | null) => {
    setActor(v ?? "all");
    setPage(0);
  };
  const pickQ = (v: string) => {
    setQ(v);
    setPage(0);
  };

  // The query key IS the filter state, so an out-of-order response can never
  // overwrite a newer one, paging back to a seen page is instant from cache,
  // and loading/error state comes for free.
  const { data, isPending, error } = useQuery({
    queryKey: ["audit", category, actor, debouncedQ, page],
    queryFn: ({ signal }) =>
      apiGet<Payload>(
        `/api/audit${qs({ category, actor, q: debouncedQ, page, per: PER })}`,
        signal,
      ),
    placeholderData: (prev) => prev, // keep the old page visible while the next loads
  });

  const loading = isPending;
  const entries = data?.entries || [];
  const total = data?.total || 0;
  const pages = Math.max(Math.ceil(total / PER), 1);
  const filtered = category !== "all" || actor !== "all" || !!debouncedQ;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6">
      {/* Header */}
      <div className={cn(CARD, "p-5 sm:p-6")}>
        <div className="flex flex-wrap items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#00a884]/10 text-[#008069] dark:text-[#25d366]">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold tracking-tight">Audit log</h2>
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">
              Every deletion, export, broadcast and permission change — who did it and when.
            </p>
          </div>
        </div>
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-[#f0f2f5] p-3 text-[13px] text-muted-foreground dark:bg-[#202c33]">
          <Info className="mt-px h-4 w-4 shrink-0" />
          <span>
            Entries are written automatically and can&apos;t be edited or deleted from the app. They
            are kept for{" "}
            <strong className="font-medium text-foreground">
              {data?.retentionDays ?? 90} days
            </strong>
            , then removed automatically. Settings changes record which fields changed — never their
            values.
          </span>
        </p>
      </div>

      {/* Filters — one row above the list */}
      <div className={cn(CARD, "flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center")}>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => pickQ(e.target.value)}
            placeholder="Search by contact, name or detail…"
            className={cn(FIELD, "pl-10")}
          />
        </div>
        <div className="flex gap-2.5">
          <Select value={category} onValueChange={pickCategory}>
            <SelectTrigger className={cn(FIELD_TRIGGER, "h-11 flex-1 sm:w-40 sm:flex-none")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All activity</SelectItem>
              {(data?.categories || []).map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={actor} onValueChange={pickActor}>
            <SelectTrigger className={cn(FIELD_TRIGGER, "h-11 flex-1 sm:w-44 sm:flex-none")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Anyone</SelectItem>
              {(data?.actors || []).map((a) => (
                <SelectItem key={a.actor} value={a.actor}>
                  {a.name || a.actor}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Ledger */}
      <div className={cn(CARD, "overflow-hidden")}>
        {error && !data ? (
          /* A failed load used to be indistinguishable from an empty log,
             which is a dangerous thing for an audit trail to imply. */
          <div className="p-14 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#d92d20]/10 text-[#b42318] dark:text-[#f97066]">
              <AlertTriangle className="h-6 w-6" />
            </span>
            <p className="mt-3 text-[15px] font-medium">Couldn&apos;t load the audit log</p>
            <p className="mt-1 text-[13.5px] text-muted-foreground">{(error as Error).message}</p>
          </div>
        ) : loading && !data ? (
          <div className="flex items-center justify-center gap-2 p-16 text-[14px] text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading activity…
          </div>
        ) : entries.length === 0 ? (
          <div className="p-14 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#f0f2f5] text-muted-foreground dark:bg-[#202c33]">
              <ShieldCheck className="h-6 w-6" />
            </span>
            <p className="mt-3 text-[15px] font-medium">
              {filtered ? "Nothing matches those filters" : "No activity recorded yet"}
            </p>
            <p className="mt-1 text-[13.5px] text-muted-foreground">
              {filtered
                ? "Try a wider date range or clear the search."
                : "Deletions, exports, broadcasts and team changes will appear here as they happen."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-black/5 dark:divide-[#222d34]">
            {entries.map((e) => {
              const sev = SEV[e.severity] || SEV.info;
              return (
                <li key={e.id} className="relative flex gap-3 py-3.5 pl-4 pr-4 sm:gap-3.5 sm:pl-5">
                  <span
                    className={cn("absolute left-0 top-0 h-full w-0.75", sev.rule)}
                    aria-hidden
                  />
                  <span
                    className={cn(
                      "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl",
                      sev.icon,
                    )}
                  >
                    {ICON[e.action] || <ClipboardList className="h-4 w-4" />}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-[14.5px] font-medium">{e.label}</span>
                      {e.target && (
                        <Badge
                          variant="outline"
                          className={cn("h-5 rounded-md px-1.5 font-mono text-[11.5px]", sev.chip)}
                        >
                          {e.target}
                        </Badge>
                      )}
                    </div>
                    {e.detail && (
                      <p
                        className="mt-0.5 truncate text-[13px] text-muted-foreground"
                        title={e.detail}
                      >
                        {e.detail}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <span className="flex size-4.5 items-center justify-center rounded-full bg-[#00a884]/15 text-[9px] font-semibold text-[#008069] dark:text-[#25d366]">
                          {initials(e.actorName)}
                        </span>
                        <span className="font-medium text-foreground/80">{e.actorName}</span>
                      </span>
                      <span aria-hidden>·</span>
                      <time dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString()}>
                        {when(e.createdAt)}
                      </time>
                      {e.ip && (
                        <>
                          <span aria-hidden>·</span>
                          <span className="font-mono">{e.ip}</span>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Paging */}
      {total > PER && (
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="text-[13px] text-muted-foreground">
            {page * PER + 1}–{Math.min((page + 1) * PER, total)} of {total}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-9 rounded-lg"
              disabled={page === 0 || loading}
              onClick={() => setPage((p) => Math.max(p - 1, 0))}
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 rounded-lg"
              disabled={page + 1 >= pages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
