"use client";

// Admin → Features: switch whole modules on or off. The inbox itself is always
// on; everything here is a bolt-on that some installs simply don't want.
//
// Switching a module off is a real kill switch, not just a hidden menu: the
// pages 404, the APIs 404, and the webhook stops acting on its messages. Data is
// never deleted, so flipping it back on restores everything exactly as it was.
import * as React from "react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Loader2,
  ShoppingBag,
  MessageSquare,
  ClipboardList,
  QrCode,
  Info,
  Bot,
  ShieldAlert,
} from "lucide-react";
import { CARD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { useConfig } from "@/components/admin/config-provider";

const KEYS = ["aiAutoReplyOn", "chargeGuardOn", "commerceOn", "formsOn", "growthOn"];

export function FeaturesManager() {
  const cfg = useConfig();
  const dirty = cfg.hasEdits(KEYS);
  const saving = cfg.savingKey === KEYS[0];

  // These switches default to ON, so "off" must be stored as the literal
  // "false" — an empty value would read as "unset" and fall back to the default.
  const isOn = (key: string) => cfg.displayVal(key) !== "false";
  const setOn = (key: string, v: boolean) => cfg.setEdit(key, v ? "true" : "false");

  return (
    <div className="space-y-4">
      <section className={cn(CARD, "p-5 sm:p-6")}>
        <h2 className="text-base font-semibold tracking-tight">Modules</h2>
        <p className="mt-0.5 mb-4 text-[13px] leading-relaxed text-muted-foreground">
          Turn off what you don&apos;t use to keep the app focused. Nothing is deleted — switching a
          module back on restores it exactly as it was.
        </p>

        <div className="space-y-2.5">
          <ModuleRow
            icon={<MessageSquare className="h-4.5 w-4.5" />}
            title="Team inbox"
            desc="Chats, assignment, templates, broadcasts and manual replies. This is the core product."
            checked
            locked
          />
          <ModuleRow
            icon={<Bot className="h-4.5 w-4.5" />}
            title="AI auto-reply"
            desc="Global master switch for automated AI replies (n8n, custom webhook, and Direct LLM). Off immediately stops AI on every chat at once without editing chats one by one; away messages and manual replies still work."
            checked={isOn("aiAutoReplyOn")}
            onChange={(v) => setOn("aiAutoReplyOn", v)}
          />
          <ModuleRow
            icon={<ShieldAlert className="h-4.5 w-4.5" />}
            title="WhatsApp charge warning"
            desc="Shows a confirmation modal whenever a send may incur Meta Cloud API charges (outside the 24-hour free customer window, paid Meta templates/broadcasts, or past the monthly free service tier). Offers a free 'Open in WhatsApp Business' button, Cancel, or explicit Force Send."
            checked={isOn("chargeGuardOn")}
            onChange={(v) => setOn("chargeGuardOn", v)}
          />
          <ModuleRow
            icon={<ShoppingBag className="h-4.5 w-4.5" />}
            title="Commerce"
            desc="Product catalog, orders, public product links and the /shop storefront. Off hides Products & Orders from the menu, disables the ＋ Product button in chats, 404s every product link, and stops order buttons in WhatsApp from creating orders."
            checked={isOn("commerceOn")}
            onChange={(v) => setOn("commerceOn", v)}
          />
          <ModuleRow
            icon={<ClipboardList className="h-4.5 w-4.5" />}
            title="Forms & booking"
            desc="Chat forms that ask questions one at a time and save answers to the contact, plus appointment booking with automatic reminders. Off stops the triggers from firing and hides the admin screens."
            checked={isOn("formsOn")}
            onChange={(v) => setOn("formsOn", v)}
          />
          <ModuleRow
            icon={<QrCode className="h-4.5 w-4.5" />}
            title="Growth"
            desc="Tracked click-to-chat links, printable QR codes, the embeddable website button, and lead-source attribution (including Click-to-WhatsApp ads). Off stops the short links redirecting, serves an empty widget script, and hides the admin screens."
            checked={isOn("growthOn")}
            onChange={(v) => setOn("growthOn", v)}
          />
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-lg border bg-black/2 p-2.5 text-[12px] text-muted-foreground dark:border-[#222d34] dark:bg-white/2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Customers who already have a product link saved will see &ldquo;not found&rdquo; while
          Commerce is off.
        </div>

        <div className="mt-5 border-t pt-4">
          <Button
            onClick={() => cfg.saveKeys(KEYS)}
            disabled={saving || !dirty}
            className={cn(PRIMARY_BTN, "gap-1.5 disabled:opacity-50")}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{" "}
            {dirty ? "Save changes" : "Saved"}
          </Button>
        </div>
      </section>
    </div>
  );
}

function ModuleRow({
  icon,
  title,
  desc,
  checked,
  onChange,
  locked,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  checked: boolean;
  onChange?: (v: boolean) => void;
  locked?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border p-3.5 transition dark:border-[#222d34]",
        locked && "opacity-70",
      )}
    >
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#00a884]/12 text-[#008069] dark:text-[#25d366]">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
          {title}
          {locked && (
            <span className="rounded-full bg-black/6 px-2 py-0.5 text-[10px] font-medium text-muted-foreground dark:bg-white/10">
              Always on
            </span>
          )}
        </p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{desc}</p>
      </div>
      <Switch
        checked={checked}
        disabled={locked}
        onCheckedChange={(v) => onChange?.(!!v)}
        className="mt-0.5 shrink-0 data-checked:bg-[#00a884]"
      />
    </div>
  );
}
