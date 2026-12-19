"use client";

// Live push diagnostics + one-tap device enrollment + real test push trigger
// shown on Admin → Notifications above the VAPID keys form.
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, BellOff, CheckCircle2, Loader2, Send, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CARD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import {
  isPushSupported,
  subscribeDevicePush,
  unsubscribeDevicePush,
  syncDevicePush,
} from "@/lib/notifications";

export function NotificationsStatus() {
  const [busy, setBusy] = React.useState(false);
  const [testing, setTesting] = React.useState(false);

  const { data, refetch } = useQuery({
    queryKey: ["push-status"],
    queryFn: async () => {
      const supported = isPushSupported();
      const [deviceOn, res] = await Promise.all([
        syncDevicePush().catch(() => false),
        fetch("/api/push/subscribe", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      return {
        supported,
        deviceOn,
        count: typeof res?.count === "number" ? (res.count as number) : null,
      };
    },
  });

  const supported = data?.supported ?? true;
  const deviceOn = data?.deviceOn ?? false;
  const count = data?.count ?? null;

  const toggleDevice = async () => {
    setBusy(true);
    const res = deviceOn ? await unsubscribeDevicePush() : await subscribeDevicePush();
    setBusy(false);
    if (res.ok) {
      toast.success(
        deviceOn ? "Notifications turned off on this device" : "Instant notifications enabled!",
      );
      await refetch();
    } else {
      toast.error(res.error || "Could not update notifications");
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test" }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        sent?: number;
        failed?: number;
        total?: number;
        pruned?: number;
        errors?: string[];
      };
      if (d.total === 0) {
        toast.error("No devices subscribed yet — enable notifications on this device first.");
      } else if (d.ok) {
        toast.success(
          `Test push sent to ${d.sent} of ${d.total} device${d.total === 1 ? "" : "s"}${d.pruned ? ` (${d.pruned} expired removed)` : ""}`,
        );
      } else {
        toast.error(
          `Push failed (${(d.errors || []).join(", ") || "check VAPID keys & re-enable on device"})`,
        );
      }
      await refetch();
    } catch {
      toast.error("Could not send test push");
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className={cn(CARD, "mb-5 p-5 sm:p-6")}>
      <div className="mb-1 flex items-center gap-2">
        <Bell className="h-5 w-5 text-[#00a884]" />
        <h2 className="text-base font-semibold tracking-tight">Instant notifications status</h2>
      </div>
      <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
        Push keys are auto-generated on first use. Open inbox tabs also receive messages immediately
        over a live stream with sound alerts, and enrolled devices receive high-priority push alerts
        even when the app is closed.
      </p>

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-3 rounded-xl border p-3.5 dark:border-[#222d34]">
          <span
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
              deviceOn
                ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]"
                : "bg-muted text-muted-foreground",
            )}
          >
            {deviceOn ? (
              <CheckCircle2 className="h-4.5 w-4.5" />
            ) : (
              <BellOff className="h-4.5 w-4.5" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">This device</p>
            <p className="text-xs text-muted-foreground">
              {!supported
                ? "Unsupported browser"
                : deviceOn
                  ? "Subscribed & ready"
                  : "Not enabled yet"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border p-3.5 dark:border-[#222d34]">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]">
            <Smartphone className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">Enrolled devices</p>
            <p className="text-xs text-muted-foreground">
              {count === null
                ? "Checking…"
                : `${count} device${count === 1 ? "" : "s"} receiving push alerts`}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          onClick={toggleDevice}
          disabled={busy || !supported}
          className={cn(deviceOn ? "" : PRIMARY_BTN, "h-9 gap-1.5 rounded-md px-4")}
          variant={deviceOn ? "outline" : "default"}
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : deviceOn ? (
            <BellOff className="h-4 w-4" />
          ) : (
            <Bell className="h-4 w-4" />
          )}
          {deviceOn ? "Disable on this device" : "Enable on this device"}
        </Button>

        <Button
          variant="outline"
          onClick={sendTest}
          disabled={testing || count === 0}
          className="h-9 gap-1.5 rounded-md px-4"
        >
          {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Send test notification
        </Button>
      </div>

      <p className="mt-3 text-[12px] text-muted-foreground">
        <b>iPhone / iPad tip:</b> tap Share → <b>Add to Home Screen</b> first, open the installed
        app, then tap Enable above (Apple requires installed PWAs for web push).
      </p>
    </section>
  );
}
