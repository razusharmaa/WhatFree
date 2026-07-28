"use client";

// Admin landing: a setup checklist that links to each section (with a live
// "configured?" tick from the shared config) plus the one manual Meta-webhook step.
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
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
  return (
    <div className="space-y-5">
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
