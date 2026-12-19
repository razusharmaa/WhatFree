"use client";

// Scheduled single messages (#40): the per-chat "send later" dialog. Shows
// what's already queued (with cancel) and a small form to schedule a new one.
// Self-fetching, like the media/links dialog — opens fresh for whichever chat
// is active and reloads whenever that changes.
import * as React from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { TimePartSelect, HOURS, MINUTES, combineDayTime } from "@/components/inbox/time-select";
import { Clock, CalendarClock, Trash2, Loader2, AlarmClock } from "lucide-react";

type ScheduledMessage = { id: string; text: string; scheduledAt: string; status: string };

export function ScheduleDialog({
  open,
  onClose,
  phone,
  onChanged,
  onGuardSchedule,
}: {
  open: boolean;
  onClose: () => void;
  phone: string | null;
  onChanged: () => void; // tell the shell to refresh its badge count
  onGuardSchedule?: (whenMs: number, prefillText: string, proceed: () => void) => boolean;
}) {
  const [items, setItems] = React.useState<ScheduledMessage[] | null>(null);
  const [text, setText] = React.useState("");
  const [day, setDay] = React.useState<Date | undefined>(undefined);
  const [time, setTime] = React.useState("09:00");
  const [saving, setSaving] = React.useState(false);
  const [cancelingId, setCancelingId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!phone) return;
    const res = await fetch(`/api/chats/${encodeURIComponent(phone)}/schedule`);
    if (res.ok) setItems((await res.json()).scheduled || []);
  }, [phone]);

  React.useEffect(() => {
    if (open) {
      setText("");
      setDay(new Date(Date.now() + 24 * 3600_000));
      setTime("09:00");
      load();
    }
  }, [open, load]);

  const when = day ? combineDayTime(day, time) : null;
  const valid = !!text.trim() && !!when && when.getTime() > Date.now() + 30_000;

  const schedule = async (force = false) => {
    if (!phone || !when) return;
    if (
      !force &&
      onGuardSchedule &&
      !onGuardSchedule(when.getTime(), text.trim(), () => void schedule(true))
    ) {
      return;
    }
    setSaving(true);
    const res = await fetch(`/api/chats/${encodeURIComponent(phone)}/schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, scheduledAt: when.toISOString() }),
    });
    setSaving(false);
    if (res.ok) {
      toast.success(
        `⏰ Scheduled for ${when.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`,
      );
      setText("");
      load();
      onChanged();
    } else {
      toast.error((await res.json().catch(() => ({}))).error || "Could not schedule");
    }
  };

  const cancel = async (id: string) => {
    if (!phone) return;
    setCancelingId(id);
    const res = await fetch(
      `/api/chats/${encodeURIComponent(phone)}/schedule?id=${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
    setCancelingId(null);
    if (res.ok) {
      toast.success("Canceled");
      load();
      onChanged();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not cancel");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-[#00a884]" /> Schedule a message
          </DialogTitle>
          <DialogDescription>
            Sends automatically at the chosen time — needs the app open somewhere at that moment.
          </DialogDescription>
        </DialogHeader>

        {items === null ? (
          <p className="py-2 text-center text-sm text-muted-foreground">Loading…</p>
        ) : items.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Upcoming
            </p>
            {items.map((m) => (
              <div
                key={m.id}
                className="flex items-start gap-2.5 rounded-lg border p-2.5 dark:border-[#222d34]"
              >
                <AlarmClock className="mt-0.5 h-4 w-4 shrink-0 text-[#00a884]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{m.text}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {new Date(m.scheduledAt).toLocaleString([], {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                <button
                  onClick={() => cancel(m.id)}
                  disabled={cancelingId === m.id}
                  aria-label="Cancel scheduled message"
                  className="shrink-0 rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10 disabled:opacity-50"
                >
                  {cancelingId === m.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="space-y-2.5 rounded-xl border bg-black/2 p-3 dark:border-[#222d34] dark:bg-white/2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            New scheduled message
          </p>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            maxLength={4000}
            placeholder="Type the message to send later…"
            className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    variant="outline"
                    className="h-9 justify-start gap-1.5 rounded-lg text-sm font-normal"
                  />
                }
              >
                <CalendarClock className="h-4 w-4 text-muted-foreground" />
                {day
                  ? day.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })
                  : "Pick a day"}
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={day}
                  onSelect={setDay}
                  disabled={{ before: new Date() }}
                  autoFocus
                />
              </PopoverContent>
            </Popover>
            <div className="flex items-center gap-1">
              <TimePartSelect
                value={time.split(":")[0] || "09"}
                options={HOURS}
                onChange={(h) => setTime(`${h}:${time.split(":")[1] || "00"}`)}
              />
              <span className="text-sm font-semibold text-muted-foreground">:</span>
              <TimePartSelect
                value={time.split(":")[1] || "00"}
                options={MINUTES}
                onChange={(m) => setTime(`${time.split(":")[0] || "09"}:${m}`)}
              />
            </div>
          </div>
          {when && (
            <p
              className={`text-[11px] font-medium ${valid ? "text-[#008069] dark:text-[#25d366]" : "text-red-500"}`}
            >
              {valid
                ? `Sends ${when.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`
                : "Pick a time in the future."}
            </p>
          )}
          <Button
            onClick={() => schedule()}
            disabled={saving || !valid}
            className="h-9 w-full gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}{" "}
            Schedule
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
