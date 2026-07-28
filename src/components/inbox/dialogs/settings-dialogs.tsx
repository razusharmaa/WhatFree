"use client";

// Per-inbox settings dialogs: the WhatsApp-Business-style greeting/away automations,
// and the read-only last-7-days performance summary.
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import type { Biz, Stats } from "@/components/inbox/types";

/** Greeting + away-message automation editor. */
export function BusinessToolsDialog({
  open,
  onOpenChange,
  biz,
  onChange,
  saving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  biz: Biz | null;
  onChange: (biz: Biz) => void;
  saving: boolean;
  onSave: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Business tools</DialogTitle>
          <DialogDescription>Automatic messages, like WhatsApp Business.</DialogDescription>
        </DialogHeader>
        {!biz ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border p-3 dark:border-[#222d34]">
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="font-medium">👋 Greeting message</span>
                <input
                  type="checkbox"
                  checked={biz.greetingOn}
                  onChange={(e) => onChange({ ...biz, greetingOn: e.target.checked })}
                  className="h-5 w-5 accent-[#00a884]"
                />
              </label>
              <p className="mb-2 mt-0.5 text-xs text-muted-foreground">
                Sent automatically the first time a new customer messages you.
              </p>
              <textarea
                value={biz.greetingText}
                onChange={(e) => onChange({ ...biz, greetingText: e.target.value })}
                rows={3}
                disabled={!biz.greetingOn}
                className="w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm outline-none disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[#00a884] dark:border-[#222d34]"
              />
              {/* optional quick-reply buttons (#26) — the greeting becomes a tappable menu */}
              <p className="mb-1 mt-2 text-xs text-muted-foreground">
                Quick-reply buttons (optional, max 3 · pair them with keyword rules in Admin →
                Automation)
              </p>
              <div className="flex gap-1.5">
                {[0, 1, 2].map((i) => (
                  <Input
                    key={i}
                    value={biz.greetingButtons?.[i] || ""}
                    maxLength={20}
                    disabled={!biz.greetingOn}
                    onChange={(e) => {
                      const buttons = [...(biz.greetingButtons || [])];
                      buttons[i] = e.target.value;
                      onChange({ ...biz, greetingButtons: buttons });
                    }}
                    placeholder={["e.g. Pricing", "e.g. Services", "e.g. Talk to agent"][i]}
                    className="h-9 min-w-0 flex-1 text-xs"
                  />
                ))}
              </div>
            </div>
            <div className="rounded-xl border p-3 dark:border-[#222d34]">
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="font-medium">🌙 Away message</span>
                <input
                  type="checkbox"
                  checked={biz.awayOn}
                  onChange={(e) => onChange({ ...biz, awayOn: e.target.checked })}
                  className="h-5 w-5 accent-[#00a884]"
                />
              </label>
              <p className="mb-2 mt-0.5 text-xs text-muted-foreground">
                Sent outside these hours when the AI is OFF for a chat — max once per 12h per
                customer.
              </p>
              <div className="mb-2 flex items-center gap-2 text-sm">
                Timezone
                <Input
                  value={biz.timezone || ""}
                  onChange={(e) => onChange({ ...biz, timezone: e.target.value })}
                  disabled={!biz.awayOn}
                  placeholder="UTC"
                  className="w-52"
                />
              </div>
              <div className="mb-2 flex items-center gap-2 text-sm">
                Away from
                <Input
                  type="time"
                  value={biz.awayStart}
                  onChange={(e) => onChange({ ...biz, awayStart: e.target.value })}
                  disabled={!biz.awayOn}
                  className="w-28"
                />
                to
                <Input
                  type="time"
                  value={biz.awayEnd}
                  onChange={(e) => onChange({ ...biz, awayEnd: e.target.value })}
                  disabled={!biz.awayOn}
                  className="w-28"
                />
              </div>
              <textarea
                value={biz.awayText}
                onChange={(e) => onChange({ ...biz, awayText: e.target.value })}
                rows={3}
                disabled={!biz.awayOn}
                className="w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm outline-none disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[#00a884] dark:border-[#222d34]"
              />
            </div>
            <div className="rounded-xl border p-3 dark:border-[#222d34]">
              <p className="font-medium">💳 Payment instructions</p>
              <p className="mb-2 mt-0.5 text-xs text-muted-foreground">
                Added to order confirmations while an order is unpaid — how customers should pay you
                (a mobile-wallet number, bank details, a payment link…). Leave blank to skip.
              </p>
              <textarea
                value={biz.paymentNote || ""}
                onChange={(e) => onChange({ ...biz, paymentNote: e.target.value })}
                rows={2}
                maxLength={300}
                placeholder="Pay to account 0000000000 and reply with the screenshot."
                className="w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#00a884] dark:border-[#222d34]"
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={onSave}
            disabled={!biz || saving}
            className="gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Read-only 7-day metrics with a simple per-day bar chart. */
export function StatsDialog({
  open,
  onOpenChange,
  stats,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stats: Stats | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Last 7 days performance</DialogTitle>
        </DialogHeader>
        {!stats ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "Active conversations", value: stats.conversations },
                { label: "Messages received", value: stats.received },
                { label: "AI replies", value: stats.botSent },
                { label: "Your replies", value: stats.adminSent },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border p-3 dark:border-[#222d34]">
                  <p className="text-2xl font-bold text-[#008069] dark:text-[#25d366]">{s.value}</p>
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                </div>
              ))}
            </div>
            {stats.perDay.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Messages per day</p>
                <div className="flex h-24 items-end gap-1">
                  {stats.perDay.map((d) => {
                    const max = Math.max(...stats.perDay.map((x) => x.messages));
                    return (
                      <div
                        key={d.day}
                        className="flex min-w-0 flex-1 flex-col items-center gap-0.5"
                        title={`${d.day}: ${d.messages}`}
                      >
                        <span className="text-[9px] text-muted-foreground">{d.messages}</span>
                        <div
                          className="w-full rounded-t bg-[#00a884]"
                          style={{ height: `${Math.max(4, (d.messages / max) * 72)}px` }}
                        />
                        <span className="text-[9px] text-muted-foreground">{d.day.slice(8)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
