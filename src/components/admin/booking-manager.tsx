"use client";

// Admin → Booking (#50).
//
// Three tabs, each answering one question, with NO overlap between them:
//   Services  — WHAT you sell (name, duration, price, on/off)
//   Schedule  — WHEN and HOW MANY, for the business default or any one service
//   Messages  — the words customers see
//
// The Schedule tab is the single hours editor in the app. A picker at the top
// chooses whose schedule you're editing: the business default that everything
// inherits, or one service that overrides part of it. That's what keeps hours
// from being defined in two places.
//
// Times are picked from dropdowns rather than typed — free-text "09:00" was the
// main source of silent misconfiguration. Everything is in the business
// timezone (Settings → General).
import * as React from "react";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  Loader2,
  CalendarClock,
  CalendarX2,
  Check,
  MessageSquareText,
  Wrench,
  MessageCircle,
  Copy,
  CalendarOff,
  X,
  ArrowRight,
  Building2,
  Eye,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  AlertTriangle,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { CARD, FIELD, FIELD_TRIGGER, FIELD_ADDON, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

/**
 * Select that shows the option's LABEL once chosen, not the raw value.
 * Base UI's <SelectValue> renders the stored value unless given a formatter —
 * without this every rule would read "30" / "0" / "24" instead of
 * "30 min" / "None" / "24 hours".
 */
function LabelledSelect({
  value,
  onChange,
  options,
  className,
  size,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  className?: string;
  size?: "sm" | "default";
}) {
  const labelFor = (v: unknown) =>
    options.find((o) => o.value === String(v))?.label ?? String(v ?? "");
  return (
    <Select value={value} onValueChange={(v) => onChange(String(v))}>
      {/* FIELD_TRIGGER matches the Inputs beside it. Height needs the same
          VARIANT class shadcn uses (data-[size=default]:h-8) — a plain `h-10`
          loses to the attribute selector. */}
      <SelectTrigger
        size={size}
        className={cn(
          "w-full justify-between",
          FIELD_TRIGGER,
          size === "sm" ? "data-[size=sm]:h-9 px-3 text-[14px]" : "data-[size=default]:h-10",
          className,
        )}
      >
        <SelectValue>{(v) => labelFor(v)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MATCH_LABEL = { contains: "contains", exact: "is exactly", starts: "starts with" } as const;

type ServiceRules = {
  slotMinutes?: number;
  bufferMin?: number;
  capacity?: number;
  leadHours?: number;
  horizonDays?: number;
};
type DayHours = { day: number; closed: boolean; open: string; close: string };
type Service = {
  id: string;
  name: string;
  durationMin: number;
  price: number;
  maxPerDay: number;
  active: boolean;
  useCustomHours: boolean;
  hours: DayHours[];
  rules: ServiceRules;
  followUpFormId: string;
  confirmation: string; // "" = use the business-default wording
};
type Booking = {
  active: boolean;
  trigger: string;
  matchMode: keyof typeof MATCH_LABEL;
  intro: string;
  confirmation: string;
  services: Service[];
  hours: DayHours[];
  slotMinutes: number;
  leadHours: number;
  horizonDays: number;
  reminderHours: number;
  bufferMin: number;
  capacity: number;
  maxPerDay: number;
  blackoutDates: string[];
  currency: string;
  followUpFormId: string;
};
type FormOption = { id: string; name: string; fields: unknown[] };
type Appointment = {
  id: string;
  phone: string;
  serviceName: string;
  startsAt: string;
  durationMin: number;
  status: string;
};

const SHARED_HOURS: DayHours[] = Array.from({ length: 7 }, (_, day) => ({
  day,
  closed: day === 0,
  open: "09:00",
  close: "17:00",
}));

/**
 * A new service seeds its (unused until enabled) own-hours grid from the CURRENT
 * business hours, not a hardcoded default — otherwise switching a Mon–Fri shop's
 * service to "Own hours" would silently start from a Sunday-closed 9–5 week.
 */
const newService = (businessHours?: DayHours[]): Service => ({
  id: "",
  name: "",
  durationMin: 30,
  price: 0,
  maxPerDay: 0,
  active: true,
  useCustomHours: false,
  hours: (businessHours?.length === 7 ? businessHours : SHARED_HOURS).map((h) => ({ ...h })),
  rules: {},
  followUpFormId: "",
  confirmation: "",
});

/** Quarter-hour options for the opening-hours pickers. */
const TIME_OPTIONS = Array.from({ length: 24 * 4 }, (_, i) => {
  const h = Math.floor(i / 4),
    m = (i % 4) * 15;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
});

const DURATIONS = [10, 15, 20, 30, 45, 60, 75, 90, 120, 180, 240];
const SLOT_STEPS = [10, 15, 20, 30, 45, 60, 90, 120];
const BUFFERS = [0, 5, 10, 15, 20, 30, 45, 60];
const LEADS = [0, 1, 2, 3, 6, 12, 24, 48, 72];
const HORIZONS = [1, 3, 7, 14, 21, 30, 60, 90];
const REMINDERS = [0, 1, 2, 3, 6, 12, 24, 48];
const CAPACITIES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20];
const DAILY_CAPS = [0, ...Array.from({ length: 30 }, (_, i) => i + 1)];

const hoursLabel = (n: number) => (n === 0 ? "No reminder" : n === 1 ? "1 hour" : `${n} hours`);
const minsLabel = (n: number) =>
  n === 0 ? "None" : n >= 60 && n % 60 === 0 ? `${n / 60} hr` : `${n} min`;
const capLabel = (n: number) => (n === 0 ? "No limit" : `${n} per day`);
const capacityLabel = (n: number) => (n === 1 ? "1 (one at a time)" : `${n} at once`);

/** "14:30" → "2:30 pm" when the editor is in 12-hour mode. */
function showTime(hhmm: string, use12h: boolean): string {
  if (!use12h) return hhmm;
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Local YYYY-MM-DD (never UTC — a day off is a calendar day, not an instant). */
const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const prettyDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

/** Mirror of the server's resolveForService — what actually applies to a service. */
function resolve(cfg: Booking, s: Service | null) {
  if (!s) {
    return {
      hours: cfg.hours,
      slotMinutes: cfg.slotMinutes,
      bufferMin: cfg.bufferMin,
      capacity: cfg.capacity,
      leadHours: cfg.leadHours,
      horizonDays: cfg.horizonDays,
    };
  }
  const r = s.rules || {};
  return {
    hours: s.useCustomHours && s.hours?.length === 7 ? s.hours : cfg.hours,
    slotMinutes: r.slotMinutes ?? cfg.slotMinutes,
    bufferMin: r.bufferMin ?? cfg.bufferMin,
    capacity: r.capacity ?? cfg.capacity,
    leadHours: r.leadHours ?? cfg.leadHours,
    horizonDays: r.horizonDays ?? cfg.horizonDays,
  };
}

/** One-line summary of a service's schedule, for the Services list. */
function scheduleSummary(cfg: Booking, s: Service): string {
  const r = resolve(cfg, s);
  const openDays = r.hours.filter((h) => !h.closed).length;
  const bits = [
    s.useCustomHours ? `own hours (${openDays} day${openDays === 1 ? "" : "s"})` : "business hours",
    `${minsLabel(r.slotMinutes)} slots`,
  ];
  if (s.maxPerDay > 0) bits.push(`max ${s.maxPerDay}/day`);
  return bits.join(" · ");
}

export function BookingManager() {
  const [cfg, setCfg] = React.useState<Booking | null>(null);
  const [appts, setAppts] = React.useState<Appointment[]>([]);
  const [businessNumber, setBusinessNumber] = React.useState("");
  const [forms, setForms] = React.useState<FormOption[]>([]);
  const [addOpen, setAddOpen] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [use12h, setUse12h] = React.useState(false);
  const [tab, setTab] = React.useState("services");
  // "" = the business default; otherwise the index of the service being edited.
  const [scheduleFor, setScheduleFor] = React.useState("");
  const [messagesFor, setMessagesFor] = React.useState("");

  const load = React.useCallback(async () => {
    const d = await fetch("/api/booking")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (d) {
      setCfg(d.booking);
      setAppts(d.appointments || []);
      setDirty(false);
    }
  }, []);
  React.useEffect(() => {
    load();
    fetch("/api/app-info")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setBusinessNumber(d?.businessNumber || ""))
      .catch(() => {});
    fetch("/api/forms")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setForms(d?.forms || []))
      .catch(() => {});
  }, [load]);

  const set = <K extends keyof Booking>(k: K, v: Booking[K]) => {
    setCfg((c) => (c ? { ...c, [k]: v } : c));
    setDirty(true);
  };

  /** A question set created inline becomes selectable immediately. */
  const addForm = (f: FormOption) => setForms((list) => [...list.filter((x) => x.id !== f.id), f]);

  // Tab switches keep everything in memory, so they're safe — it's LEAVING the
  // page that loses work. Guard that instead of nagging on every tab click.
  React.useEffect(() => {
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  const save = async () => {
    if (!cfg) return;
    // The server drops nameless services, so warn rather than silently losing
    // one the user is still typing.
    const unnamed = cfg.services.findIndex((s) => !s.name.trim());
    if (unnamed >= 0) {
      setTab("services");
      toast.error(`Service ${unnamed + 1} needs a name — it won't be saved without one.`);
      return;
    }
    const names = cfg.services.map((s) => s.name.trim().toLowerCase());
    const dupe = names.findIndex((n, i) => names.indexOf(n) !== i);
    if (dupe >= 0) {
      setTab("services");
      toast.error(
        `Two services are both called “${cfg.services[dupe].name}” — customers couldn't tell them apart.`,
      );
      return;
    }
    setSaving(true);
    const res = await fetch("/api/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cfg),
    });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.ok) {
      setCfg(d.booking);
      setDirty(false);
      toast.success("Booking saved");
    } else toast.error(d.error || "Could not save");
  };

  const setStatus = async (id: string, status: "cancelled" | "completed") => {
    const res = await fetch("/api/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set-status", appointmentId: id, status }),
    });
    if (res.ok) {
      toast.success(status === "cancelled" ? "Appointment cancelled" : "Marked complete");
      load();
    } else toast.error("Could not update");
  };

  if (!cfg) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const activeServices = cfg.services.filter((s) => s.name.trim() && s.active).length;
  const openDays = cfg.hours.filter((h) => !h.closed).length;
  const isLive = cfg.active && activeServices > 0 && openDays > 0 && !!cfg.trigger.trim();

  /** Jump from a service card straight into its schedule. */
  const editSchedule = (index: number) => {
    setScheduleFor(String(index));
    setTab("schedule");
  };

  return (
    <div className="space-y-4 pb-24">
      <SetupStatus
        live={isLive}
        trigger={cfg.trigger}
        businessNumber={businessNumber}
        steps={[
          {
            done: activeServices > 0,
            label: "Add a service",
            hint: "Services tab — a name and how long it takes.",
          },
          {
            done: openDays > 0,
            label: "Open at least one day",
            hint: "Schedule tab → Business hours.",
          },
          {
            done: !!cfg.trigger.trim(),
            label: "Set the trigger word",
            hint: "Messages tab — what customers send to start.",
          },
          { done: cfg.active, label: "Switch booking on", hint: "The On/Off toggle below." },
        ]}
      />

      <UpcomingList
        appts={appts}
        onStatus={setStatus}
        onAdd={() => setAddOpen(true)}
        canAdd={cfg.services.length > 0}
      />

      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Discard changes?</DialogTitle>
            <DialogDescription>
              Everything you&apos;ve edited since the last save will be reverted — across all tabs.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiscardOpen(false)}>
              Keep editing
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setDiscardOpen(false);
                load();
              }}
            >
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {addOpen && (
        <AddAppointmentDialog
          cfg={cfg}
          onClose={() => setAddOpen(false)}
          onCreated={() => {
            setAddOpen(false);
            load();
          }}
        />
      )}

      <section className={cn(CARD, "p-4 sm:p-6")}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold tracking-tight">Booking setup</h2>
            <p className="text-[12.5px] text-muted-foreground">
              All times use the timezone from Settings → General.
            </p>
          </div>
          <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 dark:border-[#222d34]">
            <span
              className={cn(
                "text-[13px] font-medium",
                cfg.active ? "text-[#008069] dark:text-[#25d366]" : "text-muted-foreground",
              )}
            >
              {cfg.active ? "On" : "Off"}
            </span>
            <Switch
              checked={cfg.active}
              onCheckedChange={(v) => set("active", !!v)}
              className="data-checked:bg-[#00a884]"
            />
          </label>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1">
            <TabsTrigger value="services" className="gap-1.5">
              <Wrench className="h-3.5 w-3.5" /> Services
            </TabsTrigger>
            <TabsTrigger value="schedule" className="gap-1.5">
              <CalendarClock className="h-3.5 w-3.5" /> Schedule
            </TabsTrigger>
            <TabsTrigger value="messages" className="gap-1.5">
              <MessageCircle className="h-3.5 w-3.5" /> Messages
            </TabsTrigger>
            <TabsTrigger value="preview" className="gap-1.5">
              <Eye className="h-3.5 w-3.5" /> Preview
            </TabsTrigger>
          </TabsList>

          <TabsContent value="services" className="pt-4">
            <ServicesTab cfg={cfg} set={set} onEditSchedule={editSchedule} />
          </TabsContent>
          <TabsContent value="schedule" className="pt-4">
            <ScheduleTab
              cfg={cfg}
              set={set}
              use12h={use12h}
              setUse12h={setUse12h}
              target={scheduleFor}
              setTarget={setScheduleFor}
            />
          </TabsContent>
          <TabsContent value="messages" className="pt-4">
            <MessagesTab
              cfg={cfg}
              set={set}
              target={messagesFor}
              setTarget={setMessagesFor}
              forms={forms}
              onFormCreated={addForm}
            />
          </TabsContent>
          <TabsContent value="preview" className="pt-4">
            <ConversationPreview cfg={cfg} />
          </TabsContent>
        </Tabs>
      </section>

      {/* Save bar — sticky so it's reachable from any tab */}
      <div className="sticky bottom-0 -mx-1 rounded-t-xl border-t bg-white/95 px-4 py-3 backdrop-blur dark:border-[#222d34] dark:bg-[#111b21]/95">
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-[12.5px] text-muted-foreground">
            {dirty ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-500">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Unsaved changes
              </span>
            ) : isLive ? (
              "Booking is live."
            ) : (
              "Not live yet — see the checklist above."
            )}
          </p>
          {dirty && (
            <Button
              variant="outline"
              onClick={() => setDiscardOpen(true)}
              disabled={saving}
              className="h-10 shrink-0"
            >
              Discard
            </Button>
          )}
          <Button
            onClick={save}
            disabled={saving || !dirty}
            className={cn(PRIMARY_BTN, "h-10 shrink-0 gap-1.5 disabled:opacity-50")}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {dirty ? "Save booking" : "Saved"}
          </Button>
        </div>
      </div>
    </div>
  );
}

type SetFn = <K extends keyof Booking>(k: K, v: Booking[K]) => void;

// ---------------------------------------------------------------------------
// Services — WHAT you sell. No hours or timing rules live here.
// ---------------------------------------------------------------------------

function ServicesTab({
  cfg,
  set,
  onEditSchedule,
}: {
  cfg: Booking;
  set: SetFn;
  onEditSchedule: (index: number) => void;
}) {
  // Accordion: one service open at a time keeps a long catalogue readable.
  const [openIdx, setOpenIdx] = React.useState<number | null>(cfg.services.length === 1 ? 0 : null);

  const setService = (i: number, patch: Partial<Service>) =>
    set(
      "services",
      cfg.services.map((s, j) => (j === i ? { ...s, ...patch } : s)),
    );

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= cfg.services.length) return;
    const next = [...cfg.services];
    [next[i], next[j]] = [next[j], next[i]];
    set("services", next);
    setOpenIdx(openIdx === i ? j : openIdx === j ? i : openIdx);
  };

  const add = () => {
    set("services", [...cfg.services, newService(cfg.hours)]);
    setOpenIdx(cfg.services.length); // open the one just added
  };

  const names = cfg.services.map((s) => s.name.trim().toLowerCase());

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start gap-2">
        <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-muted-foreground">
          What customers can book, in the order they&apos;ll see it. <b>When</b> each one is
          bookable lives on the Schedule tab.
        </p>
        <Badge variant="secondary" className="shrink-0">
          {cfg.services.filter((s) => s.active).length} active
        </Badge>
      </div>

      {cfg.services.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed py-10 text-center dark:border-white/15">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00a884]/10">
            <Wrench className="h-5 w-5 text-[#00a884]" />
          </span>
          <p className="text-[13.5px] font-medium">No services yet</p>
          <p className="max-w-xs text-[12px] leading-relaxed text-muted-foreground">
            Booking stays off until you add one. Start with the thing customers ask for most.
          </p>
          <Button onClick={add} className={cn(PRIMARY_BTN, "mt-1 h-9 gap-1.5 px-4 text-[13px]")}>
            <Plus className="h-4 w-4" /> Add your first service
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {cfg.services.map((s, i) => {
            const isOpen = openIdx === i;
            const unnamed = !s.name.trim();
            const dupe = !unnamed && names.indexOf(s.name.trim().toLowerCase()) !== i;
            const custom = s.useCustomHours || Object.keys(s.rules || {}).length > 0;

            return (
              <div
                key={i}
                className={cn(
                  "overflow-hidden rounded-xl border transition dark:border-[#222d34]",
                  isOpen && "border-[#00a884]/40 shadow-sm",
                  !s.active && "opacity-70",
                  (unnamed || dupe) && "border-amber-500/50",
                )}
              >
                {/* summary row — always visible */}
                <div className="flex items-center gap-2 p-2.5">
                  <span className="flex shrink-0 flex-col">
                    <button
                      onClick={() => move(i, -1)}
                      disabled={i === 0}
                      aria-label="Move up"
                      className="rounded p-0.5 text-muted-foreground transition hover:text-foreground disabled:opacity-25"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => move(i, 1)}
                      disabled={i === cfg.services.length - 1}
                      aria-label="Move down"
                      className="rounded p-0.5 text-muted-foreground transition hover:text-foreground disabled:opacity-25"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </span>

                  <button
                    onClick={() => setOpenIdx(isOpen ? null : i)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[12px] font-semibold",
                        s.active
                          ? "bg-[#00a884]/12 text-[#008069] dark:text-[#25d366]"
                          : "bg-black/6 text-muted-foreground dark:bg-white/10",
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">
                        {s.name.trim() || (
                          <span className="text-muted-foreground italic">Untitled service</span>
                        )}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1">
                        <Chip>{minsLabel(s.durationMin)}</Chip>
                        <Chip>
                          {s.price > 0
                            ? `${cfg.currency} ${s.price.toLocaleString("en-IN")}`
                            : "Free"}
                        </Chip>
                        {s.maxPerDay > 0 && <Chip>max {s.maxPerDay}/day</Chip>}
                        {custom && <Chip accent>custom schedule</Chip>}
                        {!s.active && <Chip>hidden</Chip>}
                      </span>
                    </span>
                  </button>

                  <label className="flex shrink-0 cursor-pointer items-center gap-1.5">
                    <Switch
                      checked={s.active}
                      onCheckedChange={(v) => setService(i, { active: !!v })}
                      size="sm"
                      className="data-checked:bg-[#00a884]"
                    />
                  </label>
                  <button
                    onClick={() => {
                      set(
                        "services",
                        cfg.services.filter((_, j) => j !== i),
                      );
                      setOpenIdx(null);
                    }}
                    aria-label="Remove service"
                    className="shrink-0 rounded-full p-1.5 text-muted-foreground transition hover:bg-red-500/10 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setOpenIdx(isOpen ? null : i)}
                    aria-label={isOpen ? "Collapse" : "Expand"}
                    className="shrink-0 rounded-full p-1.5 text-muted-foreground transition hover:text-foreground"
                  >
                    <ChevronDown
                      className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")}
                    />
                  </button>
                </div>

                {(unnamed || dupe) && (
                  <p className="flex items-start gap-1.5 border-t border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-700 dark:text-amber-500">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {unnamed
                      ? "Give it a name — a service without one can't be saved."
                      : "Another service has this name. Customers won't be able to tell them apart."}
                  </p>
                )}

                {/* editor */}
                {isOpen && (
                  <div className="space-y-3 border-t bg-black/2 p-3 dark:border-[#222d34] dark:bg-white/2">
                    <div>
                      <Label className="mb-1 block text-[11.5px] text-muted-foreground">
                        Service name
                      </Label>
                      <Input
                        value={s.name}
                        onChange={(e) => setService(i, { name: e.target.value })}
                        placeholder="Consultation"
                        maxLength={60}
                        autoFocus={unnamed}
                        className={cn(FIELD, "h-10")}
                      />
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Shown as the button customers tap.
                      </p>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div>
                        <Label className="mb-1 block text-[11.5px] text-muted-foreground">
                          How long it takes
                        </Label>
                        <LabelledSelect
                          className="h-10"
                          value={String(s.durationMin)}
                          onChange={(v) => setService(i, { durationMin: parseInt(v, 10) || 30 })}
                          options={DURATIONS.map((d) => ({
                            value: String(d),
                            label: minsLabel(d),
                          }))}
                        />
                      </div>
                      <div>
                        <Label className="mb-1 block text-[11.5px] text-muted-foreground">
                          Price <span className="opacity-60">(optional)</span>
                        </Label>
                        {/* Currency reads as part of the control, not text
                            floating over it — focus lights the whole thing. */}
                        <div
                          className={cn(
                            FIELD,
                            "flex h-10 items-center overflow-hidden border p-0",
                            "focus-within:border-[#00a884] focus-within:ring-3 focus-within:ring-[#00a884]/25",
                          )}
                        >
                          <span className={FIELD_ADDON}>{cfg.currency}</span>
                          <Input
                            value={s.price ? String(s.price) : ""}
                            onChange={(e) =>
                              setService(i, {
                                price: parseFloat(e.target.value.replace(/[^\d.]/g, "")) || 0,
                              })
                            }
                            inputMode="decimal"
                            placeholder="0"
                            className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-3.5 text-[15px] tabular-nums focus-visible:ring-0 dark:bg-transparent"
                          />
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {s.price > 0
                            ? "Shown next to the service."
                            : "Leave empty to show no price."}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => onEditSchedule(i)}
                      className="flex w-full items-center gap-2 rounded-lg border bg-background px-3 py-2.5 text-left transition hover:border-[#00a884]/60 dark:border-[#222d34] dark:bg-[#202c33]"
                    >
                      <CalendarClock className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-medium">
                          Schedule &amp; details
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {scheduleSummary(cfg, s)}
                        </span>
                      </span>
                      {custom && (
                        <Badge variant="secondary" className="shrink-0 text-[10px]">
                          Custom
                        </Badge>
                      )}
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {cfg.services.length > 0 && (
        <Button variant="outline" onClick={add} className="w-full gap-1.5">
          <Plus className="h-4 w-4" /> Add service
        </Button>
      )}
    </div>
  );
}

function Chip({ children, accent }: { children: React.ReactNode; accent?: boolean }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-[10.5px] font-medium",
        accent
          ? "bg-[#00a884]/12 text-[#008069] dark:text-[#25d366]"
          : "bg-black/6 text-muted-foreground dark:bg-white/10",
      )}
    >
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Schedule — WHEN and HOW MANY. The only hours editor in the app.
// ---------------------------------------------------------------------------

function ScheduleTab({
  cfg,
  set,
  use12h,
  setUse12h,
  target,
  setTarget,
}: {
  cfg: Booking;
  set: SetFn;
  use12h: boolean;
  setUse12h: (v: boolean) => void;
  target: string;
  setTarget: (v: string) => void;
}) {
  const index = target === "" ? -1 : parseInt(target, 10);
  const service = index >= 0 ? (cfg.services[index] ?? null) : null;
  // A deleted service leaves a dangling index — fall back to the business view.
  React.useEffect(() => {
    if (index >= 0 && !cfg.services[index]) setTarget("");
  }, [index, cfg.services, setTarget]);

  const timeOptions = React.useMemo(
    () => TIME_OPTIONS.map((t) => ({ value: t, label: showTime(t, use12h) })),
    [use12h],
  );

  const setService = (patch: Partial<Service>) =>
    set(
      "services",
      cfg.services.map((s, j) => (j === index ? { ...s, ...patch } : s)),
    );

  const applied = resolve(cfg, service);

  return (
    <div className="space-y-4">
      {/* Whose schedule am I editing? */}
      <div className="rounded-xl border bg-black/2 p-3 dark:border-[#222d34] dark:bg-white/2">
        <Label className="mb-1.5 block text-[12.5px] font-medium">Editing the schedule for</Label>
        <div className="flex flex-wrap items-center gap-2">
          <LabelledSelect
            className="h-10 min-w-0 flex-1 sm:max-w-xs"
            value={target}
            onChange={setTarget}
            options={[
              { value: "", label: "🏢 Business default (all services)" },
              ...cfg.services.map((s, i) => ({
                value: String(i),
                label: `${s.name.trim() || `Service ${i + 1}`}${s.useCustomHours || Object.keys(s.rules || {}).length ? " — custom" : " — inherits"}`,
              })),
            ]}
          />
          <div className="flex shrink-0 items-center gap-1 rounded-lg bg-black/5 p-0.5 dark:bg-white/10">
            {[
              { on: false, label: "24h" },
              { on: true, label: "12h" },
            ].map((o) => (
              <button
                key={o.label}
                onClick={() => setUse12h(o.on)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[12px] font-medium transition",
                  use12h === o.on
                    ? "bg-white text-foreground shadow-sm dark:bg-[#2a3942]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
          {service
            ? "Hours and timing for this service. What it says is on the Messages tab."
            : "The default every service inherits unless it overrides something."}
        </p>
      </div>

      {service ? (
        <ServiceSchedule
          cfg={cfg}
          service={service}
          timeOptions={timeOptions}
          setService={setService}
        />
      ) : (
        <BusinessSchedule cfg={cfg} set={set} timeOptions={timeOptions} />
      )}

      <SlotPreview cfg={cfg} service={service} applied={applied} use12h={use12h} />
    </div>
  );
}

function BusinessSchedule({
  cfg,
  set,
  timeOptions,
}: {
  cfg: Booking;
  set: SetFn;
  timeOptions: Option[];
}) {
  const copyToAll = () => {
    const source = cfg.hours.find((h) => !h.closed);
    if (!source) {
      toast.error("Open at least one day first");
      return;
    }
    set(
      "hours",
      cfg.hours.map((h) => (h.closed ? h : { ...h, open: source.open, close: source.close })),
    );
    toast.success("Applied to all open days");
  };

  const selectedDates = cfg.blackoutDates.map((d) => {
    const [y, m, day] = d.split("-").map(Number);
    return new Date(y, m - 1, day);
  });

  return (
    <div className="space-y-4">
      <Section
        title="Opening hours"
        desc="When the business is open. Services use these unless they set their own."
        action={
          <Button variant="outline" size="sm" onClick={copyToAll} className="gap-1.5">
            <Copy className="h-3.5 w-3.5" /> Copy to all
          </Button>
        }
      >
        <DayHoursEditor
          hours={cfg.hours}
          onChange={(h) => set("hours", h)}
          timeOptions={timeOptions}
        />
      </Section>

      <Section
        title="Days off"
        desc="Holidays and one-off closures. Always shop-wide — they close every service."
      >
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant="outline"
                className={cn(FIELD_TRIGGER, "h-10 w-full justify-start gap-2 sm:w-auto")}
              />
            }
          >
            <CalendarOff className="h-4 w-4 text-muted-foreground" />
            {cfg.blackoutDates.length === 0
              ? "Pick days off"
              : `${cfg.blackoutDates.length} day${cfg.blackoutDates.length === 1 ? "" : "s"} blocked`}
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="multiple"
              selected={selectedDates}
              onSelect={(dates) => set("blackoutDates", (dates || []).map(dateKey).sort())}
              disabled={{ before: new Date() }}
              autoFocus
            />
          </PopoverContent>
        </Popover>
        {cfg.blackoutDates.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {cfg.blackoutDates.map((d) => (
              <Badge key={d} variant="secondary" className="gap-1 py-1 pl-2.5 pr-1">
                {prettyDate(d)}
                <button
                  onClick={() =>
                    set(
                      "blackoutDates",
                      cfg.blackoutDates.filter((x) => x !== d),
                    )
                  }
                  aria-label={`Remove ${d}`}
                  className="rounded-full p-0.5 transition hover:bg-black/10 dark:hover:bg-white/15"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
      </Section>

      <Section title="Default timing" desc="How slots are laid out, unless a service overrides it.">
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <PickField
            label="Start times every"
            hint="Spacing between offered times."
            value={String(cfg.slotMinutes)}
            onChange={(v) => set("slotMinutes", parseInt(v, 10) || 30)}
            options={SLOT_STEPS.map((n) => ({ value: String(n), label: minsLabel(n) }))}
          />
          <PickField
            label="Gap between appointments"
            hint="Clean-up or travel time kept clear."
            value={String(cfg.bufferMin)}
            onChange={(v) => set("bufferMin", parseInt(v, 10) || 0)}
            options={BUFFERS.map((n) => ({ value: String(n), label: minsLabel(n) }))}
          />
          <PickField
            label="People per slot"
            hint="How many can share one time — chairs, staff."
            value={String(cfg.capacity)}
            onChange={(v) => set("capacity", parseInt(v, 10) || 1)}
            options={CAPACITIES.map((n) => ({ value: String(n), label: capacityLabel(n) }))}
          />
          <PickField
            label="Minimum notice"
            hint="Nothing bookable sooner than this."
            value={String(cfg.leadHours)}
            onChange={(v) => set("leadHours", parseInt(v, 10) || 0)}
            options={LEADS.map((n) => ({
              value: String(n),
              label: n === 0 ? "None" : hoursLabel(n),
            }))}
          />
          <PickField
            label="Book up to"
            hint="How far ahead times are offered."
            value={String(cfg.horizonDays)}
            onChange={(v) => set("horizonDays", parseInt(v, 10) || 14)}
            options={HORIZONS.map((n) => ({
              value: String(n),
              label: n === 1 ? "1 day ahead" : `${n} days ahead`,
            }))}
          />
          <PickField
            label="Max bookings per day"
            hint="Total across every service. Per-service caps are set on each service."
            value={String(cfg.maxPerDay ?? 0)}
            onChange={(v) => set("maxPerDay", parseInt(v, 10) || 0)}
            options={DAILY_CAPS.map((n) => ({ value: String(n), label: capLabel(n) }))}
          />
        </div>
      </Section>

      <Section title="Reminder" desc="Automatic WhatsApp reminder before every appointment.">
        <div className="sm:max-w-xs">
          <PickField
            label="Send a reminder"
            hint="Applies to all services."
            value={String(cfg.reminderHours)}
            onChange={(v) => set("reminderHours", parseInt(v, 10) || 0)}
            options={REMINDERS.map((n) => ({
              value: String(n),
              label: n === 0 ? "Don't send one" : `${hoursLabel(n)} before`,
            }))}
          />
        </div>
      </Section>
    </div>
  );
}

function ServiceSchedule({
  cfg,
  service,
  timeOptions,
  setService,
}: {
  cfg: Booking;
  service: Service;
  timeOptions: Option[];
  setService: (p: Partial<Service>) => void;
}) {
  const rules = service.rules || {};
  /** "" = inherit the business default; otherwise an override. */
  const setRule = (key: keyof ServiceRules, raw: string) => {
    const next = { ...rules };
    if (raw === "") delete next[key];
    else next[key] = parseInt(raw, 10);
    setService({ rules: next });
  };
  const inherit = (label: string) => ({ value: "", label: `Business default (${label})` });
  const val = (key: keyof ServiceRules) => (rules[key] === undefined ? "" : String(rules[key]));

  const hours = service.hours?.length === 7 ? service.hours : cfg.hours;
  const overrideCount = Object.keys(rules).length + (service.useCustomHours ? 1 : 0);

  return (
    <div className="space-y-4">
      <Section
        title="Opening hours"
        desc="Use the business hours, or give this service its own — e.g. home visits on Saturdays only."
        action={
          overrideCount > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setService({ useCustomHours: false, rules: {} })}
              className="gap-1.5"
            >
              Reset to default
            </Button>
          ) : undefined
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {[
            { custom: false, label: "Business hours", icon: <Building2 className="h-3.5 w-3.5" /> },
            { custom: true, label: "Own hours", icon: <CalendarClock className="h-3.5 w-3.5" /> },
          ].map((o) => (
            <button
              key={o.label}
              onClick={() =>
                setService({
                  useCustomHours: o.custom,
                  hours:
                    service.hours?.length === 7 ? service.hours : cfg.hours.map((h) => ({ ...h })),
                })
              }
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[12.5px] font-medium transition",
                service.useCustomHours === o.custom
                  ? "border-[#00a884] bg-[#00a884]/10 text-[#008069] dark:text-[#25d366]"
                  : "border-black/10 text-muted-foreground hover:bg-black/3 dark:border-[#222d34] dark:hover:bg-white/5",
              )}
            >
              {o.icon} {o.label}
            </button>
          ))}
        </div>

        {service.useCustomHours ? (
          <DayHoursEditor
            hours={hours}
            onChange={(h) => setService({ hours: h })}
            timeOptions={timeOptions}
          />
        ) : (
          <p className="rounded-lg bg-black/3 p-2.5 text-[12px] leading-relaxed text-muted-foreground dark:bg-white/5">
            Following the business hours — {cfg.hours.filter((h) => !h.closed).length} day(s) a
            week. Change them under <b>Business default</b>.
          </p>
        )}
      </Section>

      <Section
        title="Timing"
        desc="Leave anything on “Business default” to follow the shop-wide setting."
      >
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <PickField
            label="Start times every"
            hint="Spacing between offered times."
            value={val("slotMinutes")}
            onChange={(v) => setRule("slotMinutes", v)}
            options={[
              inherit(minsLabel(cfg.slotMinutes)),
              ...SLOT_STEPS.map((n) => ({ value: String(n), label: minsLabel(n) })),
            ]}
          />
          <PickField
            label="Gap between appointments"
            hint="Clean-up or travel time."
            value={val("bufferMin")}
            onChange={(v) => setRule("bufferMin", v)}
            options={[
              inherit(minsLabel(cfg.bufferMin)),
              ...BUFFERS.map((n) => ({ value: String(n), label: minsLabel(n) })),
            ]}
          />
          <PickField
            label="People per slot"
            hint="How many can share one time."
            value={val("capacity")}
            onChange={(v) => setRule("capacity", v)}
            options={[
              inherit(capacityLabel(cfg.capacity)),
              ...CAPACITIES.map((n) => ({ value: String(n), label: capacityLabel(n) })),
            ]}
          />
          <PickField
            label="Minimum notice"
            hint="Nothing bookable sooner than this."
            value={val("leadHours")}
            onChange={(v) => setRule("leadHours", v)}
            options={[
              inherit(cfg.leadHours === 0 ? "None" : hoursLabel(cfg.leadHours)),
              ...LEADS.map((n) => ({ value: String(n), label: n === 0 ? "None" : hoursLabel(n) })),
            ]}
          />
          <PickField
            label="Book up to"
            hint="How far ahead this service is offered."
            value={val("horizonDays")}
            onChange={(v) => setRule("horizonDays", v)}
            options={[
              inherit(`${cfg.horizonDays} days`),
              ...HORIZONS.map((n) => ({
                value: String(n),
                label: n === 1 ? "1 day ahead" : `${n} days ahead`,
              })),
            ]}
          />
          <PickField
            label="Max per day"
            hint="Cap on THIS service. The shop-wide total is set under Business default."
            value={String(service.maxPerDay ?? 0)}
            onChange={(v) => setService({ maxPerDay: parseInt(v, 10) || 0 })}
            options={DAILY_CAPS.map((n) => ({ value: String(n), label: capLabel(n) }))}
          />
        </div>
      </Section>
    </div>
  );
}

/** Shared "whose settings am I editing?" picker, used by Schedule and Messages. */
function MessageTargetPicker({
  cfg,
  target,
  setTarget,
}: {
  cfg: Booking;
  target: string;
  setTarget: (v: string) => void;
}) {
  return (
    <div className="rounded-xl border bg-black/2 p-3 dark:border-[#222d34] dark:bg-white/2">
      <Label className="mb-1.5 block text-[12.5px] font-medium">Editing the messages for</Label>
      <LabelledSelect
        className="sm:max-w-xs"
        value={target}
        onChange={setTarget}
        options={[
          { value: "", label: "🏢 Business default (all services)" },
          ...cfg.services.map((s, i) => ({
            value: String(i),
            label: `${s.name.trim() || `Service ${i + 1}`}${s.confirmation ? " — custom" : " — inherits"}`,
          })),
        ]}
      />
    </div>
  );
}

/** Spells out the resolved settings as the times a customer would actually see. */
function SlotPreview({
  cfg,
  service,
  applied,
  use12h,
}: {
  cfg: Booking;
  service: Service | null;
  applied: ReturnType<typeof resolve>;
  use12h: boolean;
}) {
  const target = service || cfg.services.find((s) => s.active && s.name.trim()) || null;
  const day = applied.hours.find((h) => !h.closed);
  if (!target || !day) {
    return (
      <div className="rounded-xl border border-dashed p-3 text-[12.5px] text-muted-foreground dark:border-white/15">
        {!target
          ? "Add a service to preview the times customers will see."
          : "Open at least one day to preview times."}
      </div>
    );
  }

  const [oh, om] = day.open.split(":").map(Number);
  const [ch, cm] = day.close.split(":").map(Number);
  const openMin = oh * 60 + om,
    closeMin = ch * 60 + cm;
  const step = applied.slotMinutes + applied.bufferMin;
  const times: string[] = [];
  for (let m = openMin; m + target.durationMin <= closeMin && times.length < 5; m += step) {
    times.push(
      showTime(
        `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
        use12h,
      ),
    );
  }

  const openDays = applied.hours.filter((h) => !h.closed).map((h) => DAYS[h.day].slice(0, 3));

  return (
    <div className="rounded-xl border border-[#00a884]/30 bg-[#00a884]/5 p-3">
      <p className="text-[12px] font-medium">Preview — what customers get offered</p>
      <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
        <b className="text-foreground">{target.name.trim() || "This service"}</b> on{" "}
        <b className="text-foreground">{openDays.join(", ")}</b>:{" "}
        {times.length > 0 ? (
          <>
            <b className="text-foreground">{times.join(", ")}</b>…
          </>
        ) : (
          <b className="text-foreground">no times — it&apos;s longer than the open window</b>
        )}
        {applied.capacity > 1 && <> · {applied.capacity} people per time</>}
        {applied.leadHours > 0 && <> · from {applied.leadHours}h ahead</>}
        {cfg.blackoutDates.length > 0 && <> · minus {cfg.blackoutDates.length} day(s) off</>}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

function MessagesTab({
  cfg,
  set,
  target,
  setTarget,
  forms,
  onFormCreated,
}: {
  cfg: Booking;
  set: SetFn;
  target: string;
  setTarget: (v: string) => void;
  forms: FormOption[];
  onFormCreated: (f: FormOption) => void;
}) {
  const index = target === "" ? -1 : parseInt(target, 10);
  const service = index >= 0 ? (cfg.services[index] ?? null) : null;
  React.useEffect(() => {
    if (index >= 0 && !cfg.services[index]) setTarget("");
  }, [index, cfg.services, setTarget]);

  const setService = (patch: Partial<Service>) =>
    set(
      "services",
      cfg.services.map((s, j) => (j === index ? { ...s, ...patch } : s)),
    );

  // Per-service wording only makes sense AFTER the customer has picked one, so
  // a service can override the confirmation but not the intro (which is sent
  // alongside the service menu itself).
  if (service) {
    return (
      <div className="space-y-4">
        <MessageTargetPicker cfg={cfg} target={target} setTarget={setTarget} />
        <Section
          title="Confirmation message"
          desc={`Sent after a ${service.name.trim() || "this service"} booking is confirmed.`}
          action={
            service.confirmation ? (
              <Button variant="outline" size="sm" onClick={() => setService({ confirmation: "" })}>
                Use business default
              </Button>
            ) : undefined
          }
        >
          <Textarea
            value={service.confirmation}
            onChange={(e) => setService({ confirmation: e.target.value })}
            rows={3}
            maxLength={600}
            placeholder={cfg.confirmation || "You're booked!"}
            className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
          />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {service.confirmation
              ? "This service uses its own wording."
              : "Empty = uses the business default shown above as placeholder."}
          </p>
        </Section>

        <Section
          title="Questions after booking"
          desc="Different services need different details — a home visit needs an address, a consultation needs symptoms."
        >
          <FollowUpPicker
            label="Ask after booking"
            value={service.followUpFormId || ""}
            onChange={(v) => setService({ followUpFormId: v })}
            forms={forms}
            onFormCreated={onFormCreated}
            suggestedName={`${service.name.trim() || "Service"} details`}
            extraOptions={[
              {
                value: "",
                label: cfg.followUpFormId
                  ? `Business default (${forms.find((f) => f.id === cfg.followUpFormId)?.name || "a form"})`
                  : "Business default (ask nothing)",
              },
              { value: "none", label: "Ask nothing for this service" },
            ]}
          />
        </Section>

        <p className="rounded-lg bg-black/3 p-2.5 text-[11.5px] leading-relaxed text-muted-foreground dark:bg-white/5">
          The trigger word and intro stay shop-wide — they&apos;re sent <i>before</i> the customer
          has picked a service, so they can&apos;t differ per service.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      <MessageTargetPicker cfg={cfg} target={target} setTarget={setTarget} />
      <p className="text-[12.5px] leading-relaxed text-muted-foreground">
        Everything the bot says — and asks. Timing lives on the <b>Schedule</b> tab.
      </p>
      <div>
        <Label className="mb-1 block text-[12.5px] font-medium">
          Booking starts when a message…
        </Label>
        {/* One fused control on desktop — the match mode and the word are a
            single sentence, so they shouldn't look like two stray fields. */}
        <div
          className={cn(
            FIELD,
            "flex h-auto flex-col overflow-hidden border p-0 sm:h-10 sm:flex-row sm:items-center",
            "focus-within:border-[#00a884] focus-within:ring-3 focus-within:ring-[#00a884]/25",
          )}
        >
          <LabelledSelect
            className={cn(
              "rounded-none border-0 border-b bg-transparent px-3.5 focus-visible:ring-0",
              "data-[size=default]:h-10 sm:w-40 sm:border-b-0 sm:border-r",
              "border-black/10 dark:border-[#222d34] dark:bg-transparent",
            )}
            value={cfg.matchMode}
            onChange={(v) => set("matchMode", v as Booking["matchMode"])}
            options={[
              { value: "contains", label: "contains" },
              { value: "exact", label: "is exactly" },
              { value: "starts", label: "starts with" },
            ]}
          />
          <Input
            value={cfg.trigger}
            onChange={(e) => set("trigger", e.target.value)}
            maxLength={40}
            placeholder="book"
            className="h-10 min-w-0 flex-1 rounded-none border-0 bg-transparent px-3.5 text-[15px] focus-visible:ring-0 dark:bg-transparent"
          />
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Keep it short and obvious — “book”, “appointment”, “booking”.
        </p>
      </div>

      <div>
        <Label className="mb-1 block text-[12.5px] font-medium">Intro message</Label>
        <Textarea
          value={cfg.intro}
          onChange={(e) => set("intro", e.target.value)}
          rows={2}
          maxLength={600}
          placeholder="Let's get you booked in 👇"
          className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
        />
        <p className="mt-1 text-[11px] text-muted-foreground">Sent with the list of services.</p>
      </div>

      <div>
        <Label className="mb-1 block text-[12.5px] font-medium">Confirmation message</Label>
        <Textarea
          value={cfg.confirmation}
          onChange={(e) => set("confirmation", e.target.value)}
          rows={2}
          maxLength={600}
          placeholder="You're booked! We'll send a reminder before your appointment."
          className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
        />
        <p className="mt-1 text-[11px] text-muted-foreground">Sent after the slot is confirmed.</p>
      </div>

      <Separator />

      <Section
        title="Questions after booking"
        desc="An appointment only records the number, service and time. Ask a few questions right after the confirmation to collect anything else — answers save onto the contact."
      >
        <FollowUpPicker
          label="Ask after booking"
          value={cfg.followUpFormId || ""}
          onChange={(v) => set("followUpFormId", v)}
          forms={forms}
          onFormCreated={onFormCreated}
          suggestedName="Booking details"
          extraOptions={[{ value: "", label: "Ask nothing" }]}
        />
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Conversation preview — what the customer actually sees
// ---------------------------------------------------------------------------

type PreviewStep =
  | { who: "customer"; text: string; tapped?: boolean }
  | { who: "bot"; text: string; choices?: string[]; as?: "buttons" | "list" };

/**
 * Dry-runs the whole booking conversation against the CURRENT (unsaved)
 * settings. The server builds it from the same message builders and the same
 * slot computation the live bot uses, so this can't drift from reality.
 */
function ConversationPreview({ cfg }: { cfg: Booking }) {
  const [state, setState] = React.useState<{
    ready: boolean;
    reason: string;
    steps: PreviewStep[];
  } | null>(null);
  const [loading, setLoading] = React.useState(false);

  const run = React.useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...cfg, action: "preview" }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setLoading(false);
    setState(d?.preview ?? { ready: false, reason: "Could not build a preview.", steps: [] });
  }, [cfg]);

  React.useEffect(() => {
    run();
  }, [run]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-muted-foreground">
          Exactly what a customer sees, using your current settings — including unsaved ones.
          Nothing is sent.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={run}
          disabled={loading}
          className="shrink-0 gap-1.5"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
        </Button>
      </div>

      {state && !state.ready && state.reason && (
        <p className="rounded-lg bg-amber-500/10 p-2.5 text-[12.5px] text-amber-700 dark:text-amber-500">
          {state.reason}
        </p>
      )}

      {/* WhatsApp-ish thread */}
      <div className="space-y-2 rounded-xl bg-[#efeae2] p-3 dark:bg-[#0b141a]">
        {loading && !state ? (
          <p className="py-6 text-center text-[12.5px] text-muted-foreground">Building preview…</p>
        ) : (state?.steps.length ?? 0) === 0 ? (
          <p className="py-6 text-center text-[12.5px] text-muted-foreground">
            Nothing to preview yet — add a service and a trigger word.
          </p>
        ) : (
          state!.steps.map((s, i) => <Bubble key={i} step={s} />)
        )}
      </div>

      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
        The customer must send the first message — WhatsApp only allows replies within 24 hours of
        their message, so you can&apos;t start a booking for them.
      </p>
    </div>
  );
}

function Bubble({ step }: { step: PreviewStep }) {
  const mine = step.who === "customer";
  return (
    <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-xl px-3 py-2 text-[13px] shadow-sm",
          mine
            ? "bg-[#d9fdd3] text-black dark:bg-[#005c4b] dark:text-white"
            : "bg-white text-black dark:bg-[#202c33] dark:text-white",
        )}
      >
        {mine && step.who === "customer" && step.tapped && (
          <span className="mb-0.5 block text-[10px] opacity-60">tapped</span>
        )}
        <span className="whitespace-pre-wrap">{renderWaText(step.text)}</span>

        {step.who === "bot" &&
          step.choices &&
          step.choices.length > 0 &&
          (step.as === "buttons" ? (
            <span className="mt-2 block space-y-1">
              {step.choices.map((c) => (
                <span
                  key={c}
                  className="block rounded-lg border-t border-black/10 pt-1.5 text-center text-[13px] font-medium text-[#008069] dark:border-white/10 dark:text-[#25d366]"
                >
                  {c}
                </span>
              ))}
            </span>
          ) : (
            <span className="mt-2 block rounded-lg border border-black/10 dark:border-white/10">
              <span className="block border-b border-black/10 px-2 py-1 text-[10px] font-medium uppercase tracking-wide opacity-60 dark:border-white/10">
                Tap to choose · {step.choices.length}
              </span>
              {step.choices.slice(0, 6).map((c) => (
                <span key={c} className="block px-2 py-1 text-[12.5px]">
                  {c}
                </span>
              ))}
              {step.choices.length > 6 && (
                <span className="block px-2 py-1 text-[11.5px] opacity-60">
                  +{step.choices.length - 6} more…
                </span>
              )}
            </span>
          ))}
      </div>
    </div>
  );
}

/** Render WhatsApp *bold* markers so the preview reads like the real thing. */
function renderWaText(text: string): React.ReactNode {
  return text
    .split(/(\*[^*\n]+\*)/g)
    .map((part, i) =>
      part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
        <b key={i}>{part.slice(1, -1)}</b>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      ),
    );
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

function Section({
  title,
  desc,
  action,
  children,
}: {
  title: string;
  desc?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border p-3 dark:border-[#222d34]">
      <div className="mb-2.5 flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-medium">{title}</p>
          {desc && (
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{desc}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

/**
 * Weekly opening-hours grid — the ONE hours editor, used by both the business
 * default and any service that overrides it.
 */
function DayHoursEditor({
  hours,
  onChange,
  timeOptions,
}: {
  hours: DayHours[];
  onChange: (h: DayHours[]) => void;
  timeOptions: Option[];
}) {
  const setDay = (i: number, patch: Partial<DayHours>) =>
    onChange(hours.map((h, j) => (j === i ? { ...h, ...patch } : h)));

  return (
    <div className="space-y-1.5">
      {hours.map((h, i) => (
        <div
          key={h.day}
          className={cn(
            "rounded-xl border px-3 py-2.5 transition dark:border-[#222d34]",
            h.closed && "bg-black/2 dark:bg-white/2",
          )}
        >
          {/* Mobile: day + toggle on one line, times underneath. sm+: one row. */}
          <div className="flex items-center gap-2 sm:hidden">
            <span className="min-w-0 flex-1 text-[13px] font-medium">{DAYS[h.day]}</span>
            <label className="flex shrink-0 cursor-pointer items-center gap-1.5">
              <Switch
                checked={!h.closed}
                onCheckedChange={(v) => setDay(i, { closed: !v })}
                size="sm"
                className="data-checked:bg-[#00a884]"
              />
              <span className="text-[11.5px] text-muted-foreground">
                {h.closed ? "Closed" : "Open"}
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <span className="hidden w-24 shrink-0 text-[13px] font-medium sm:block">
              {DAYS[h.day]}
            </span>

            {h.closed ? (
              <span className="mt-1.5 flex-1 text-[12.5px] text-muted-foreground sm:mt-0">
                Closed all day
              </span>
            ) : (
              <div className="mt-2 flex min-w-0 flex-1 items-center gap-1.5 sm:mt-0">
                <LabelledSelect
                  size="sm"
                  className="h-9 min-w-0 flex-1 sm:w-28 sm:flex-none"
                  value={h.open}
                  options={timeOptions}
                  onChange={(v) => setDay(i, { open: v })}
                />
                <span className="shrink-0 text-[11.5px] text-muted-foreground">to</span>
                <LabelledSelect
                  size="sm"
                  className="h-9 min-w-0 flex-1 sm:w-28 sm:flex-none"
                  value={h.close}
                  options={timeOptions}
                  onChange={(v) => setDay(i, { close: v })}
                />
              </div>
            )}

            <label className="hidden shrink-0 cursor-pointer items-center gap-1.5 sm:flex">
              <Switch
                checked={!h.closed}
                onCheckedChange={(v) => setDay(i, { closed: !v })}
                size="sm"
                className="data-checked:bg-[#00a884]"
              />
              <span className="w-10 text-[11.5px] text-muted-foreground">
                {h.closed ? "Closed" : "Open"}
              </span>
            </label>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Follow-up form chooser with an inline "create one" path — without it, a shop
 * with no forms yet sees an empty dropdown and no way forward from this page.
 */
function FollowUpPicker({
  label,
  value,
  onChange,
  forms,
  onFormCreated,
  suggestedName,
  extraOptions,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  forms: FormOption[];
  onFormCreated: (f: FormOption) => void;
  suggestedName: string;
  extraOptions: Option[];
}) {
  const [creating, setCreating] = React.useState(false);
  return (
    <>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <Label className="mb-1 block text-[12.5px] font-medium">{label}</Label>
          <LabelledSelect
            value={value}
            onChange={onChange}
            options={[
              ...extraOptions,
              ...forms.map((f) => ({
                value: f.id,
                label: `${f.name} (${f.fields.length} question${f.fields.length === 1 ? "" : "s"})`,
              })),
            ]}
          />
        </div>
        <Button
          variant="outline"
          onClick={() => setCreating(true)}
          className="h-10 shrink-0 gap-1.5"
        >
          <Plus className="h-4 w-4" /> New questions
        </Button>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Runs straight after the confirmation; answers save onto the contact. Sets are shared with
        <b> Admin → Chat forms</b>.
      </p>

      {creating && (
        <NewQuestionSetDialog
          suggestedName={suggestedName}
          onClose={() => setCreating(false)}
          onCreated={(f) => {
            onFormCreated(f);
            onChange(f.id);
            setCreating(false);
          }}
        />
      )}
    </>
  );
}

function PickField({
  label,
  hint,
  value,
  onChange,
  options,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
}) {
  return (
    <div>
      <Label className="mb-1 block text-[12.5px] font-medium">{label}</Label>
      <LabelledSelect value={value} onChange={onChange} options={options} className="h-10" />
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{hint}</p>
    </div>
  );
}

function UpcomingList({
  appts,
  onStatus,
  onAdd,
  canAdd,
}: {
  appts: Appointment[];
  onStatus: (id: string, s: "cancelled" | "completed") => void;
  onAdd: () => void;
  canAdd: boolean;
}) {
  return (
    <section className={cn(CARD, "p-4 sm:p-6")}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 flex-1 text-base font-semibold tracking-tight">
          Upcoming appointments <span className="text-muted-foreground">({appts.length})</span>
        </h2>
        <Button
          variant="outline"
          size="sm"
          onClick={onAdd}
          disabled={!canAdd}
          className="shrink-0 gap-1.5"
        >
          <Plus className="h-3.5 w-3.5" /> Add appointment
        </Button>
      </div>
      {appts.length === 0 && (
        <p className="rounded-xl border border-dashed py-6 text-center text-[12.5px] text-muted-foreground dark:border-white/15">
          {canAdd
            ? "Nothing booked yet. Customers book by chat — or add one yourself for a phone booking."
            : "Add a service first."}
        </p>
      )}
      <div className="space-y-2">
        {appts.map((a) => (
          <div
            key={a.id}
            className="flex flex-wrap items-center gap-2 rounded-xl border p-3 dark:border-[#222d34]"
          >
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">{a.serviceName}</p>
              <p className="truncate text-[12px] text-muted-foreground">
                {new Date(a.startsAt).toLocaleString()} · {a.durationMin} min
              </p>
            </div>
            <a
              href={`/?chat=${a.phone}`}
              className="inline-flex items-center gap-1 text-[12px] text-[#008069] hover:underline dark:text-[#25d366]"
            >
              <MessageSquareText className="h-3 w-3" /> +{a.phone}
            </a>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onStatus(a.id, "completed")}
              className="h-8 gap-1"
            >
              <Check className="h-3.5 w-3.5" /> Done
            </Button>
            <button
              onClick={() => onStatus(a.id, "cancelled")}
              aria-label="Cancel appointment"
              className="rounded-full p-2 text-red-500 transition hover:bg-red-500/10"
            >
              <CalendarX2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Build a question set without leaving Booking. Writes a normal chat form via
 * /api/forms (the same store as Admin → Chat forms), then selects it — so the
 * questions stay reusable rather than trapped inside booking.
 */
function NewQuestionSetDialog({
  suggestedName,
  onClose,
  onCreated,
}: {
  suggestedName: string;
  onClose: () => void;
  onCreated: (form: FormOption) => void;
}) {
  const [name, setName] = React.useState(suggestedName);
  const [prompts, setPrompts] = React.useState<string[]>(["What's your full name?", ""]);
  const [saving, setSaving] = React.useState(false);

  const setPrompt = (i: number, v: string) => setPrompts((p) => p.map((x, j) => (j === i ? v : x)));
  const clean = prompts.map((p) => p.trim()).filter(Boolean);

  const save = async () => {
    setSaving(true);
    const res = await fetch("/api/forms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        // Booking starts this form directly, so its keyword is never typed by a
        // customer — make it something nobody would send by accident.
        trigger: `booking-${Date.now().toString(36)}`,
        matchMode: "exact",
        completion: "Thank you — all noted!",
        fields: clean.map((prompt, i) => ({
          prompt,
          type: "text",
          required: true,
          saveAs: i === 0 ? "fullName" : "",
        })),
      }),
    });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      toast.error(d.error || "Could not create");
      return;
    }
    toast.success("Question set created");
    onCreated({ id: d.form.id, name: d.form.name, fields: d.form.fields });
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-h-[88vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New question set</DialogTitle>
          <DialogDescription>
            Asked one at a time after the booking is confirmed. Answers are saved onto the contact.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <div>
            <Label className="mb-1 block text-[12.5px] font-medium">Name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              className={cn(FIELD, "h-10")}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">Only you see this.</p>
          </div>

          <div>
            <Label className="mb-1.5 block text-[12.5px] font-medium">Questions</Label>
            <div className="space-y-2">
              {prompts.map((p, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-black/5 text-[11px] font-semibold text-muted-foreground dark:bg-white/10">
                    {i + 1}
                  </span>
                  <Input
                    value={p}
                    onChange={(e) => setPrompt(i, e.target.value)}
                    placeholder={i === 0 ? "What's your full name?" : "What's the address?"}
                    maxLength={300}
                    className={cn(FIELD, "h-10 min-w-0 flex-1")}
                  />
                  <button
                    onClick={() => setPrompts((ps) => ps.filter((_, j) => j !== i))}
                    disabled={prompts.length <= 1}
                    aria-label="Remove question"
                    className="shrink-0 rounded-full p-1.5 text-muted-foreground transition hover:bg-red-500/10 hover:text-red-500 disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              onClick={() => setPrompts((p) => [...p, ""])}
              className="mt-2 w-full gap-1.5"
            >
              <Plus className="h-4 w-4" /> Add question
            </Button>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              For choice questions and email/phone validation, use the full builder in
              <b> Admin → Chat forms</b>.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={saving || !name.trim() || clean.length === 0}
            className={cn(PRIMARY_BTN, "h-10 gap-1.5")}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{" "}
            Create &amp; use
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Manual booking — for phone calls, walk-ins, and times that don't sit on the
 * normal grid. Deliberately NOT limited to offered slots: an agent needs to be
 * able to say "come at 6:40 on Sunday". Clashes are reported, and can be
 * overridden knowingly.
 */
function AddAppointmentDialog({
  cfg,
  onClose,
  onCreated,
}: {
  cfg: Booking;
  onClose: () => void;
  onCreated: () => void;
}) {
  const services = cfg.services.filter((s) => s.name.trim());
  const [phone, setPhone] = React.useState("");
  const [serviceId, setServiceId] = React.useState(services[0]?.id || "");
  const [date, setDate] = React.useState<Date | undefined>(new Date());
  const [time, setTime] = React.useState("09:00");
  const [notify, setNotify] = React.useState(true);
  const [force, setForce] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const submit = async () => {
    if (!date) {
      toast.error("Pick a date");
      return;
    }
    setSaving(true);
    const [h, m] = time.split(":").map(Number);
    const local = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m, 0, 0);
    const res = await fetch("/api/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "book-manually",
        phone,
        serviceId,
        startsAt: local.toISOString(),
        notify,
        force,
      }),
    });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.ok) {
      toast.success(`Booked for ${d.when}`);
      onCreated();
    } else toast.error(d.error || "Could not book");
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-h-[88vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add an appointment</DialogTitle>
          <DialogDescription>
            For phone bookings and walk-ins. Any time can be used — it doesn&apos;t have to be one
            of the offered slots.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <div>
            <Label className="mb-1 block text-[12.5px] font-medium">Customer WhatsApp number</Label>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              placeholder="9779800000000"
              className={cn(FIELD, "h-10")}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">Country code, no + or spaces.</p>
          </div>

          <div>
            <Label className="mb-1 block text-[12.5px] font-medium">Service</Label>
            <LabelledSelect
              className="h-10"
              value={serviceId}
              onChange={setServiceId}
              options={services.map((s) => ({
                value: s.id,
                label: `${s.name} · ${minsLabel(s.durationMin)}`,
              }))}
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <Label className="mb-1 block text-[12.5px] font-medium">Date</Label>
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      variant="outline"
                      className={cn(FIELD_TRIGGER, "h-10 w-full justify-start gap-2")}
                    />
                  }
                >
                  <CalendarClock className="h-4 w-4 text-muted-foreground" />
                  {date
                    ? date.toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "Pick a date"}
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={date} onSelect={setDate} autoFocus />
                </PopoverContent>
              </Popover>
            </div>
            <div>
              <Label className="mb-1 block text-[12.5px] font-medium">Time</Label>
              <LabelledSelect
                className="h-10"
                value={time}
                onChange={setTime}
                options={TIME_OPTIONS.map((t) => ({ value: t, label: t }))}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 dark:border-[#222d34]">
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">Message the customer</span>
              <span className="block text-[11.5px] leading-relaxed text-muted-foreground">
                Sends the confirmation (and the follow-up form, if set). Needs an open 24-hour
                window.
              </span>
            </span>
            <Switch
              checked={notify}
              onCheckedChange={(v) => setNotify(!!v)}
              className="shrink-0 data-checked:bg-[#00a884]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 dark:border-[#222d34]">
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">Book anyway if it clashes</span>
              <span className="block text-[11.5px] text-muted-foreground">
                Allows double-booking on purpose.
              </span>
            </span>
            <Switch
              checked={force}
              onCheckedChange={(v) => setForce(!!v)}
              className="shrink-0 data-checked:bg-[#00a884]"
            />
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={saving || !phone.trim() || !serviceId}
            className={cn(PRIMARY_BTN, "h-10 gap-1.5")}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{" "}
            Book
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The "why isn't anything happening?" panel. Booking ships off with no services,
 * so without this the page looks complete while doing nothing.
 */
function SetupStatus({
  live,
  trigger,
  businessNumber,
  steps,
}: {
  live: boolean;
  trigger: string;
  businessNumber: string;
  steps: { done: boolean; label: string; hint: string }[];
}) {
  const digits = businessNumber.replace(/[^\d]/g, "");
  const testLink = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(trigger || "book")}`
    : "";

  return (
    <section
      className={cn(CARD, live ? "border-[#00a884]/40" : "border-amber-500/40", "p-4 sm:p-6")}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
            live
              ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]"
              : "bg-amber-500/15 text-amber-600 dark:text-amber-500",
          )}
        >
          <CalendarClock className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold tracking-tight">
            {live ? "Booking is live" : "Booking isn’t live yet"}
          </h2>
          {live ? (
            <>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                Customers start by sending <b className="text-foreground">“{trigger}”</b> to your
                WhatsApp number
                {businessNumber ? (
                  <>
                    {" "}
                    (<b className="text-foreground">{businessNumber}</b>)
                  </>
                ) : (
                  ""
                )}
                . The bot offers your services, then the next free times, and books whichever they
                tap.
              </p>
              {testLink && (
                <a
                  href={testLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[12.5px] font-medium transition hover:bg-muted dark:border-[#222d34]"
                >
                  <MessageSquareText className="h-3.5 w-3.5" /> Test it from your own phone
                </a>
              )}
              <p className="mt-2 text-[11.5px] text-muted-foreground">
                WhatsApp only allows replies within 24 hours of a customer’s message, so the
                customer has to send the trigger word themselves.
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                Booking stays off on purpose until these are done, so a half-configured bot never
                answers a customer.
              </p>
              <ol className="mt-3 space-y-1.5">
                {steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px]">
                    <span
                      className={cn(
                        "mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                        s.done
                          ? "bg-[#00a884] text-white"
                          : "bg-black/8 text-muted-foreground dark:bg-white/15",
                      )}
                    >
                      {s.done ? <Check className="h-3 w-3" /> : i + 1}
                    </span>
                    <span className={cn("min-w-0", s.done && "text-muted-foreground line-through")}>
                      {s.label}
                      {!s.done && (
                        <span className="block text-[11.5px] text-muted-foreground">{s.hint}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
