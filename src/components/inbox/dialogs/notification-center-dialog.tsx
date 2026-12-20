"use client";

// Per-user Notification Center modal inside the Inbox:
//   - One-tap enable/disable push + sound chime toggle
//   - Lock-screen readiness pills + 5s delayed lock-screen test (only rings your own devices)
//   - Routing scope (All chats / Mine & unassigned / Handoffs only) & Quiet hours
//   - Enrolled device list with 1-click Revoke
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Loader2,
  Lock,
  Moon,
  Smartphone,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  getCurrentPushEndpoint,
  getLockScreenReadiness,
  playNotificationSound,
  revokePushDevice,
} from "@/lib/notifications";
import type { NotifyScope, UserNotifyPrefs } from "@/server/notifications/prefs";

type MyDevice = {
  endpoint: string;
  deviceLabel?: string;
  updatedAt?: string;
  lastSuccessAt?: string;
};

const SCOPES: { value: NotifyScope; label: string; hint: string }[] = [
  { value: "all", label: "All chats", hint: "Every incoming customer message" },
  { value: "mine", label: "Mine & unassigned", hint: "Skip chats assigned to other teammates" },
  { value: "handoff", label: "Handoffs only", hint: "Only when a customer asks for a human" },
];

export function NotificationCenterDialog({
  open,
  onOpenChange,
  notify,
  onToggleNotify,
  onCurrentDeviceRevoked,
  soundOn,
  onToggleSound,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notify: boolean;
  onToggleNotify: () => Promise<void> | void;
  onCurrentDeviceRevoked?: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
}) {
  const [draft, setDraft] = React.useState<UserNotifyPrefs | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [togglingPush, setTogglingPush] = React.useState(false);
  const [testingLocked, setTestingLocked] = React.useState(false);

  const { data, refetch } = useQuery({
    queryKey: ["my-notify-prefs"],
    enabled: open,
    queryFn: async () => {
      const [readiness, myEndpoint, res] = await Promise.all([
        getLockScreenReadiness(),
        getCurrentPushEndpoint(),
        fetch("/api/notifications/prefs", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null,
        ),
      ]);
      return {
        readiness,
        myEndpoint,
        prefs: (res?.prefs || {
          scope: "all",
          quietOn: false,
          quietStart: "22:00",
          quietEnd: "08:00",
          urgentBypassQuiet: true,
        }) as UserNotifyPrefs,
        devices: Array.isArray(res?.devices) ? (res.devices as MyDevice[]) : [],
      };
    },
  });

  const prefs = draft ??
    data?.prefs ?? {
      scope: "all" as NotifyScope,
      quietOn: false,
      quietStart: "22:00",
      quietEnd: "08:00",
      urgentBypassQuiet: true,
    };
  const readiness = data?.readiness;
  const devices = data?.devices ?? [];
  const myEndpoint = data?.myEndpoint ?? "";

  const handleTogglePush = async () => {
    setTogglingPush(true);
    try {
      await onToggleNotify();
      await refetch();
    } finally {
      setTogglingPush(false);
    }
  };

  const savePrefs = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/notifications/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(prefs),
      });
      if (res.ok) {
        setDraft(null);
        await refetch();
        toast.success("Notification preferences saved");
      } else {
        toast.error("Could not save preferences");
      }
    } finally {
      setSaving(false);
    }
  };

  const testLockScreen = async () => {
    setTestingLocked(true);
    try {
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", delaySec: 5, target: "me" }),
      });
      if (res.ok) {
        toast.success("Lock your screen now — alert arrives in 5 seconds!");
      } else {
        toast.error("Could not schedule test alert");
      }
    } finally {
      setTestingLocked(false);
    }
  };

  const removeDevice = async (endpoint: string) => {
    if (await revokePushDevice(endpoint)) {
      if (myEndpoint && endpoint === myEndpoint) onCurrentDeviceRevoked?.();
      toast.success("Device removed");
      await refetch();
    } else {
      toast.error("Could not remove device");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setDraft(null);
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-[#00a884]" /> Notification settings
          </DialogTitle>
          <DialogDescription>
            Control lock-screen push alerts, sound chimes, quiet hours, and enrolled devices.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* This device push + sound */}
          <div className="space-y-2.5 rounded-xl border p-3.5 dark:border-[#222d34]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {notify ? (
                  <Bell className="h-4 w-4 text-[#00a884]" />
                ) : (
                  <BellOff className="h-4 w-4 text-muted-foreground" />
                )}
                <div>
                  <p className="text-sm font-medium">Lock-screen push (this device)</p>
                  <p className="text-[11px] text-muted-foreground">
                    {notify ? "Active — wakes phone even when closed" : "Off on this browser"}
                  </p>
                </div>
              </div>
              <Switch
                checked={notify}
                disabled={togglingPush}
                onCheckedChange={() => void handleTogglePush()}
                className="data-checked:bg-[#00a884]"
              />
            </div>

            <div className="flex items-center justify-between gap-3 border-t pt-2.5 dark:border-[#222d34]">
              <div className="flex items-center gap-2.5">
                {soundOn ? (
                  <Volume2 className="h-4 w-4 text-[#00a884]" />
                ) : (
                  <VolumeX className="h-4 w-4 text-muted-foreground" />
                )}
                <div>
                  <p className="text-sm font-medium">In-app chime sound</p>
                  <p className="text-[11px] text-muted-foreground">
                    Plays instantly when a message arrives
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {soundOn && (
                  <button
                    type="button"
                    onClick={() => playNotificationSound()}
                    className="text-[11px] font-medium text-[#008069] hover:underline dark:text-[#25d366]"
                  >
                    Test
                  </button>
                )}
                <Switch
                  checked={soundOn}
                  onCheckedChange={onToggleSound}
                  className="data-checked:bg-[#00a884]"
                />
              </div>
            </div>

            {notify && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={testLockScreen}
                disabled={testingLocked}
                className="w-full gap-1.5"
              >
                {testingLocked ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                Test on locked screen (5s delay)
              </Button>
            )}

            {readiness && (!readiness.https || (readiness.isIOS && !readiness.standalone)) && (
              <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {!readiness.https
                  ? "Web Push requires HTTPS to work on phones."
                  : "On iPhone/iPad, tap Share → Add to Home Screen first, then open the installed app to receive locked-screen push alerts."}
              </p>
            )}
          </div>

          {/* Scope */}
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Notify me for
            </p>
            <div className="space-y-1.5">
              {SCOPES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setDraft({ ...prefs, scope: s.value })}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                    prefs.scope === s.value
                      ? "border-[#00a884] bg-[#00a884]/10"
                      : "hover:bg-muted dark:border-[#222d34]"
                  }`}
                >
                  <div>
                    <p className="text-sm font-medium">{s.label}</p>
                    <p className="text-[11px] text-muted-foreground">{s.hint}</p>
                  </div>
                  {prefs.scope === s.value && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00a884]" />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Quiet hours */}
          <div className="rounded-xl border p-3.5 dark:border-[#222d34]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Moon className="h-4 w-4 text-[#00a884]" />
                <div>
                  <p className="text-sm font-medium">Quiet hours</p>
                  <p className="text-[11px] text-muted-foreground">
                    Pause push alerts overnight (business timezone)
                  </p>
                </div>
              </div>
              <Switch
                checked={prefs.quietOn}
                onCheckedChange={(v) => setDraft({ ...prefs, quietOn: !!v })}
                className="data-checked:bg-[#00a884]"
              />
            </div>

            {prefs.quietOn && (
              <div className="mt-3 space-y-2.5 border-t pt-3 dark:border-[#222d34]">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-muted-foreground">From</label>
                    <Input
                      type="time"
                      value={prefs.quietStart}
                      onChange={(e) => setDraft({ ...prefs, quietStart: e.target.value })}
                      className="h-9"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-muted-foreground">Until</label>
                    <Input
                      type="time"
                      value={prefs.quietEnd}
                      onChange={(e) => setDraft({ ...prefs, quietEnd: e.target.value })}
                      className="h-9"
                    />
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={prefs.urgentBypassQuiet}
                    onChange={(e) => setDraft({ ...prefs, urgentBypassQuiet: e.target.checked })}
                    className="h-4 w-4 accent-[#00a884]"
                  />
                  Still ring when a customer requests a human agent
                </label>
              </div>
            )}
          </div>

          {draft && (
            <Button
              type="button"
              onClick={savePrefs}
              disabled={saving}
              className="w-full gap-1.5 bg-[#00a884] text-white hover:bg-[#008f72]"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save preferences
            </Button>
          )}

          {/* My devices */}
          {devices.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Smartphone className="h-3.5 w-3.5" /> Your enrolled devices ({devices.length})
              </p>
              <div className="space-y-1.5">
                {devices.map((d) => (
                  <div
                    key={d.endpoint}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs dark:border-[#222d34]"
                  >
                    <div className="min-w-0">
                      <span className="font-medium">{d.deviceLabel || "Browser device"}</span>
                      {myEndpoint && d.endpoint === myEndpoint && (
                        <span className="ml-1.5 rounded bg-[#00a884]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#008069] dark:text-[#25d366]">
                          This device
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeDevice(d.endpoint)}
                      aria-label="Remove device"
                      className="rounded-full p-1 text-muted-foreground hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
