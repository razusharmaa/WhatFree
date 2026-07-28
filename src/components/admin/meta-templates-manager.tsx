"use client";

// Meta template manager (#38): create, submit, and track the real approval
// status of official WhatsApp message templates — removes the last reason to
// open Meta Business Manager day-to-day. Scope: text header/footer/quick-reply
// buttons are supported; an IMAGE header needs Meta's separate resumable
// media-upload flow and isn't included here (the app's own quick-reply
// templates already support images for direct, non-Meta-reviewed sends).
import * as React from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import {
  Loader2,
  Plus,
  Trash2,
  RefreshCw,
  ChevronDown,
  FileText,
  CheckCircle2,
  Clock,
  XCircle,
  PauseCircle,
  Ban,
  Eye,
} from "lucide-react";
import { CARD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { renderTemplatePreview, countTemplateVars } from "@/lib/template-preview";

type Template = {
  name: string;
  language: string;
  category: string;
  status: string;
  body: string;
  header: string;
  footer: string;
  buttons: string[];
  varCount: number;
  rejectedReason: string;
};

const LANGUAGES = [
  ["en_US", "English (US)"],
  ["en_GB", "English (UK)"],
  ["ne", "Nepali"],
  ["hi", "Hindi"],
  ["es", "Spanish"],
  ["pt_BR", "Portuguese (Brazil)"],
  ["fr", "French"],
  ["ar", "Arabic"],
  ["id", "Indonesian"],
] as const;
const CATEGORIES = [
  ["MARKETING", "Marketing"],
  ["UTILITY", "Utility"],
  ["AUTHENTICATION", "Authentication"],
] as const;

const STATUS_UI: Record<string, { label: string; icon: React.ReactNode; className: string }> = {
  APPROVED: {
    label: "Approved",
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    className: "bg-[#00a884]/12 text-[#008069] dark:text-[#25d366]",
  },
  PENDING: {
    label: "Pending review",
    icon: <Clock className="h-3.5 w-3.5" />,
    className: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
  },
  REJECTED: {
    label: "Rejected",
    icon: <XCircle className="h-3.5 w-3.5" />,
    className: "bg-red-500/12 text-red-600 dark:text-red-400",
  },
  IN_APPEAL: {
    label: "In appeal",
    icon: <Clock className="h-3.5 w-3.5" />,
    className: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
  },
  PAUSED: {
    label: "Paused",
    icon: <PauseCircle className="h-3.5 w-3.5" />,
    className: "bg-zinc-500/12 text-zinc-500",
  },
  DISABLED: {
    label: "Disabled",
    icon: <Ban className="h-3.5 w-3.5" />,
    className: "bg-zinc-500/12 text-zinc-500",
  },
};

export function MetaTemplatesManager() {
  const [templates, setTemplates] = React.useState<Template[] | null>(null);
  const [wabaMissing, setWabaMissing] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Template | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const load = React.useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/templates-meta?all=1");
      const d = await res.json();
      if (d.error === "missing_waba") {
        setWabaMissing(true);
        setTemplates([]);
      } else if (d.error) toast.error(d.error);
      else setTemplates(d.items || []);
    } catch {
      toast.error("Could not load templates");
    } finally {
      setRefreshing(false);
    }
  }, []);
  React.useEffect(() => {
    load();
  }, [load]);

  const doDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await fetch(`/api/templates-meta?name=${encodeURIComponent(deleteTarget.name)}`, {
      method: "DELETE",
    });
    setDeleting(false);
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Template deleted");
      load();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not delete");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className={`${CARD} p-5 md:p-6`}>
        <div className="mb-1 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-[#00a884]" />
            <h2 className="text-lg font-semibold">Message templates</h2>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={load}
              disabled={refreshing}
              className="h-9 gap-1.5 rounded-lg px-3"
            >
              {refreshing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button
              onClick={() => setCreateOpen(true)}
              className={`${PRIMARY_BTN} h-9 gap-1.5 px-3`}
            >
              <Plus className="h-4 w-4" /> Create
            </Button>
          </div>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          Official, Meta-reviewed templates — the only messages you can send outside a
          customer&apos;s 24-hour reply window. Create one here and Meta usually reviews it within
          minutes. Approved templates automatically become available in Broadcast.
        </p>

        {wabaMissing ? (
          <div className="rounded-xl border border-amber-300/50 bg-amber-50 p-3 text-sm dark:border-amber-500/30 dark:bg-amber-950/30">
            Add your <b>WhatsApp Business Account ID</b> first — Admin → WhatsApp / Meta →
            Broadcasts.
          </div>
        ) : templates === null ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
        ) : templates.length === 0 ? (
          <p className="rounded-xl border border-dashed border-black/15 px-4 py-8 text-center text-sm text-muted-foreground dark:border-white/15">
            No templates yet. Create your first one above.
          </p>
        ) : (
          <div className="space-y-2">
            {templates.map((t) => {
              const s = STATUS_UI[t.status] || {
                label: t.status,
                icon: <Clock className="h-3.5 w-3.5" />,
                className: "bg-zinc-500/12 text-zinc-500",
              };
              return (
                <div key={t.name} className="rounded-xl border p-3.5 dark:border-[#222d34]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium">{t.name}</span>
                      <span className="shrink-0 rounded-full bg-black/5 px-1.5 py-0.5 text-[11px] text-muted-foreground dark:bg-white/8">
                        {t.language} · {t.category.toLowerCase()}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${s.className}`}
                      >
                        {s.icon} {s.label}
                      </span>
                      <button
                        onClick={() => setDeleteTarget(t)}
                        aria-label="Delete template"
                        className="rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {t.header && <p className="mt-2 text-sm font-semibold">{t.header}</p>}
                  <p className="mt-1 text-sm text-muted-foreground">{t.body}</p>
                  {t.footer && <p className="mt-1 text-xs text-muted-foreground/70">{t.footer}</p>}
                  {t.buttons.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {t.buttons.map((b, i) => (
                        <span
                          key={i}
                          className="rounded-full border border-[#00a884]/40 px-2.5 py-1 text-xs font-medium text-[#008069] dark:text-[#25d366]"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  )}
                  {t.status === "REJECTED" && t.rejectedReason && (
                    <p className="mt-2 rounded-lg bg-red-500/8 px-2.5 py-1.5 text-xs text-red-600 dark:text-red-400">
                      Meta&apos;s reason: {t.rejectedReason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <CreateTemplateDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          load();
        }}
      />

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(o) => {
          if (!o) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{deleteTarget?.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              This withdraws the template from Meta. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={doDelete}
              disabled={deleting}
              className="gap-1.5"
            >
              {deleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}{" "}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CreateTemplateDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = React.useState("");
  const [language, setLanguage] = React.useState<string>("en_US");
  const [category, setCategory] = React.useState<string>("UTILITY");
  const [header, setHeader] = React.useState("");
  const [body, setBody] = React.useState("");
  const [footer, setFooter] = React.useState("");
  const [buttons, setButtons] = React.useState<string[]>([]);
  const [examples, setExamples] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setName("");
      setHeader("");
      setBody("");
      setFooter("");
      setButtons([]);
      setExamples([]);
    }
  }, [open]);

  const varCount = countTemplateVars(body);
  const preview = renderTemplatePreview(body, examples);
  const nameValid = /^[a-z0-9_]{1,512}$/.test(name);

  const submit = async () => {
    setSaving(true);
    const res = await fetch("/api/templates-meta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        language,
        category,
        header: header || undefined,
        body,
        footer: footer || undefined,
        buttons: buttons.filter(Boolean),
        bodyExamples: examples,
      }),
    });
    setSaving(false);
    if (res.ok) {
      toast.success("Submitted to Meta for review");
      onCreated();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not create template");
  };

  const dropdown = (
    value: string,
    options: readonly (readonly [string, string])[],
    onChange: (v: string) => void,
  ) => (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border bg-background px-3 text-sm transition hover:bg-muted dark:border-[#222d34] dark:bg-[#202c33]">
        {options.find(([v]) => v === value)?.[1] ?? value}
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-64 min-w-[200px] overflow-y-auto">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => v && onChange(v)}>
          {options.map(([v, l]) => (
            <DropdownMenuRadioItem key={v} value={v}>
              {l}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create a template</DialogTitle>
          <DialogDescription>
            Submitted to Meta for review — usually approved within minutes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
                placeholder="order_confirmation"
                className="h-10"
              />
              {name && !nameValid && (
                <p className="mt-1 text-[11px] text-red-500">
                  Lowercase letters, numbers and underscores only
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Language
              </label>
              {dropdown(language, LANGUAGES, setLanguage)}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Category</label>
            {dropdown(category, CATEGORIES, setCategory)}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Header <span className="opacity-60">(optional, text only)</span>
            </label>
            <Input
              value={header}
              onChange={(e) => setHeader(e.target.value)}
              maxLength={60}
              placeholder="Order confirmed!"
              className="h-10"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Body — use <code className="rounded bg-black/5 px-1 dark:bg-white/10">{"{{1}}"}</code>
              , <code className="rounded bg-black/5 px-1 dark:bg-white/10">{"{{2}}"}</code>… for
              variables
            </label>
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              maxLength={1024}
              placeholder={"Hi {{1}}, your order #{{2}} is confirmed and on its way!"}
              className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">{body.length}/1024</p>
          </div>

          {varCount > 0 && (
            <div className="space-y-2 rounded-lg border bg-black/2 p-3 dark:border-[#222d34] dark:bg-white/2">
              <p className="text-xs font-medium text-muted-foreground">
                Example values (Meta requires these to review the template)
              </p>
              {Array.from({ length: varCount }, (_, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-10 shrink-0 text-xs text-muted-foreground">{`{{${i + 1}}}`}</span>
                  <Input
                    value={examples[i] || ""}
                    onChange={(e) =>
                      setExamples((ex) => {
                        const n = [...ex];
                        n[i] = e.target.value;
                        return n;
                      })
                    }
                    placeholder={i === 0 ? "e.g. John" : "e.g. 1024"}
                    className="h-9 flex-1 text-sm"
                  />
                </div>
              ))}
            </div>
          )}

          {/* live preview (#39) */}
          {body && (
            <div className="rounded-xl border bg-[#f0f2f5] p-3 dark:border-[#222d34] dark:bg-[#202c33]">
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                <Eye className="h-3 w-3" /> Preview
              </p>
              {header && <p className="text-sm font-semibold">{header}</p>}
              <p className="whitespace-pre-wrap text-sm">{preview}</p>
              {footer && <p className="mt-1 text-xs text-muted-foreground">{footer}</p>}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Footer <span className="opacity-60">(optional)</span>
            </label>
            <Input
              value={footer}
              onChange={(e) => setFooter(e.target.value)}
              maxLength={60}
              placeholder="Thank you for your business"
              className="h-10"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Quick-reply buttons <span className="opacity-60">(optional, up to 3)</span>
            </label>
            <div className="flex gap-1.5">
              {[0, 1, 2].map((i) => (
                <Input
                  key={i}
                  value={buttons[i] || ""}
                  onChange={(e) =>
                    setButtons((b) => {
                      const n = [...b];
                      n[i] = e.target.value;
                      return n;
                    })
                  }
                  maxLength={25}
                  placeholder={`Button ${i + 1}`}
                  className="h-9 min-w-0 flex-1 text-xs"
                />
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={
              saving ||
              !nameValid ||
              !body.trim() ||
              (varCount > 0 && examples.filter(Boolean).length < varCount)
            }
            className={`${PRIMARY_BTN} gap-1.5`}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Submit for review
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
