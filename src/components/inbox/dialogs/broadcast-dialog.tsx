"use client";

// Broadcast composer + live campaign progress.
// Audience: everyone / a label / pasted numbers (#20). Timing: now or
// scheduled (#19). Running list shows progress, a failure report with retry
// (#22), and paused-for-quality campaigns can be resumed (#23).
import * as React from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import {
  Loader2,
  Megaphone,
  CalendarClock,
  ChevronDown,
  AlarmClock,
  RotateCcw,
  PauseCircle,
  FileWarning,
} from "lucide-react";
import { TimePartSelect, HOURS, MINUTES, combineDayTime } from "@/components/inbox/time-select";
import { renderTemplatePreview } from "@/lib/template-preview";
import type { MetaTpl, Campaign, Label } from "@/components/inbox/types";

type FailedRow = { phone: string; error: string };

/** Human countdown to a scheduled fire time ("in 2h 15m"). */
function remaining(iso: string): string {
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms) || ms <= 30_000) return "any moment now";
  const m = Math.round(ms / 60_000);
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `in ${h}h ${m % 60}m`;
  return `in ${Math.floor(h / 24)}d ${h % 24}h`;
}

export function BroadcastDialog({
  open,
  onOpenChange,
  tplErr,
  tpls,
  selTpl,
  onPickTemplate,
  varMode,
  onVarMode,
  varText,
  onVarText,
  recMode,
  onRecMode,
  recText,
  onRecText,
  recLabel,
  onRecLabel,
  labels,
  schedOn,
  onSchedOn,
  schedDay,
  onSchedDay,
  schedTime,
  onSchedTime,
  contactCount,
  sending,
  onSend,
  campaigns,
  onCancelCampaign,
  onRetryCampaign,
  onReschedule,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tplErr: string;
  tpls: MetaTpl[] | null;
  selTpl: MetaTpl | null;
  onPickTemplate: (name: string) => void;
  varMode: "none" | "name" | "custom" | "attribute";
  onVarMode: (m: "name" | "custom" | "attribute") => void;
  varText: string;
  onVarText: (v: string) => void;
  recMode: "all" | "custom" | "label";
  onRecMode: (m: "all" | "custom" | "label") => void;
  recText: string;
  onRecText: (v: string) => void;
  recLabel: string;
  onRecLabel: (id: string) => void;
  labels: Label[];
  schedOn: boolean;
  onSchedOn: (v: boolean) => void;
  schedDay: Date | undefined;
  onSchedDay: (d: Date | undefined) => void;
  schedTime: string;
  onSchedTime: (t: string) => void;
  contactCount: number;
  sending: boolean;
  onSend: () => void;
  campaigns: Campaign[];
  onCancelCampaign: (id: string) => void;
  onRetryCampaign: (id: string) => void;
  onReschedule: (id: string, iso: string) => void;
}) {
  // Inline reschedule editor for one scheduled campaign (#19).
  const [resched, setResched] = React.useState<{
    id: string;
    day: Date | undefined;
    time: string;
  } | null>(null);
  // Lazy per-campaign failure report (#22).
  const [reportId, setReportId] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<{ failed: FailedRow[]; pausedReason: string } | null>(
    null,
  );
  const openReport = async (id: string) => {
    if (reportId === id) {
      setReportId(null);
      return;
    }
    setReportId(id);
    setReport(null);
    try {
      const res = await fetch(`/api/campaigns/${id}`);
      if (res.ok) setReport(await res.json());
      else toast.error("Could not load the report");
    } catch {
      toast.error("Could not load the report");
    }
  };
  React.useEffect(() => {
    if (!open) {
      setReportId(null);
      setReport(null);
      setResched(null);
    }
  }, [open]);

  const schedWhen = schedDay ? combineDayTime(schedDay, schedTime) : null;
  const schedValid = !schedOn || (!!schedWhen && schedWhen.getTime() > Date.now() + 30_000);
  const pill = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-xs font-medium transition ${active ? "bg-[#00a884]/15 text-[#008069] dark:bg-[#0a332c] dark:text-[#25d366]" : "bg-[#f0f2f5] text-muted-foreground dark:bg-[#202c33]"}`;
  const selectBtn =
    "flex h-9 w-full items-center justify-between gap-2 rounded-lg border bg-background px-3 text-sm outline-none transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-[#00a884]/30 dark:border-[#222d34] dark:bg-[#202c33]";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>📢 Broadcast</DialogTitle>
          <DialogDescription>
            Send an approved template to many customers at once. Blocked & unsubscribed contacts are
            excluded automatically (customers can reply STOP / START).
          </DialogDescription>
        </DialogHeader>

        {tplErr === "missing_waba" ? (
          <div className="rounded-xl border border-amber-300/50 bg-amber-50 p-3 text-sm dark:border-amber-500/30 dark:bg-amber-950/30">
            <p className="font-medium">One-time setup needed</p>
            <p className="mt-1 text-muted-foreground">
              Add your <b>WhatsApp Business Account ID</b> as the{" "}
              <code className="rounded bg-black/10 px-1">WABA_ID</code> env variable (Vercel →
              Settings → Environment Variables), then redeploy. Find it in the Meta dashboard →
              WhatsApp → API Setup.
            </p>
          </div>
        ) : tplErr ? (
          <p className="text-sm text-red-500">{tplErr}</p>
        ) : !tpls ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Loading templates…</p>
        ) : tpls.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No approved templates yet. Create one in Meta → WhatsApp → Message templates.
          </p>
        ) : (
          <div className="space-y-3">
            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Template</p>
              <DropdownMenu>
                <DropdownMenuTrigger className={selectBtn}>
                  <span className="min-w-0 truncate text-left">
                    {selTpl ? (
                      <>
                        <span className="font-medium">{selTpl.name}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {selTpl.language} · {selTpl.category.toLowerCase()}
                        </span>
                      </>
                    ) : (
                      "Pick a template"
                    )}
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  className="max-h-64 w-(--anchor-width) min-w-[280px] overflow-y-auto"
                >
                  <DropdownMenuRadioGroup
                    value={selTpl?.name || ""}
                    onValueChange={(v) => {
                      if (v) onPickTemplate(v);
                    }}
                  >
                    {tpls.map((t) => (
                      <DropdownMenuRadioItem key={t.name + t.language} value={t.name}>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{t.name}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {t.language} · {t.category.toLowerCase()}
                            {t.varCount > 0
                              ? ` · ${t.varCount} variable${t.varCount === 1 ? "" : "s"}`
                              : ""}
                          </span>
                        </span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              {selTpl?.body && !selTpl.varCount && (
                <p className="mt-1.5 rounded-lg bg-[#f0f2f5] p-2 text-xs text-muted-foreground dark:bg-[#202c33]">
                  {selTpl.body}
                </p>
              )}
            </div>

            {selTpl && selTpl.varCount > 0 && (
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">Variable {"{{1}}"}</p>
                <div className="flex gap-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger className={`${selectBtn} w-[170px] shrink-0`}>
                      <span className="truncate">
                        {varMode === "custom"
                          ? "Custom text"
                          : varMode === "attribute"
                            ? "Contact attribute"
                            : "Customer name"}
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="min-w-[180px]">
                      <DropdownMenuRadioGroup
                        value={varMode}
                        onValueChange={(v) => {
                          if (v) onVarMode(v as "name" | "custom" | "attribute");
                        }}
                      >
                        <DropdownMenuRadioItem value="name">Customer name</DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="custom">Custom text</DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="attribute">
                          Contact attribute
                        </DropdownMenuRadioItem>
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {varMode === "custom" && (
                    <Input
                      placeholder="Value for {{1}}"
                      value={varText}
                      onChange={(e) => onVarText(e.target.value)}
                      className="h-9"
                    />
                  )}
                  {varMode === "attribute" && (
                    <Input
                      placeholder="Attribute name, e.g. city"
                      value={varText}
                      onChange={(e) => onVarText(e.target.value)}
                      className="h-9"
                    />
                  )}
                </div>
                {varMode === "attribute" && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Each contact gets their own value (set in the contact profile). Contacts without
                    it receive “there”.
                  </p>
                )}
                {/* live variable preview (#39) — what recipients will actually read */}
                {selTpl?.body && (
                  <div className="mt-2 rounded-lg bg-[#f0f2f5] p-2 dark:bg-[#202c33]">
                    <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Preview
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {renderTemplatePreview(selTpl.body, [
                        varMode === "custom"
                          ? varText || ""
                          : varMode === "attribute"
                            ? `[${varText || "attribute"}]`
                            : "Customer",
                      ])}
                    </p>
                    {varMode !== "custom" && (
                      <p className="mt-1 text-[10px] text-muted-foreground/70">
                        Illustrative — the real value differs per contact.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* audience (#20) */}
            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Recipients</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => onRecMode("all")} className={pill(recMode === "all")}>
                  All contacts (~{contactCount})
                </button>
                <button
                  onClick={() => onRecMode("label")}
                  className={pill(recMode === "label")}
                  disabled={labels.length === 0}
                >
                  By label
                </button>
                <button onClick={() => onRecMode("custom")} className={pill(recMode === "custom")}>
                  Paste numbers
                </button>
              </div>
              {recMode === "label" && (
                <DropdownMenu>
                  <DropdownMenuTrigger className="mt-2 flex h-9 w-full items-center justify-between gap-2 rounded-lg border bg-background px-3 text-sm outline-none transition hover:bg-muted dark:border-[#222d34]">
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      {recLabel ? (
                        <>
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: labels.find((l) => l.id === recLabel)?.color }}
                          />
                          {labels.find((l) => l.id === recLabel)?.name ?? "Pick a label"}
                        </>
                      ) : (
                        "Pick a label"
                      )}
                    </span>
                    <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="min-w-[220px]">
                    <DropdownMenuRadioGroup
                      value={recLabel}
                      onValueChange={(v) => onRecLabel(v ?? "")}
                    >
                      {labels.map((l) => (
                        <DropdownMenuRadioItem key={l.id} value={l.id}>
                          <span
                            className="mr-1 h-2 w-2 rounded-full"
                            style={{ background: l.color }}
                          />{" "}
                          {l.name}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              {recMode === "custom" && (
                <Textarea
                  placeholder={"9779812345678, 9779898989898\none per line or comma-separated"}
                  value={recText}
                  onChange={(e) => onRecText(e.target.value)}
                  rows={3}
                  className="mt-2 resize-none focus-visible:ring-[#00a884]/30 dark:border-[#222d34] dark:bg-[#202c33]"
                />
              )}
            </div>

            {/* timing (#19) */}
            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">When</p>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => onSchedOn(false)} className={pill(!schedOn)}>
                  Send now
                </button>
                <button
                  onClick={() => {
                    onSchedOn(true);
                    if (!schedDay) onSchedDay(new Date(Date.now() + 24 * 3600_000));
                  }}
                  className={pill(schedOn)}
                >
                  Schedule…
                </button>
              </div>
              {schedOn && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Popover>
                    <PopoverTrigger
                      render={
                        <Button
                          variant="outline"
                          className="h-9 justify-start gap-2 rounded-lg font-normal"
                        />
                      }
                    >
                      <CalendarClock className="h-4 w-4 text-muted-foreground" />
                      {schedDay
                        ? schedDay.toLocaleDateString([], {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                          })
                        : "Pick a day"}
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={schedDay}
                        onSelect={onSchedDay}
                        disabled={{ before: new Date() }}
                        autoFocus
                      />
                    </PopoverContent>
                  </Popover>
                  <div className="flex items-center gap-1.5">
                    <TimePartSelect
                      value={schedTime.split(":")[0] || "09"}
                      options={HOURS}
                      onChange={(h) => onSchedTime(`${h}:${schedTime.split(":")[1] || "00"}`)}
                    />
                    <span className="text-sm font-semibold text-muted-foreground">:</span>
                    <TimePartSelect
                      value={schedTime.split(":")[1] || "00"}
                      options={MINUTES}
                      onChange={(m) => onSchedTime(`${schedTime.split(":")[0] || "09"}:${m}`)}
                    />
                  </div>
                  {schedWhen && (
                    <p
                      className={`w-full text-[11px] font-medium ${schedValid ? "text-[#008069] dark:text-[#25d366]" : "text-red-500"}`}
                    >
                      {schedValid
                        ? `Fires ${schedWhen.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} — needs the app open somewhere at that time.`
                        : "Pick a time in the future."}
                    </p>
                  )}
                </div>
              )}
            </div>

            <Button
              onClick={onSend}
              disabled={
                sending ||
                !selTpl ||
                !schedValid ||
                (recMode === "custom" && !recText.trim()) ||
                (recMode === "label" && !recLabel)
              }
              className="w-full gap-2 bg-[#00a884] hover:bg-[#008f72]"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : schedOn ? (
                <AlarmClock className="h-4 w-4" />
              ) : (
                <Megaphone className="h-4 w-4" />
              )}
              {schedOn ? "Schedule campaign" : "Start campaign"}
            </Button>
          </div>
        )}

        {campaigns.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Campaigns</p>
            <div className="max-h-56 space-y-2 overflow-y-auto">
              {campaigns.map((c) => {
                const done = c.total - c.pending;
                return (
                  <div key={c.id} className="rounded-xl border p-2.5 dark:border-[#222d34]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</p>
                      {c.status === "sending" || c.status === "scheduled" ? (
                        <button
                          onClick={() => onCancelCampaign(c.id)}
                          className="shrink-0 text-xs text-red-500 hover:underline"
                        >
                          Cancel
                        </button>
                      ) : (
                        <span className="shrink-0 text-xs capitalize text-muted-foreground">
                          {c.status}
                        </span>
                      )}
                    </div>
                    {c.status === "scheduled" ? (
                      <>
                        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium text-[#008069] dark:text-[#25d366]">
                          <AlarmClock className="h-3 w-3 shrink-0" />
                          {c.scheduledAt
                            ? new Date(c.scheduledAt).toLocaleString([], {
                                weekday: "short",
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "soon"}
                          {c.scheduledAt && (
                            <span className="rounded-full bg-[#00a884]/12 px-1.5 py-px">
                              {remaining(c.scheduledAt)}
                            </span>
                          )}
                          <span className="text-muted-foreground">
                            · {c.total} recipient{c.total === 1 ? "" : "s"}
                          </span>
                        </p>
                        <div className="mt-1.5 flex items-center gap-3">
                          <button
                            onClick={() =>
                              setResched(
                                resched?.id === c.id
                                  ? null
                                  : {
                                      id: c.id,
                                      day: c.scheduledAt ? new Date(c.scheduledAt) : undefined,
                                      time: c.scheduledAt
                                        ? `${String(new Date(c.scheduledAt).getHours()).padStart(2, "0")}:${String(new Date(c.scheduledAt).getMinutes()).padStart(2, "0")}`
                                        : "09:00",
                                    },
                              )
                            }
                            className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                          >
                            <CalendarClock className="h-3 w-3" />{" "}
                            {resched?.id === c.id ? "Close" : "Change time"}
                          </button>
                          <button
                            onClick={() => onReschedule(c.id, new Date().toISOString())}
                            className="flex items-center gap-1 text-[11px] font-medium text-[#008069] hover:underline dark:text-[#25d366]"
                          >
                            <Megaphone className="h-3 w-3" /> Send now
                          </button>
                        </div>
                        {resched?.id === c.id && (
                          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-black/3 p-2 dark:bg-white/5">
                            <Popover>
                              <PopoverTrigger
                                render={
                                  <Button
                                    variant="outline"
                                    className="h-8 justify-start gap-1.5 rounded-lg text-xs font-normal"
                                  />
                                }
                              >
                                <CalendarClock className="h-3.5 w-3.5 text-muted-foreground" />
                                {resched.day
                                  ? resched.day.toLocaleDateString([], {
                                      weekday: "short",
                                      month: "short",
                                      day: "numeric",
                                    })
                                  : "Pick a day"}
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                  mode="single"
                                  selected={resched.day}
                                  onSelect={(d) => setResched((r) => (r ? { ...r, day: d } : r))}
                                  disabled={{ before: new Date() }}
                                  autoFocus
                                />
                              </PopoverContent>
                            </Popover>
                            <div className="flex items-center gap-1">
                              <TimePartSelect
                                value={resched.time.split(":")[0] || "09"}
                                options={HOURS}
                                onChange={(h) =>
                                  setResched((r) =>
                                    r ? { ...r, time: `${h}:${r.time.split(":")[1] || "00"}` } : r,
                                  )
                                }
                              />
                              <span className="text-xs font-semibold text-muted-foreground">:</span>
                              <TimePartSelect
                                value={resched.time.split(":")[1] || "00"}
                                options={MINUTES}
                                onChange={(m) =>
                                  setResched((r) =>
                                    r ? { ...r, time: `${r.time.split(":")[0] || "09"}:${m}` } : r,
                                  )
                                }
                              />
                            </div>
                            <Button
                              disabled={
                                !resched.day ||
                                combineDayTime(resched.day, resched.time).getTime() <=
                                  Date.now() + 30_000
                              }
                              onClick={() => {
                                if (!resched.day) return;
                                onReschedule(
                                  c.id,
                                  combineDayTime(resched.day, resched.time).toISOString(),
                                );
                                setResched(null);
                              }}
                              className="h-8 gap-1 rounded-lg bg-[#00a884] px-3 text-xs hover:bg-[#008f72]"
                            >
                              <AlarmClock className="h-3.5 w-3.5" /> Save
                            </Button>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                          <div
                            className="h-full rounded-full bg-[#00a884] transition-all"
                            style={{
                              width: `${c.total ? Math.round((done / c.total) * 100) : 0}%`,
                            }}
                          />
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {done}/{c.total} · ✓ {c.sent + c.delivered + c.read} sent · ✓✓{" "}
                          {c.delivered + c.read} delivered ·{" "}
                          <span className="text-[#53bdeb]">✓✓ {c.read} read</span>
                          {c.failed > 0 && (
                            <span className="text-red-500"> · ⚠ {c.failed} failed</span>
                          )}
                        </p>
                      </>
                    )}
                    {/* paused for quality (#23) */}
                    {c.status === "paused" && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        <PauseCircle className="h-3 w-3" /> Paused — repeated failures. Check the
                        report, then Resume.
                      </p>
                    )}
                    {/* report + retry (#22) */}
                    {(c.failed > 0 || c.status === "paused") && (
                      <div className="mt-1.5 flex items-center gap-3">
                        <button
                          onClick={() => openReport(c.id)}
                          className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                        >
                          <FileWarning className="h-3 w-3" />{" "}
                          {reportId === c.id ? "Hide report" : "View report"}
                        </button>
                        {c.status !== "sending" && (
                          <button
                            onClick={() => onRetryCampaign(c.id)}
                            className="flex items-center gap-1 text-[11px] font-medium text-[#008069] hover:underline dark:text-[#25d366]"
                          >
                            <RotateCcw className="h-3 w-3" />{" "}
                            {c.status === "paused" ? "Resume" : "Retry failed"}
                          </button>
                        )}
                      </div>
                    )}
                    {reportId === c.id && (
                      <div className="mt-2 max-h-32 space-y-1 overflow-y-auto rounded-lg bg-black/3 p-2 dark:bg-white/5">
                        {!report ? (
                          <p className="text-center text-[11px] text-muted-foreground">Loading…</p>
                        ) : report.failed.length === 0 ? (
                          <p className="text-center text-[11px] text-muted-foreground">
                            No failures 🎉
                          </p>
                        ) : (
                          report.failed.map((f, i) => (
                            <p key={i} className="flex items-baseline gap-2 text-[11px]">
                              <span className="shrink-0 font-medium tabular-nums">+{f.phone}</span>
                              <span
                                className="min-w-0 flex-1 truncate text-muted-foreground"
                                title={f.error}
                              >
                                {f.error}
                              </span>
                            </p>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
