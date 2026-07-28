"use client";

// Admin → Analytics (#55–#58). Stat tiles for the headline numbers (a hero
// number beats a chart for a single value), two charts for the shapes that
// matter, and tables where identity + several measures are the point.
import * as React from "react";
import { toast } from "sonner";
import {
  Loader2,
  Check,
  MessageSquareText,
  Users,
  Timer,
  Reply,
  TrendingUp,
  Megaphone,
  Wallet,
  Info,
  CalendarClock,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { CARD, FIELD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import { MessagesChart, HoursChart } from "@/components/admin/analytics-charts";

const RANGES = [7, 14, 30, 90];
const CATEGORIES = ["marketing", "utility", "authentication", "service"] as const;

type Data = {
  days: number;
  kpis: {
    conversations: number;
    newContacts: number;
    received: number;
    sent: number;
    botSent: number;
    humanSent: number;
    medianFirstResponseMin: number | null;
    replyRate: number;
  };
  daily: { day: string; received: number; sent: number }[];
  hourly: { hour: number; messages: number }[];
  truncated: boolean;
  agents: {
    agent: string;
    replies: number;
    conversations: number;
    medianFirstResponseMin: number | null;
    resolved: number;
  }[];
  campaigns: {
    id: string;
    name: string;
    total: number;
    delivered: number;
    read: number;
    failed: number;
    deliveredPct: number;
    readPct: number;
  }[];
  costs: {
    settings: { currency: string; rates: Record<string, number> };
    months: {
      month: string;
      byCategory: Record<string, number>;
      total: number;
      estimated: number;
    }[];
  };
  weekly: { enabled: boolean; lastSentAt: string };
};

const mins = (v: number | null) =>
  v === null
    ? "—"
    : v < 1
      ? "<1 min"
      : v < 60
        ? `${Math.round(v)} min`
        : `${(v / 60).toFixed(1)} hr`;

export function AnalyticsManager() {
  const [days, setDays] = React.useState(30);
  const [data, setData] = React.useState<Data | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async (d: number) => {
    setLoading(true);
    const res = await fetch(`/api/analytics?days=${d}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    setLoading(false);
    if (res) setData(res);
    else toast.error("Could not load analytics");
  }, []);
  React.useEffect(() => {
    load(days);
  }, [days, load]);

  if (!data) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const k = data.kpis;

  return (
    <div className="space-y-4">
      {/* range filter — one row above the charts */}
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[12.5px] text-muted-foreground">
          Private notes are never counted. Times use your business timezone.
        </p>
        <div className="flex shrink-0 items-center gap-1 rounded-lg bg-black/5 p-0.5 dark:bg-white/10">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setDays(r)}
              className={cn(
                "rounded-md px-2.5 py-1 text-[12px] font-medium transition",
                days === r
                  ? "bg-white text-foreground shadow-sm dark:bg-[#2a3942]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {r}d
            </button>
          ))}
        </div>
        {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />}
      </div>

      {data.truncated && (
        <p className="flex items-start gap-1.5 rounded-lg bg-amber-500/10 p-2.5 text-[12px] text-amber-700 dark:text-amber-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          This range has more messages than the analysis cap — figures cover the most recent slice.
          Pick a shorter range for exact numbers.
        </p>
      )}

      {/* headline numbers: a value, not a chart */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          icon={<Users className="h-4 w-4" />}
          label="Conversations"
          value={k.conversations}
          hint={`${k.newContacts} new`}
        />
        <Tile
          icon={<MessageSquareText className="h-4 w-4" />}
          label="Received"
          value={k.received}
        />
        <Tile
          icon={<Reply className="h-4 w-4" />}
          label="Sent"
          value={k.sent}
          hint={`${k.humanSent} by team · ${k.botSent} automated`}
        />
        <Tile
          icon={<Timer className="h-4 w-4" />}
          label="Median first reply"
          value={mins(k.medianFirstResponseMin)}
          hint={`${k.replyRate}% got a human reply`}
        />
      </div>

      <section className={cn(CARD, "p-4 sm:p-6")}>
        <MessagesChart data={data.daily} />
        <Separator className="my-5" />
        <HoursChart data={data.hourly} />
      </section>

      {/* agent performance (#57) */}
      <section className={cn(CARD, "p-4 sm:p-6")}>
        <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <TrendingUp className="h-4 w-4 text-muted-foreground" /> Team performance
        </h2>
        <p className="mt-0.5 mb-3 text-[12.5px] text-muted-foreground">
          Replies each person sent, and how quickly they answered a waiting customer.
        </p>
        {data.agents.length === 0 ? (
          <Empty>No agent replies in this range.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-125 text-[12.5px]">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">Agent</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Replies</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Chats</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Median first reply</th>
                  <th className="py-1.5 text-right font-medium">Resolved</th>
                </tr>
              </thead>
              <tbody>
                {data.agents.map((a) => (
                  <tr key={a.agent} className="border-t dark:border-[#222d34]">
                    <td className="py-1.5 pr-3 font-medium">{a.agent}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{a.replies}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{a.conversations}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">
                      {mins(a.medianFirstResponseMin)}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{a.resolved}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* campaign delivery (#56) */}
      <section className={cn(CARD, "p-4 sm:p-6")}>
        <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <Megaphone className="h-4 w-4 text-muted-foreground" /> Broadcast delivery
        </h2>
        <p className="mt-0.5 mb-3 text-[12.5px] text-muted-foreground">
          Your most recent campaigns.
        </p>
        {data.campaigns.length === 0 ? (
          <Empty>No campaigns sent yet.</Empty>
        ) : (
          <div className="space-y-2">
            {data.campaigns.map((c) => (
              <div key={c.id} className="rounded-xl border p-2.5 dark:border-[#222d34]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{c.name}</span>
                  <Badge variant="secondary" className="text-[10px]">
                    {c.total} sent
                  </Badge>
                  {c.failed > 0 && (
                    <Badge
                      variant="secondary"
                      className="bg-red-500/12 text-[10px] text-red-600 dark:text-red-400"
                    >
                      {c.failed} failed
                    </Badge>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-3">
                  <Meter label="Delivered" pct={c.deliveredPct} />
                  <Meter label="Read" pct={c.readPct} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <CostSection costs={data.costs} onSaved={() => load(days)} />

      <WeeklyReportCard weekly={data.weekly} onChanged={() => load(days)} />
    </div>
  );
}

/** #59 — a weekly digest push, using the subscriptions the app already has. */
function WeeklyReportCard({
  weekly,
  onChanged,
}: {
  weekly: Data["weekly"];
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const toggle = async (enabled: boolean) => {
    setBusy(true);
    const res = await fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weeklyReport: enabled }),
    });
    setBusy(false);
    if (res.ok) {
      toast.success(enabled ? "Weekly summary on" : "Weekly summary off");
      onChanged();
    } else toast.error("Could not update");
  };

  return (
    <section className={cn(CARD, "p-4 sm:p-6")}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <CalendarClock className="h-4 w-4 text-muted-foreground" /> Weekly summary
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
            A once-a-week push with last week&apos;s conversations, volume and median first reply —
            to every device that enabled notifications.
            {weekly.lastSentAt && ` Last sent ${new Date(weekly.lastSentAt).toLocaleDateString()}.`}
          </p>
        </div>
        <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 dark:border-[#222d34]">
          <span
            className={cn(
              "text-[13px] font-medium",
              weekly.enabled ? "text-[#008069] dark:text-[#25d366]" : "text-muted-foreground",
            )}
          >
            {weekly.enabled ? "On" : "Off"}
          </span>
          <Switch
            checked={weekly.enabled}
            disabled={busy}
            onCheckedChange={(v) => toggle(!!v)}
            className="data-checked:bg-[#00a884]"
          />
        </label>
      </div>
    </section>
  );
}

function Tile({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className={cn(CARD, "p-3.5")}>
      <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground">
        {icon} {label}
      </span>
      <p className="mt-1 text-[22px] font-semibold leading-tight tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Meter({ label, pct }: { label: string; pct: number }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-center justify-between text-[10.5px] text-muted-foreground">
        {label}
        <span className="font-semibold tabular-nums text-foreground">{pct}%</span>
      </span>
      <span className="mt-0.5 block h-1.5 w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/10">
        <span className="block h-full rounded-full bg-[#00a884]" style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed py-6 text-center text-[12.5px] text-muted-foreground dark:border-white/15">
      {children}
    </p>
  );
}

/** #58 — conversation counts are ours; the per-conversation rate is the shop's. */
function CostSection({ costs, onSaved }: { costs: Data["costs"]; onSaved: () => void }) {
  const [currency, setCurrency] = React.useState(costs.settings.currency);
  const [rates, setRates] = React.useState<Record<string, string>>(
    Object.fromEntries(CATEGORIES.map((c) => [c, String(costs.settings.rates[c] ?? 0)])),
  );
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    const res = await fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currency,
        rates: Object.fromEntries(CATEGORIES.map((c) => [c, parseFloat(rates[c]) || 0])),
      }),
    });
    setSaving(false);
    if (res.ok) {
      toast.success("Rates saved");
      onSaved();
    } else toast.error("Could not save rates");
  };

  const latest = costs.months[costs.months.length - 1];

  return (
    <section className={cn(CARD, "p-4 sm:p-6")}>
      <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
        <Wallet className="h-4 w-4 text-muted-foreground" /> Conversation costs
      </h2>
      <p className="mt-0.5 mb-3 text-[12.5px] leading-relaxed text-muted-foreground">
        Meta bills per 24-hour <b>conversation</b>, not per message. We count the conversations Meta
        reported; enter your own per-conversation rates — they vary by country, so we deliberately
        don&apos;t guess them.
      </p>

      {costs.months.length === 0 ? (
        <Empty>
          No billable conversations recorded yet. This fills in as Meta reports them on outbound
          messages.
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-125 text-[12.5px]">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1.5 pr-3 font-medium">Month</th>
                {CATEGORIES.map((c) => (
                  <th key={c} className="py-1.5 pr-3 text-right font-medium capitalize">
                    {c}
                  </th>
                ))}
                <th className="py-1.5 pr-3 text-right font-medium">Total</th>
                <th className="py-1.5 text-right font-medium">Estimated</th>
              </tr>
            </thead>
            <tbody>
              {costs.months.map((m) => (
                <tr key={m.month} className="border-t dark:border-[#222d34]">
                  <td className="py-1.5 pr-3 font-medium">{m.month}</td>
                  {CATEGORIES.map((c) => (
                    <td key={c} className="py-1.5 pr-3 text-right tabular-nums">
                      {m.byCategory[c] || 0}
                    </td>
                  ))}
                  <td className="py-1.5 pr-3 text-right font-semibold tabular-nums">{m.total}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {m.estimated > 0 ? `${currency} ${m.estimated.toLocaleString()}` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {latest && latest.estimated > 0 && (
        <p className="mt-2 text-[12px] text-muted-foreground">
          Estimated spend this month:{" "}
          <b className="text-foreground">
            {currency} {latest.estimated.toLocaleString()}
          </b>{" "}
          across {latest.total} conversations.
        </p>
      )}

      <Separator className="my-4" />

      <p className="mb-2 text-[12.5px] font-medium">Your per-conversation rates</p>
      <div className="grid gap-2.5 sm:grid-cols-5">
        <div>
          <Label className="mb-1 block text-[11.5px] text-muted-foreground">Currency</Label>
          <Input
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            maxLength={8}
            className={cn(FIELD, "h-10")}
          />
        </div>
        {CATEGORIES.map((c) => (
          <div key={c}>
            <Label className="mb-1 block text-[11.5px] capitalize text-muted-foreground">{c}</Label>
            <Input
              value={rates[c]}
              onChange={(e) =>
                setRates((r) => ({ ...r, [c]: e.target.value.replace(/[^\d.]/g, "") }))
              }
              inputMode="decimal"
              placeholder="0.00"
              className={cn(FIELD, "h-10 text-right tabular-nums")}
            />
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
        Find yours in WhatsApp Manager → Billing, or Meta&apos;s per-country pricing list.
      </p>

      <Button onClick={save} disabled={saving} className={cn(PRIMARY_BTN, "mt-3 gap-1.5")}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Save
        rates
      </Button>
    </section>
  );
}
