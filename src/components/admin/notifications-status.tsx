"use client";

// Admin → Notifications diagnostics & multi-channel management:
//   1. Lock-screen readiness checklist + 5s delayed lock-screen test button
//   2. Optional unkillable external fallback channels (Telegram Bot & ntfy/Webhook)
//   3. Enrolled devices table (with 1-click revoke) + 7-day delivery health log
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  Smartphone,
  Trash2,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CARD, FIELD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { useConfig } from "@/components/admin/config-provider";
import { cn } from "@/lib/utils";
import {
  getCurrentPushEndpoint,
  getLockScreenReadiness,
  revokePushDevice,
  subscribeDevicePush,
  syncDevicePush,
  unsubscribeDevicePush,
} from "@/lib/notifications";

type DeviceRow = {
  endpoint: string;
  username?: string;
  deviceLabel?: string;
  updatedAt?: string;
  lastSuccessAt?: string;
  consecutiveFailures?: number;
  lastError?: string;
};

type LogRow = {
  id: string;
  kind: "message" | "handoff" | "test";
  title: string;
  sent: number;
  failed: number;
  pruned: number;
  skipped: number;
  channels: { channel: string; ok: boolean; error?: string }[];
  latencyMs: number;
  errors: string[];
  createdAt: string;
};

const CHANNEL_KEYS = [
  "notifyTelegramOn",
  "notifyTelegramBotToken",
  "notifyTelegramChatId",
  "notifyWebhookOn",
  "notifyWebhookUrl",
  "notifyWebhookSecret",
];

function shortTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function CheckPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        ok
          ? "border-[#00a884]/30 bg-[#00a884]/10 text-[#008069] dark:text-[#25d366]"
          : "border-amber-400/40 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-300",
      )}
    >
      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
      {label}
    </span>
  );
}

export function NotificationsStatus() {
  const cfg = useConfig();
  const [busy, setBusy] = React.useState(false);
  const [testing, setTesting] = React.useState<"" | "now" | "locked" | "telegram" | "webhook">("");
  const [editingSecret, setEditingSecret] = React.useState<Set<string>>(new Set());

  const { data, refetch } = useQuery({
    queryKey: ["push-status"],
    queryFn: async () => {
      const [readiness, deviceOn, myEndpoint, res] = await Promise.all([
        getLockScreenReadiness(),
        syncDevicePush().catch(() => false),
        getCurrentPushEndpoint(),
        fetch("/api/push/subscribe", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      return {
        readiness,
        deviceOn,
        myEndpoint,
        count: typeof res?.count === "number" ? (res.count as number) : 0,
        devices: Array.isArray(res?.devices) ? (res.devices as DeviceRow[]) : [],
        logs: Array.isArray(res?.logs) ? (res.logs as LogRow[]) : [],
      };
    },
  });

  const readiness = data?.readiness;
  const supported = readiness?.supported ?? true;
  const deviceOn = data?.deviceOn ?? false;
  const count = data?.count ?? 0;
  const devices = data?.devices ?? [];
  const logs = data?.logs ?? [];
  const myEndpoint = data?.myEndpoint ?? "";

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

  const sendTest = async (delaySec = 0) => {
    setTesting(delaySec > 0 ? "locked" : "now");
    try {
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", delaySec, target: "all" }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        scheduled?: boolean;
        sent?: number;
        total?: number;
        pruned?: number;
        channels?: { channel: string; ok: boolean }[];
        errors?: string[];
      };
      if (d.scheduled) {
        toast.success(`Lock your phone screen now — test alert fires in ${delaySec} seconds!`);
        setTimeout(() => void refetch(), (delaySec + 2) * 1000);
      } else if (d.ok) {
        const ch = (d.channels || [])
          .filter((c) => c.ok)
          .map((c) => c.channel)
          .join(", ");
        toast.success(
          `Test sent: ${d.sent ?? 0}/${d.total ?? 0} push device(s)${ch ? ` + ${ch}` : ""}${d.pruned ? ` (${d.pruned} stale removed)` : ""}`,
        );
        await refetch();
      } else {
        toast.error(
          (d.errors || []).join(" · ") ||
            "No devices or external channels delivered — enable push on this device first.",
        );
        await refetch();
      }
    } catch {
      toast.error("Could not send test push");
    } finally {
      setTesting("");
    }
  };

  const testChannel = async (channel: "telegram" | "webhook") => {
    setTesting(channel);
    try {
      const payload =
        channel === "telegram"
          ? {
              action: "test-channel",
              channel,
              botToken: cfg.displayVal("notifyTelegramBotToken", true),
              chatId: cfg.displayVal("notifyTelegramChatId"),
            }
          : {
              action: "test-channel",
              channel,
              url: cfg.displayVal("notifyWebhookUrl"),
              secret: cfg.displayVal("notifyWebhookSecret", true),
            };
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (d.ok)
        toast.success(`✓ ${channel === "telegram" ? "Telegram" : "Webhook / ntfy"} alert sent!`);
      else toast.error(d.error || "Test failed");
    } catch {
      toast.error("Test request failed");
    } finally {
      setTesting("");
    }
  };

  const revoke = async (endpoint: string) => {
    if (await revokePushDevice(endpoint)) {
      toast.success("Device removed");
      await refetch();
    } else {
      toast.error("Could not remove device");
    }
  };

  const tgOn = cfg.displayVal("notifyTelegramOn") === "true";
  const whOn = cfg.displayVal("notifyWebhookOn") === "true";
  const channelDirty = cfg.hasEdits(CHANNEL_KEYS);
  const channelSaving = cfg.savingKey === CHANNEL_KEYS[0];

  const renderSecretField = (key: string, label: string, placeholder: string, help?: string) => {
    const isSet = cfg.isSet(key);
    const isEd = editingSecret.has(key);
    return (
      <div className="flex flex-col gap-1.5">
        <label className="px-0.5 text-[13px] font-medium text-foreground/80">{label}</label>
        {isSet && !isEd ? (
          <div className="flex h-10 items-center justify-between gap-2 rounded-md border bg-muted/30 px-3">
            <span className="flex items-center gap-2 text-[14px]">
              <Check className="h-4 w-4 text-[#00a884]" />
              <span className="text-muted-foreground">Configured</span>
            </span>
            <button
              type="button"
              onClick={() => setEditingSecret((s) => new Set(s).add(key))}
              className="text-[13px] font-medium text-foreground/70 hover:text-foreground hover:underline"
            >
              Edit
            </button>
          </div>
        ) : (
          <>
            <Input
              type="password"
              className={FIELD}
              placeholder={isSet ? "Enter a new value" : placeholder}
              value={cfg.displayVal(key, true)}
              onChange={(e) => cfg.setEdit(key, e.target.value)}
            />
            {isSet && (
              <button
                type="button"
                onClick={() => {
                  cfg.clearEdit(key);
                  setEditingSecret((s) => {
                    const n = new Set(s);
                    n.delete(key);
                    return n;
                  });
                }}
                className="self-start text-[12px] text-muted-foreground hover:underline"
              >
                Cancel — keep existing value
              </button>
            )}
          </>
        )}
        {help && <p className="px-0.5 text-[12px] text-muted-foreground">{help}</p>}
      </div>
    );
  };

  return (
    <div className="mb-5 space-y-5">
      {/* 1. Lock-screen readiness & live testing */}
      <section className={cn(CARD, "p-5 sm:p-6")}>
        <div className="mb-1 flex items-center gap-2">
          <Bell className="h-5 w-5 text-[#00a884]" />
          <h2 className="text-base font-semibold tracking-tight">
            Lock-screen &amp; instant notifications
          </h2>
        </div>
        <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
          Uses high-urgency Web Push + Declarative 8030 (24h Doze TTL, automatic retry, message
          stacking, and lock-screen Reply / Mark read actions) plus live SSE in open tabs.
        </p>

        {readiness && (
          <div className="mb-4 flex flex-wrap gap-2">
            <CheckPill
              ok={readiness.https}
              label={readiness.https ? "HTTPS ready" : "Needs HTTPS"}
            />
            <CheckPill
              ok={readiness.swActive}
              label={readiness.swActive ? "Service Worker active" : "SW not registered"}
            />
            <CheckPill
              ok={readiness.permission === "granted"}
              label={
                readiness.permission === "granted"
                  ? "Permission granted"
                  : readiness.permission === "denied"
                    ? "Blocked in browser"
                    : "Permission needed"
              }
            />
            <CheckPill
              ok={readiness.standalone || (!readiness.isIOS && !readiness.isAndroid)}
              label={
                readiness.standalone
                  ? "Installed as PWA"
                  : readiness.isIOS
                    ? "iOS: Add to Home Screen required"
                    : readiness.isAndroid
                      ? "Install app for best Doze wakeup"
                      : "Desktop browser"
              }
            />
          </div>
        )}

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
                    ? "Subscribed & synced"
                    : "Not enabled yet"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border p-3.5 dark:border-[#222d34]">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]">
              <Smartphone className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium">Team devices</p>
              <p className="text-xs text-muted-foreground">
                {count} enrolled device{count === 1 ? "" : "s"}
                {tgOn ? " · Telegram ON" : ""}
                {whOn ? " · Webhook ON" : ""}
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
            onClick={() => sendTest(0)}
            disabled={testing !== "" || (count === 0 && !tgOn && !whOn)}
            className="h-9 gap-1.5 rounded-md px-4"
          >
            {testing === "now" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Test now
          </Button>

          <Button
            variant="outline"
            onClick={() => sendTest(5)}
            disabled={testing !== "" || (count === 0 && !tgOn && !whOn)}
            className="h-9 gap-1.5 rounded-md px-4"
          >
            {testing === "locked" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
            Test on locked screen (5s delay)
          </Button>
        </div>

        <div className="mt-3 space-y-1 text-[12px] text-muted-foreground">
          <p>
            <b>Android (Xiaomi / Oppo / Vivo / Samsung):</b> install the app to Home Screen and set
            Browser / App Battery to <b>Unrestricted</b> so Doze never delays push alerts.
          </p>
          <p>
            <b>iPhone / iPad:</b> tap Share → <b>Add to Home Screen</b>, open the installed app,
            then tap Enable above.
          </p>
        </div>
      </section>

      {/* 2. External unkillable fallback channels (Telegram + ntfy / webhook) */}
      <section className={cn(CARD, "p-5 sm:p-6")}>
        <div className="mb-1 flex items-center gap-2">
          <Zap className="h-5 w-5 text-[#00a884]" />
          <h2 className="text-base font-semibold tracking-tight">
            External lock-screen channels (optional)
          </h2>
        </div>
        <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
          Native apps like <b>Telegram</b> or <b>ntfy</b> pierce every OEM battery saver and iOS
          restriction automatically. Runs alongside Web Push in parallel with a 5s timeout.
        </p>

        <div className="space-y-4">
          {/* Telegram Bot */}
          <div className="rounded-xl border p-4 dark:border-[#222d34]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <MessageSquare className="h-4.5 w-4.5 text-[#00a884]" />
                <div>
                  <p className="text-sm font-semibold">Telegram Bot alerts</p>
                  <p className="text-xs text-muted-foreground">
                    Create a bot via @BotFather, send it a message, and paste its token + your chat
                    or group ID.
                  </p>
                </div>
              </div>
              <Switch
                checked={tgOn}
                onCheckedChange={(v) => cfg.setEdit("notifyTelegramOn", v ? "true" : "")}
                className="shrink-0 data-checked:bg-[#00a884]"
              />
            </div>
            {(tgOn || cfg.isSet("notifyTelegramBotToken")) && (
              <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                {renderSecretField(
                  "notifyTelegramBotToken",
                  "Bot token",
                  "123456:ABC-DEF…",
                  "Encrypted at rest in MongoDB.",
                )}
                <div className="flex flex-col gap-1.5">
                  <label className="px-0.5 text-[13px] font-medium text-foreground/80">
                    Chat or Group ID
                  </label>
                  <Input
                    className={FIELD}
                    placeholder="-1001234567890 or 987654321"
                    value={cfg.displayVal("notifyTelegramChatId")}
                    onChange={(e) => cfg.setEdit("notifyTelegramChatId", e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => testChannel("telegram")}
                    disabled={testing !== ""}
                    className="mt-1 w-fit gap-1.5"
                  >
                    {testing === "telegram" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Test Telegram
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* ntfy / Generic Webhook */}
          <div className="rounded-xl border p-4 dark:border-[#222d34]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Globe className="h-4.5 w-4.5 text-[#00a884]" />
                <div>
                  <p className="text-sm font-semibold">ntfy / Custom push webhook</p>
                  <p className="text-xs text-muted-foreground">
                    Paste an <b>ntfy.sh/your-secret-topic</b> (or self-hosted ntfy) URL for native
                    high-priority mobile wakeups, or any JSON webhook endpoint.
                  </p>
                </div>
              </div>
              <Switch
                checked={whOn}
                onCheckedChange={(v) => cfg.setEdit("notifyWebhookOn", v ? "true" : "")}
                className="shrink-0 data-checked:bg-[#00a884]"
              />
            </div>
            {(whOn || cfg.isSet("notifyWebhookUrl")) && (
              <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label className="px-0.5 text-[13px] font-medium text-foreground/80">
                    Endpoint URL
                  </label>
                  <Input
                    className={FIELD}
                    placeholder="https://ntfy.sh/my-private-topic"
                    value={cfg.displayVal("notifyWebhookUrl")}
                    onChange={(e) => cfg.setEdit("notifyWebhookUrl", e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => testChannel("webhook")}
                    disabled={testing !== ""}
                    className="mt-1 w-fit gap-1.5"
                  >
                    {testing === "webhook" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Test webhook
                  </Button>
                </div>
                {renderSecretField(
                  "notifyWebhookSecret",
                  "Authorization token (optional)",
                  "Bearer token or ntfy tk_…",
                  "Sent as the Authorization header.",
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 border-t pt-4">
          <Button
            onClick={async () => {
              await cfg.saveKeys(CHANNEL_KEYS);
              setEditingSecret(new Set());
              await refetch();
            }}
            disabled={channelSaving || !channelDirty}
            className={cn(PRIMARY_BTN, "gap-1.5 disabled:opacity-50")}
          >
            {channelSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {channelDirty ? "Save channels" : "Saved"}
          </Button>
        </div>
      </section>

      {/* 3. Enrolled devices + Delivery health log */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={cn(CARD, "p-5")}>
          <div className="mb-3 flex items-center gap-2">
            <Smartphone className="h-4.5 w-4.5 text-[#00a884]" />
            <h3 className="text-sm font-semibold">Enrolled devices ({devices.length})</h3>
          </div>
          {devices.length === 0 ? (
            <p className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
              No devices enrolled yet.
            </p>
          ) : (
            <div className="space-y-2">
              {devices.map((d) => {
                const isMine = myEndpoint && d.endpoint === myEndpoint;
                return (
                  <div
                    key={d.endpoint}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs dark:border-[#222d34]"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 font-medium">
                        <span className="truncate">{d.deviceLabel || "Browser device"}</span>
                        {d.username && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {d.username}
                          </span>
                        )}
                        {isMine && (
                          <span className="rounded bg-[#00a884]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#008069] dark:text-[#25d366]">
                            This device
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {d.lastSuccessAt
                          ? `Last delivered ${shortTime(d.lastSuccessAt)}`
                          : `Registered ${shortTime(d.updatedAt)}`}
                        {(d.consecutiveFailures || 0) > 0 && (
                          <span className="ml-1.5 text-amber-600 dark:text-amber-400">
                            · {d.consecutiveFailures} fail{d.consecutiveFailures === 1 ? "" : "s"}
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => revoke(d.endpoint)}
                      title="Revoke device"
                      aria-label="Revoke device"
                      className="rounded-full p-1.5 text-muted-foreground transition hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className={cn(CARD, "p-5")}>
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4.5 w-4.5 text-[#00a884]" />
            <h3 className="text-sm font-semibold">Recent delivery health (7d)</h3>
          </div>
          {logs.length === 0 ? (
            <p className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
              No dispatches recorded yet — send a test alert to verify.
            </p>
          ) : (
            <div className="space-y-2">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className="rounded-lg border px-3 py-2 text-xs dark:border-[#222d34]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{l.title || l.kind}</span>
                    <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock className="h-3 w-3" /> {shortTime(l.createdAt)} · {l.latencyMs}ms
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded bg-[#00a884]/15 px-1.5 py-0.5 font-medium text-[#008069] dark:text-[#25d366]">
                      Push {l.sent} ok
                    </span>
                    {l.failed > 0 && (
                      <span className="rounded bg-red-500/15 px-1.5 py-0.5 font-medium text-red-600 dark:text-red-400">
                        {l.failed} failed
                      </span>
                    )}
                    {l.skipped > 0 && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
                        {l.skipped} filtered
                      </span>
                    )}
                    {l.channels.map((c, i) => (
                      <span
                        key={i}
                        className={cn(
                          "rounded px-1.5 py-0.5 font-medium",
                          c.ok
                            ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]"
                            : "bg-red-500/15 text-red-600 dark:text-red-400",
                        )}
                      >
                        {c.channel} {c.ok ? "✓" : "✕"}
                      </span>
                    ))}
                  </div>
                  {l.errors.length > 0 && (
                    <p className="mt-1 truncate text-[11px] text-red-500">{l.errors.join(" · ")}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
