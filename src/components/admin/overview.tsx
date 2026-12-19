"use client";

// Admin landing: master AI kill switch, setup checklist that links to each
// section (with a live "configured?" tick from the shared config), plus the
// one manual Meta-webhook step.
import Link from "next/link";
import { toast } from "sonner";
import { Bot, CheckCircle2, Circle, Power, ShieldAlert } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { CARD } from "@/components/admin/admin-ui";
import { useConfig } from "@/components/admin/config-provider";

const CHECK: { title: string; href: string; key: string; desc: string }[] = [
  {
    title: "WhatsApp / Meta",
    href: "/admin/whatsapp",
    key: "whatsappToken",
    desc: "Access token + phone ID · required",
  },
  {
    title: "Image hosting",
    href: "/admin/cloudinary",
    key: "cloudinaryCloudName",
    desc: "Cloudinary · required",
  },
  { title: "Branding", href: "/admin/branding", key: "appName", desc: "App name & header" },
  {
    title: "Notifications",
    href: "/admin/notifications",
    key: "vapidPublicKey",
    desc: "Push · optional",
  },
  { title: "Google login", href: "/admin/google", key: "googleClientId", desc: "OAuth · optional" },
  {
    title: "Account linking",
    href: "/admin/linking",
    key: "accountLinkApi",
    desc: "Advanced · optional",
  },
];

export function Overview() {
  const cfg = useConfig();
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const aiOn = cfg.displayVal("aiAutoReplyOn") !== "false";
  const aiSaving = cfg.savingKey === "aiAutoReplyOn";
  const chargeGuardOn = cfg.displayVal("chargeGuardOn") !== "false";
  const chargeGuardSaving = cfg.savingKey === "chargeGuardOn";

  const toggleGlobalAi = async (next: boolean) => {
    const ok = await cfg.savePatch({ aiAutoReplyOn: next ? "true" : "false" });
    if (ok) {
      toast.success(
        next
          ? "AI auto-reply enabled — chats follow their individual AI toggles"
          : "AI auto-reply forced OFF for all chats",
      );
    }
  };

  const toggleChargeGuard = async (next: boolean) => {
    const ok = await cfg.savePatch({ chargeGuardOn: next ? "true" : "false" });
    if (ok) {
      toast.success(
        next
          ? "WhatsApp charge protection enabled — agents get a warning modal before billable sends"
          : "WhatsApp charge warning disabled",
      );
    }
  };

  return (
    <div className="space-y-5">
      <div
        className={cn(
          CARD,
          "p-5 sm:p-6",
          !aiOn &&
            "border-amber-400/50 bg-amber-50/70 dark:border-amber-500/35 dark:bg-amber-950/20",
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                aiOn
                  ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]"
                  : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
              )}
            >
              {aiOn ? <Bot className="h-4.5 w-4.5" /> : <Power className="h-4.5 w-4.5" />}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[15px] font-semibold tracking-tight">AI auto-reply</p>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    aiOn
                      ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]"
                      : "bg-amber-500/20 text-amber-800 dark:text-amber-300",
                  )}
                >
                  {aiOn ? "Active" : "Forced OFF globally"}
                </span>
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {aiOn
                  ? "Master switch across every chat. Turn this off to immediately stop all AI auto-replies (n8n, custom webhook, and Direct LLM) without turning off each chat one by one."
                  : "All AI auto-replies are stopped across every chat. Customers still arrive in the inbox for manual replies; per-chat AI settings are preserved."}
              </p>
            </div>
          </div>
          <Switch
            checked={aiOn}
            disabled={!cfg.ready || aiSaving}
            onCheckedChange={(v) => toggleGlobalAi(!!v)}
            aria-label="Toggle AI auto-reply globally"
            className="mt-1 shrink-0 data-checked:bg-[#00a884]"
          />
        </div>
      </div>

      <div className={cn(CARD, "p-5 sm:p-6")}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                chargeGuardOn
                  ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]"
                  : "bg-muted text-muted-foreground",
              )}
            >
              <ShieldAlert className="h-4.5 w-4.5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[15px] font-semibold tracking-tight">WhatsApp charge warning</p>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    chargeGuardOn
                      ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {chargeGuardOn ? "Protected" : "Off"}
                </span>
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                Warns before sending any message that may incur Meta Cloud API charges (outside the
                24-hour customer window, Meta template broadcasts, or over the monthly free service
                tier), with a one-click option to open WhatsApp Business for free or Force Send.
              </p>
            </div>
          </div>
          <Switch
            checked={chargeGuardOn}
            disabled={!cfg.ready || chargeGuardSaving}
            onCheckedChange={(v) => toggleChargeGuard(!!v)}
            aria-label="Toggle WhatsApp Cloud API charge warning"
            className="mt-1 shrink-0 data-checked:bg-[#00a884]"
          />
        </div>
      </div>

      <div className={cn(CARD, "p-5 sm:p-6")}>
        <p className="mb-3 text-[15px] font-semibold tracking-tight">Setup</p>
        <div className="grid gap-0.5">
          {CHECK.map((s) => {
            const done = cfg.isSet(s.key);
            return (
              <Link
                key={s.href}
                href={s.href}
                className="flex items-center gap-3 rounded-md px-2.5 py-2 text-[14px] transition hover:bg-muted"
              >
                {done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00a884]" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-muted-foreground/40" />
                )}
                <span className="min-w-0 flex-1 truncate font-medium">{s.title}</span>
                <span className="hidden shrink-0 text-[12px] text-muted-foreground sm:inline">
                  {s.desc}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      <div
        className={cn(
          CARD,
          "border-amber-300/40 bg-amber-50 p-5 dark:border-amber-500/30 dark:bg-amber-950/20",
        )}
      >
        <p className="mb-1.5 text-[14px] font-semibold">📌 Meta webhook (one manual step)</p>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          In Meta → WhatsApp → Configuration → Webhook, set the Callback URL to{" "}
          <code className="break-all rounded bg-foreground/10 px-1">{origin}/api/wa-webhook</code>,
          the Verify token to the same value as your WhatsApp verify token, and subscribe the{" "}
          <b>messages</b> field.
        </p>
      </div>
    </div>
  );
}
