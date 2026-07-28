"use client";

// Quick-reply templates manager: create/edit text or image templates addressed
// by a "/shortcut", enable/disable them (disabled ones never show while chatting),
// and delete. Editing keeps the existing Cloudinary image unless a new file is
// attached — nothing is re-uploaded.
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ImageIcon, Loader2, Plus, Zap, Trash2, Pencil, Check, X } from "lucide-react";
import type { Tpl } from "@/components/inbox/types";

// Shared field styling — WhatsApp-green focus, consistent height/radius.
const FIELD = "h-11 rounded-xl focus-visible:border-[#00a884] focus-visible:ring-[#00a884]/25";
const fieldLabel = "px-0.5 text-[13px] font-medium text-foreground/80";

export function TemplatesDialog({
  open,
  onOpenChange,
  shortcut,
  onShortcut,
  title,
  onTitle,
  text,
  onText,
  file,
  onFile,
  saving,
  onSave,
  editingId,
  onEdit,
  onCancelEdit,
  onToggle,
  templates,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shortcut: string;
  onShortcut: (v: string) => void;
  title: string;
  onTitle: (v: string) => void;
  text: string;
  onText: (v: string) => void;
  file: File | null;
  onFile: (f: File | null) => void;
  saving: boolean;
  onSave: () => void;
  editingId: string | null;
  onEdit: (t: Tpl) => void;
  onCancelEdit: () => void;
  onToggle: (t: Tpl) => void;
  templates: Tpl[];
  onDelete: (id: string) => void;
}) {
  const editing = editingId !== null;
  const editingTpl = editing ? templates.find((t) => t.id === editingId) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Templates</DialogTitle>
          <DialogDescription>
            Saved replies you send with the <b>/</b> shortcut (e.g. <b>/rate</b>, <b>/qr</b>). Add
            text, or an image like a rate card or payment QR.
          </DialogDescription>
        </DialogHeader>

        {/* Create / edit form */}
        <div
          className={cn(
            "space-y-4 rounded-2xl border p-5",
            editing ? "border-[#00a884]/50 bg-[#00a884]/5" : "bg-muted/20",
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-[14px] font-semibold tracking-tight">
              {editing ? <>Edit template</> : "New template"}
            </p>
            {editing && (
              <span className="flex items-center gap-1.5 rounded-full bg-[#00a884]/15 px-2 py-0.5 text-[11px] font-medium text-[#008069] dark:text-[#25d366]">
                <Pencil className="h-3 w-3" /> /{editingTpl?.shortcut}
              </span>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,220px)_1fr]">
            <div className="flex flex-col gap-1.5">
              <label className={fieldLabel}>Shortcut</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[15px] font-medium text-muted-foreground">
                  /
                </span>
                <Input
                  placeholder="rate"
                  value={shortcut}
                  onChange={(e) => onShortcut(e.target.value)}
                  className={cn(FIELD, "pl-7")}
                />
              </div>
              <p className="px-0.5 text-[11px] text-muted-foreground">
                Send it by typing <b>/{shortcut || "shortcut"}</b> in a chat.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className={fieldLabel}>
                Title <span className="font-normal text-muted-foreground">· optional</span>
              </label>
              <Input
                placeholder="e.g. Payment QR"
                value={title}
                onChange={(e) => onTitle(e.target.value)}
                className={FIELD}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className={fieldLabel}>Message</label>
            <Textarea
              placeholder="Message text (or a caption for the image)…"
              value={text}
              onChange={(e) => onText(e.target.value)}
              rows={3}
              className="min-h-24 rounded-xl focus-visible:border-[#00a884] focus-visible:ring-[#00a884]/25"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className={fieldLabel}>
              Image{" "}
              <span className="font-normal text-muted-foreground">· optional (QR / rate card)</span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border bg-background px-3.5 py-2.5 text-sm text-muted-foreground transition hover:bg-muted">
                <ImageIcon className="h-4 w-4 shrink-0 text-[#00a884]" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    onFile(e.target.files?.[0] || null);
                    e.target.value = "";
                  }}
                />
                <span className="truncate">
                  {file
                    ? file.name.slice(0, 30)
                    : editingTpl?.imageUrl
                      ? "Replace image"
                      : "Choose an image"}
                </span>
              </label>
              <div className="flex items-center gap-2">
                {editing && (
                  <Button
                    variant="outline"
                    onClick={onCancelEdit}
                    className="h-11 gap-1.5 rounded-xl"
                  >
                    <X className="h-4 w-4" /> Cancel
                  </Button>
                )}
                <Button
                  onClick={onSave}
                  disabled={saving}
                  className="h-11 gap-1.5 rounded-xl bg-[#00a884] px-6 text-[15px] font-medium hover:bg-[#008f72]"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : editing ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}{" "}
                  {editing ? "Update" : "Save"}
                </Button>
              </div>
            </div>
            {editing && editingTpl?.imageUrl && !file && (
              <p className="px-0.5 text-[11px] text-muted-foreground">
                Keeping the current image (no re-upload). Choose a new one to replace it.
              </p>
            )}
          </div>
        </div>

        {/* Saved templates — scrollable */}
        <div className="space-y-2">
          <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Saved templates{" "}
            {templates.length > 0 && (
              <span className="font-normal normal-case">· {templates.length}</span>
            )}
          </p>
          <div className="max-h-[42vh] space-y-2 overflow-y-auto pr-1">
            {templates.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No templates yet — add one above.
              </p>
            ) : (
              templates.map((t) => (
                <div
                  key={t.id}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border p-3 transition",
                    !t.enabled && "opacity-60",
                    editingId === t.id && "ring-2 ring-[#00a884]/40",
                  )}
                >
                  {t.type === "image" && t.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={t.imageUrl}
                      alt=""
                      className="h-16 w-16 shrink-0 rounded-lg border object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-[#00a884]/10 text-[#00a884]">
                      <Zap className="h-6 w-6" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      /{t.shortcut}
                      {!t.enabled && (
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          disabled
                        </span>
                      )}
                    </p>
                    {t.title && t.title !== t.shortcut && (
                      <p className="truncate text-xs text-muted-foreground">{t.title}</p>
                    )}
                    <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">
                      {t.text || (t.type === "image" ? "📷 Image" : "")}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {/* enable / disable */}
                    <span
                      role="switch"
                      aria-checked={t.enabled}
                      title={t.enabled ? "Disable (hide from /)" : "Enable"}
                      onClick={() => onToggle(t)}
                      className={cn(
                        "relative mr-1 inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full transition-colors",
                        t.enabled ? "bg-[#00a884]" : "bg-muted-foreground/30",
                      )}
                    >
                      <span
                        className={cn(
                          "absolute left-0.5 h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform",
                          t.enabled && "translate-x-[16px]",
                        )}
                      />
                    </span>
                    <button
                      onClick={() => onEdit(t)}
                      title="Edit"
                      className="rounded-full p-2 text-muted-foreground transition hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => onDelete(t.id)}
                      title="Delete"
                      className="rounded-full p-2 text-red-500 transition hover:bg-red-500/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
