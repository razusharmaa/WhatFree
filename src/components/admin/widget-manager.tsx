"use client";

// Admin → Website widget (#52).
//
// Two halves: an INSTALL guide with a copy-paste snippet per framework, and the
// live configuration. The script is served (not bundled), so everything here
// takes effect on every embedding site without them redeploying.
import * as React from "react";
import { toast } from "sonner";
import {
  Loader2,
  Check,
  Globe,
  Copy,
  Code2,
  ExternalLink,
  CircleCheck,
  CircleAlert,
  Paintbrush,
  MousePointerClick,
  BarChart3,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CARD, FIELD, FIELD_TRIGGER, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";

type Widget = {
  active: boolean;
  greeting: string;
  buttonText: string;
  message: string;
  color: string;
  position: "right" | "left";
  delaySeconds: number;
  showOnMobile: boolean;
  linkCode: string;
};
type LinkOption = { id: string; code: string; name: string; active: boolean };

const COLORS = [
  { hex: "#25d366", name: "WhatsApp green" },
  { hex: "#00a884", name: "Teal" },
  { hex: "#008069", name: "Deep teal" },
  { hex: "#0ea5e9", name: "Sky" },
  { hex: "#6366f1", name: "Indigo" },
  { hex: "#ec4899", name: "Pink" },
  { hex: "#f97316", name: "Orange" },
  { hex: "#111827", name: "Near black" },
];

export function WidgetManager() {
  const [cfg, setCfg] = React.useState<Widget | null>(null);
  const [links, setLinks] = React.useState<LinkOption[]>([]);
  const [baseUrl, setBaseUrl] = React.useState("");
  const [businessNumber, setBusinessNumber] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);

  const load = React.useCallback(async () => {
    const [w, l] = await Promise.all([
      fetch("/api/widget")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch("/api/links")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);
    if (w) {
      setCfg(w.widget);
      setBaseUrl(w.baseUrl || "");
      setBusinessNumber(w.businessNumber || "");
      setDirty(false);
    }
    if (l) setLinks(l.links || []);
  }, []);
  React.useEffect(() => {
    load();
  }, [load]);

  const set = <K extends keyof Widget>(k: K, v: Widget[K]) => {
    setCfg((c) => (c ? { ...c, [k]: v } : c));
    setDirty(true);
  };

  const save = async () => {
    if (!cfg) return;
    setSaving(true);
    const res = await fetch("/api/widget", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cfg),
    });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.ok) {
      setCfg(d.widget);
      setDirty(false);
      toast.success("Widget saved");
    } else toast.error(d.error || "Could not save");
  };

  if (!cfg)
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );

  const src = `${baseUrl}/widget.js`;
  const live = cfg.active && !!businessNumber;

  return (
    <div className="space-y-4 pb-24">
      <StatusBar live={live} active={cfg.active} businessNumber={businessNumber} src={src} />

      <InstallGuide src={src} />

      <section className={cn(CARD, "p-4 sm:p-6")}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <Globe className="h-4 w-4 text-muted-foreground" /> Customise
            </h2>
            <p className="text-[12.5px] text-muted-foreground">
              Changes reach every site that embedded the script — no redeploy on their end.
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

        <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
          <div className="min-w-0 space-y-4">
            <Group icon={<Paintbrush className="h-3.5 w-3.5" />} title="Appearance">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Button text">
                  <Input
                    value={cfg.buttonText}
                    onChange={(e) => set("buttonText", e.target.value)}
                    maxLength={40}
                    className={cn(FIELD, "h-10")}
                  />
                </Field>
                <Field label="Position">
                  <Select
                    value={cfg.position}
                    onValueChange={(v) =>
                      set("position", (String(v) as Widget["position"]) || "right")
                    }
                  >
                    <SelectTrigger
                      className={cn(
                        "w-full justify-between",
                        FIELD_TRIGGER,
                        "data-[size=default]:h-10",
                      )}
                    >
                      <SelectValue>
                        {(v) => (String(v) === "left" ? "Bottom left" : "Bottom right")}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="right">Bottom right</SelectItem>
                      <SelectItem value="left">Bottom left</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Field label="Colour">
                <div className="flex flex-wrap items-center gap-2">
                  {COLORS.map((c) => {
                    const on = cfg.color.toLowerCase() === c.hex.toLowerCase();
                    return (
                      <button
                        key={c.hex}
                        onClick={() => set("color", c.hex)}
                        title={c.name}
                        aria-label={c.name}
                        aria-pressed={on}
                        style={{ background: c.hex }}
                        className={cn(
                          "relative h-9 w-9 rounded-full border border-black/10 transition dark:border-white/20",
                          on
                            ? "ring-2 ring-[#00a884] ring-offset-2 ring-offset-background"
                            : "hover:scale-110",
                        )}
                      >
                        {on && (
                          <Check className="absolute inset-0 m-auto h-4 w-4 text-white drop-shadow" />
                        )}
                      </button>
                    );
                  })}
                  <Input
                    value={cfg.color}
                    onChange={(e) => set("color", e.target.value)}
                    maxLength={7}
                    placeholder="#25d366"
                    className={cn(FIELD, "h-9 w-28 font-mono text-[13px] uppercase")}
                  />
                </div>
              </Field>
            </Group>

            <Group icon={<MousePointerClick className="h-3.5 w-3.5" />} title="Behaviour">
              <Field label="Greeting bubble" hint="Leave empty to show just the button.">
                <Input
                  value={cfg.greeting}
                  onChange={(e) => set("greeting", e.target.value)}
                  maxLength={200}
                  className={cn(FIELD, "h-10")}
                />
              </Field>

              <Field
                label="Prefilled message"
                hint={
                  <>
                    <code className="rounded bg-black/6 px-1 dark:bg-white/10">{"{page}"}</code>{" "}
                    becomes the page title, so you know what they were reading.
                  </>
                }
              >
                <Textarea
                  value={cfg.message}
                  onChange={(e) => set("message", e.target.value)}
                  rows={2}
                  maxLength={300}
                  className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Greeting delay">
                  <Select
                    value={String(cfg.delaySeconds)}
                    onValueChange={(v) => set("delaySeconds", parseInt(String(v), 10) || 0)}
                  >
                    <SelectTrigger
                      className={cn(
                        "w-full justify-between",
                        FIELD_TRIGGER,
                        "data-[size=default]:h-10",
                      )}
                    >
                      <SelectValue>
                        {(v) => (Number(v) === 0 ? "Immediately" : `After ${v} seconds`)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {[0, 2, 3, 5, 8, 12, 20].map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n === 0 ? "Immediately" : `After ${n} seconds`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <div className="flex items-end">
                  <label className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 dark:border-[#222d34]">
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium">Show on phones</span>
                      <span className="block text-[11px] text-muted-foreground">
                        Hide if it covers your mobile layout.
                      </span>
                    </span>
                    <Switch
                      checked={cfg.showOnMobile}
                      onCheckedChange={(v) => set("showOnMobile", !!v)}
                      className="shrink-0 data-checked:bg-[#00a884]"
                    />
                  </label>
                </div>
              </div>
            </Group>

            <Group icon={<BarChart3 className="h-3.5 w-3.5" />} title="Tracking">
              <Field
                label="Attribute chats to"
                hint="Without this, website chats look organic in your source stats."
              >
                <Select
                  value={cfg.linkCode || ""}
                  onValueChange={(v) => set("linkCode", String(v))}
                >
                  <SelectTrigger
                    className={cn(
                      "w-full justify-between sm:max-w-sm",
                      FIELD_TRIGGER,
                      "data-[size=default]:h-10",
                    )}
                  >
                    <SelectValue>
                      {(v) =>
                        !String(v)
                          ? "Don't track"
                          : links.find((l) => l.code === String(v))?.name || String(v)
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Don&apos;t track</SelectItem>
                    {links
                      .filter((l) => l.active)
                      .map((l) => (
                        <SelectItem key={l.code} value={l.code}>
                          {l.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Field>
              {links.length === 0 && (
                <p className="text-[11.5px] text-muted-foreground">
                  No tracked links yet — create one under <b>Links &amp; QR</b> first.
                </p>
              )}
            </Group>
          </div>

          <WidgetPreview cfg={cfg} />
        </div>
      </section>

      <div className="sticky bottom-0 -mx-1 rounded-t-xl border-t bg-white/95 px-4 py-3 backdrop-blur dark:border-[#222d34] dark:bg-[#111b21]/95">
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-[12.5px] text-muted-foreground">
            {dirty ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-500">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Unsaved changes
              </span>
            ) : live ? (
              "Live on every embedded site."
            ) : (
              "Not live yet."
            )}
          </p>
          <Button
            onClick={save}
            disabled={saving || !dirty}
            className={cn(PRIMARY_BTN, "h-10 shrink-0 gap-1.5 disabled:opacity-50")}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {dirty ? "Save widget" : "Saved"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function StatusBar({
  live,
  active,
  businessNumber,
  src,
}: {
  live: boolean;
  active: boolean;
  businessNumber: string;
  src: string;
}) {
  const problems: string[] = [];
  if (!businessNumber) problems.push("No business number set — Settings → General.");
  if (!active) problems.push("The widget is switched off below.");

  return (
    <section
      className={cn(CARD, live ? "border-[#00a884]/40" : "border-amber-500/40", "p-4 sm:p-5")}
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
          {live ? <CircleCheck className="h-4.5 w-4.5" /> : <CircleAlert className="h-4.5 w-4.5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold tracking-tight">
            {live ? "Widget is live" : "Widget isn’t serving yet"}
          </h2>
          {live ? (
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
              Any site with the snippet installed is showing the button and sending chats to{" "}
              <b className="text-foreground">{businessNumber}</b>.
            </p>
          ) : (
            <ul className="mt-1 space-y-0.5">
              {problems.map((p) => (
                <li key={p} className="text-[12.5px] leading-relaxed text-muted-foreground">
                  • {p}
                </li>
              ))}
            </ul>
          )}
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#008069] hover:underline dark:text-[#25d366]"
          >
            <ExternalLink className="h-3 w-3" /> View the served script
          </a>
        </div>
      </div>
    </section>
  );
}

/** Copy-paste install per stack — the difference between "works" and "abandoned". */
function InstallGuide({ src }: { src: string }) {
  const snippets: {
    id: string;
    label: string;
    file: string;
    code: string;
    note?: React.ReactNode;
  }[] = [
    {
      id: "html",
      label: "HTML",
      file: "index.html",
      code: `<!-- paste just before </body> -->\n<script src="${src}" defer></script>`,
      note: "Works for any plain site, PHP, Laravel, Django, Rails — anything that renders HTML.",
    },
    {
      id: "next",
      label: "Next.js",
      file: "app/layout.tsx  (App Router)",
      code: `import Script from "next/script";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Script src="${src}" strategy="afterInteractive" />
      </body>
    </html>
  );
}`,
      note: (
        <>
          Using the Pages Router? Put the same{" "}
          <code className="rounded bg-black/6 px-1 dark:bg-white/10">&lt;Script&gt;</code> in{" "}
          <code className="rounded bg-black/6 px-1 dark:bg-white/10">pages/_app.tsx</code>.
        </>
      ),
    },
    {
      id: "react",
      label: "React / Vite",
      file: "src/WhatsAppWidget.tsx",
      code: `import { useEffect } from "react";

export function WhatsAppWidget() {
  useEffect(() => {
    const s = document.createElement("script");
    s.src = "${src}";
    s.defer = true;
    document.body.appendChild(s);
    return () => {
      // the script exposes this so remounts don't stack buttons
      window.__waWidget?.unmount?.();
      s.remove();
    };
  }, []);
  return null;
}`,
      note: "Render <WhatsAppWidget /> once in your root component. Simpler alternative: drop the plain HTML tag into index.html.",
    },
    {
      id: "wordpress",
      label: "WordPress",
      file: "Appearance → Theme File Editor → footer.php",
      code: `<!-- paste just before </body> in footer.php -->\n<script src="${src}" defer></script>`,
      note: "Safer: install the free “WPCode” or “Insert Headers and Footers” plugin and paste it into the Footer box — theme updates won't wipe it.",
    },
    {
      id: "shopify",
      label: "Shopify",
      file: "Online Store → Themes → Edit code → layout/theme.liquid",
      code: `<!-- paste just before </body> -->\n<script src="${src}" defer></script>`,
      note: "Same idea on Wix, Squarespace and Webflow: look for “custom code” or “footer code injection”.",
    },
  ];

  const [copied, setCopied] = React.useState("");
  const copy = async (id: string, code: string) => {
    await navigator.clipboard.writeText(code).catch(() => {});
    setCopied(id);
    toast.success("Copied");
    setTimeout(() => setCopied(""), 1800);
  };

  return (
    <section className={cn(CARD, "p-4 sm:p-6")}>
      <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
        <Code2 className="h-4 w-4 text-muted-foreground" /> Install it
      </h2>
      <p className="mt-0.5 mb-3 text-[12.5px] leading-relaxed text-muted-foreground">
        One tag, once. Everything else is controlled from this page — you never have to touch the
        site again to change the colour, text or message.
      </p>

      <Tabs defaultValue="html">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1">
          {snippets.map((s) => (
            <TabsTrigger key={s.id} value={s.id}>
              {s.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {snippets.map((s) => (
          <TabsContent key={s.id} value={s.id} className="pt-3">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="font-mono text-[10.5px]">
                {s.file}
              </Badge>
            </div>
            <div className="relative">
              <pre className="max-h-72 overflow-auto rounded-xl border bg-black/3 p-3 pr-12 text-[12px] leading-relaxed dark:border-[#222d34] dark:bg-white/5">
                <code>{s.code}</code>
              </pre>
              <Button
                variant="outline"
                size="sm"
                onClick={() => copy(s.id, s.code)}
                className="absolute right-2 top-2 h-8 gap-1.5"
              >
                {copied === s.id ? (
                  <Check className="h-3.5 w-3.5 text-[#00a884]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied === s.id ? "Copied" : "Copy"}
              </Button>
            </div>
            {s.note && (
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">{s.note}</p>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <Separator className="my-4" />
      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
        <b>Checking it worked:</b> load your site, wait for the greeting delay, and the button
        appears bottom-{"{"}left|right{"}"}. If nothing shows, open the browser console — the script
        exits silently when the widget is off or no business number is set.
      </p>
    </section>
  );
}

/** Mock browser so the button is judged in context, not floating on a card. */
function WidgetPreview({ cfg }: { cfg: Widget }) {
  const color = /^#[0-9a-f]{6}$/i.test(cfg.color) ? cfg.color : "#25d366";
  return (
    <div className="lg:sticky lg:top-4">
      <Label className="mb-1.5 block text-[12.5px] font-medium">Preview</Label>
      <div className="overflow-hidden rounded-xl border shadow-sm dark:border-[#222d34]">
        <div className="flex items-center gap-1.5 border-b bg-black/4 px-3 py-2 dark:border-[#222d34] dark:bg-white/5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-green-400" />
          <span className="ml-2 truncate rounded bg-black/6 px-2 py-0.5 text-[10px] text-muted-foreground dark:bg-white/10">
            yourshop.com
          </span>
        </div>

        <div className="relative h-64 bg-white dark:bg-[#0b141a]">
          <div className="space-y-2 p-3">
            <div className="h-3 w-1/2 rounded bg-black/10 dark:bg-white/12" />
            <div className="h-2 w-full rounded bg-black/6 dark:bg-white/6" />
            <div className="h-2 w-5/6 rounded bg-black/6 dark:bg-white/6" />
            <div className="h-20 w-full rounded-lg bg-black/5 dark:bg-white/5" />
            <div className="h-2 w-2/3 rounded bg-black/6 dark:bg-white/6" />
          </div>

          <div
            className={cn(
              "absolute bottom-3 flex items-end gap-2",
              cfg.position === "left" ? "left-3 flex-row-reverse" : "right-3",
            )}
          >
            {cfg.greeting && (
              <span className="max-w-40 rounded-xl bg-white px-2.5 py-1.5 text-[10.5px] leading-snug text-black shadow-lg">
                {cfg.greeting}
              </span>
            )}
            <span
              style={{ background: color }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[11.5px] font-semibold text-white shadow-lg"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor">
                <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 004.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2z" />
              </svg>
              {cfg.buttonText || "Chat with us"}
            </span>
          </div>
        </div>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
        Approximate — the real button inherits your site&apos;s font.
        {!cfg.showOnMobile && " Hidden on phones."}
      </p>
    </div>
  );
}

function Group({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border p-3 dark:border-[#222d34]">
      <p className="mb-2.5 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
        {icon} {title}
      </p>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label className="mb-1 block text-[12.5px] font-medium">{label}</Label>
      {children}
      {hint && <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  );
}
