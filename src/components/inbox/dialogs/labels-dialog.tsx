"use client";

// Labels (#11) UI.
//   <ManageLabelsDialog> — create / rename / recolor / delete labels.
//     Shared labels: editors & admins manage, everyone uses.
//     Private labels: every user keeps up to `privateLimit` only they can see.
//   <ChatLabelsDialog>   — toggle labels on the open conversation.
import * as React from "react";
import { toast } from "sonner";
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
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { Check, Loader2, Pencil, Plus, Tag, Trash2, X, Lock, Users } from "lucide-react";
import type { Label } from "@/components/inbox/types";

export type LabelsInfo = { colors: string[]; privateLimit: number; canPublic: boolean };

/** Round color swatch picker. */
function ColorDots({
  colors,
  value,
  onPick,
}: {
  colors: string[];
  value: string;
  onPick: (c: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onPick(c)}
          aria-label={`Color ${c}`}
          className={`flex h-6 w-6 items-center justify-center rounded-full transition ${value === c ? "ring-2 ring-offset-1 ring-[#00a884] dark:ring-offset-[#111b21]" : "hover:scale-110"}`}
          style={{ background: c }}
        >
          {value === c && <Check className="h-3.5 w-3.5 text-white" />}
        </button>
      ))}
    </div>
  );
}

export function ManageLabelsDialog({
  open,
  onClose,
  labels,
  info,
  meUsername,
  hiddenIds,
  onToggleVisible,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  labels: Label[];
  info: LabelsInfo;
  meUsername: string;
  hiddenIds: Set<string>; // labels switched OFF for the sidebar chip row
  onToggleVisible: (id: string) => void;
  onChanged: () => void; // reload labels (and chats) after any mutation
}) {
  const [busy, setBusy] = React.useState(false);
  // create form
  const [name, setName] = React.useState("");
  const [color, setColor] = React.useState(info.colors[0] || "#00a884");
  const [scope, setScope] = React.useState<"public" | "private">(
    info.canPublic ? "public" : "private",
  );
  // inline edit
  const [editId, setEditId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editColor, setEditColor] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<Label | null>(null);

  React.useEffect(() => {
    if (!open) {
      setName("");
      setEditId(null);
      setDeleteTarget(null);
    }
  }, [open]);
  React.useEffect(() => {
    setScope(info.canPublic ? "public" : "private");
    if (info.colors.length && !info.colors.includes(color)) setColor(info.colors[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.canPublic, info.colors.join(",")]);

  const privateCount = labels.filter((l) => l.scope === "private" && l.owner === meUsername).length;
  const canEdit = (l: Label) => (l.scope === "private" ? l.owner === meUsername : info.canPublic);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const res = await fetch("/api/labels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), color, scope }),
    });
    setBusy(false);
    if (res.ok) {
      setName("");
      toast.success("Label created");
      onChanged();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not create label");
  };

  const saveEdit = async () => {
    if (!editId || !editName.trim()) return;
    setBusy(true);
    const res = await fetch(`/api/labels/${editId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: editName.trim(), color: editColor }),
    });
    setBusy(false);
    if (res.ok) {
      setEditId(null);
      toast.success("Label updated");
      onChanged();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not update label");
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    const res = await fetch(`/api/labels/${deleteTarget.id}`, { method: "DELETE" });
    setBusy(false);
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Label deleted");
      onChanged();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not delete label");
  };

  const section = (title: string, icon: React.ReactNode, list: Label[], empty: string) => (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {icon} {title}
      </p>
      {list.length === 0 ? (
        <p className="rounded-lg border border-dashed border-black/15 px-3 py-2.5 text-center text-xs text-muted-foreground dark:border-white/15">
          {empty}
        </p>
      ) : (
        <div className="space-y-1">
          {list.map((l) =>
            editId === l.id ? (
              <div
                key={l.id}
                className="space-y-2 rounded-lg border bg-black/3 p-2.5 dark:border-[#222d34] dark:bg-white/3"
              >
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={24}
                  placeholder="Label name"
                  className="h-9"
                />
                <ColorDots colors={info.colors} value={editColor} onPick={setEditColor} />
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => setEditId(null)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={saveEdit}
                    disabled={busy || !editName.trim()}
                    className="bg-[#00a884] hover:bg-[#008f72]"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
                  </Button>
                </div>
              </div>
            ) : (
              <div
                key={l.id}
                className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-black/4 dark:hover:bg-white/5"
              >
                {/* show/hide this chip on the main sidebar (per-device preference) */}
                <Tooltip>
                  <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
                    <Switch
                      checked={!hiddenIds.has(l.id)}
                      onCheckedChange={() => onToggleVisible(l.id)}
                      className="scale-90 data-checked:bg-[#00a884]"
                    />
                  </TooltipTrigger>
                  <TooltipContent>
                    {hiddenIds.has(l.id) ? "Hidden from sidebar" : "Shown on sidebar"}
                  </TooltipContent>
                </Tooltip>
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: l.color }} />
                <span className="min-w-0 flex-1 truncate text-sm">{l.name}</span>
                {canEdit(l) ? (
                  <span className="flex shrink-0 items-center gap-0.5">
                    <button
                      onClick={() => {
                        setEditId(l.id);
                        setEditName(l.name);
                        setEditColor(l.color);
                        setDeleteTarget(null);
                      }}
                      className="rounded-full p-1.5 text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                      aria-label="Edit label"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(l)}
                      className="rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10"
                      aria-label="Delete label"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ) : (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span className="inline-flex shrink-0 p-1.5 text-muted-foreground/50" />
                      }
                    >
                      <Lock className="h-3.5 w-3.5" />
                    </TooltipTrigger>
                    <TooltipContent>Only editors and admins can edit shared labels</TooltipContent>
                  </Tooltip>
                )}
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );

  const shared = labels.filter((l) => l.scope === "public");
  const mine = labels.filter((l) => l.scope === "private" && l.owner === meUsername);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <TooltipProvider>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tag className="h-5 w-5 text-[#00a884]" /> Labels
            </DialogTitle>
            <DialogDescription>
              Custom filter chips for your chats. Shared labels are for the whole team; private ones
              only you see.
            </DialogDescription>
          </DialogHeader>

          {/* create */}
          <div className="space-y-2.5 rounded-xl border bg-black/2 p-3 dark:border-[#222d34] dark:bg-white/2">
            <div className="flex gap-2">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") create();
                }}
                maxLength={24}
                placeholder="New label name…"
                className="h-9 flex-1"
              />
              <Button
                onClick={create}
                disabled={busy || !name.trim()}
                className="h-9 gap-1 bg-[#00a884] px-3 hover:bg-[#008f72]"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{" "}
                Add
              </Button>
            </div>
            <ColorDots colors={info.colors} value={color} onPick={setColor} />
            <div className="flex items-center gap-1.5">
              {info.canPublic && (
                <button
                  onClick={() => setScope("public")}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${scope === "public" ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]" : "bg-black/5 text-muted-foreground dark:bg-white/10"}`}
                >
                  <Users className="h-3 w-3" /> Shared with team
                </button>
              )}
              <button
                onClick={() => setScope("private")}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${scope === "private" ? "bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]" : "bg-black/5 text-muted-foreground dark:bg-white/10"}`}
              >
                <Lock className="h-3 w-3" /> Private ({privateCount}/{info.privateLimit})
              </button>
            </div>
          </div>

          <div className="max-h-[38vh] space-y-4 overflow-y-auto pr-1">
            {section(
              "Shared",
              <Users className="h-3 w-3" />,
              shared,
              info.canPublic
                ? "No shared labels yet — add one above."
                : "No shared labels yet. Editors and admins create these.",
            )}
            {section(
              "Private — only you",
              <Lock className="h-3 w-3" />,
              mine,
              `None yet. You can keep up to ${info.privateLimit}.`,
            )}
          </div>
        </TooltipProvider>

        {/* Delete confirmation modal */}
        <Dialog
          open={!!deleteTarget}
          onOpenChange={(o) => {
            if (!o) setDeleteTarget(null);
          }}
        >
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ background: deleteTarget?.color }}
                />
                Delete “{deleteTarget?.name}”?
              </DialogTitle>
              <DialogDescription>
                The label is removed from every conversation that uses it. This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={busy}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={remove} disabled={busy} className="gap-1.5">
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}{" "}
                Delete label
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}

/** Toggle labels on the open conversation. */
export function ChatLabelsDialog({
  open,
  onClose,
  phone,
  chatLabels,
  labels,
  onToggled,
}: {
  open: boolean;
  onClose: () => void;
  phone: string | null;
  chatLabels: string[];
  labels: Label[];
  onToggled: (labelId: string, on: boolean) => void; // optimistic update in the shell
}) {
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const toggle = async (l: Label) => {
    if (!phone || busyId) return;
    setBusyId(l.id);
    const res = await fetch(`/api/chats/${encodeURIComponent(phone)}/labels`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ labelId: l.id }),
    });
    setBusyId(null);
    if (res.ok) {
      const d = await res.json();
      onToggled(l.id, !!d.on);
    } else {
      toast.error((await res.json().catch(() => ({}))).error || "Could not update label");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="h-5 w-5 text-[#00a884]" /> Chat labels
          </DialogTitle>
          <DialogDescription>
            Tap to add or remove a label from this conversation.
          </DialogDescription>
        </DialogHeader>
        {labels.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No labels yet — create one with the ✏️ button next to the filter chips.
          </p>
        ) : (
          <div className="max-h-[45vh] space-y-1 overflow-y-auto">
            {labels.map((l) => {
              const on = chatLabels.includes(l.id);
              return (
                <button
                  key={l.id}
                  onClick={() => toggle(l)}
                  disabled={busyId !== null}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition hover:bg-black/4 disabled:opacity-60 dark:hover:bg-white/5 ${on ? "font-medium" : ""}`}
                >
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: l.color }} />
                  <span className="min-w-0 flex-1 truncate">
                    {l.name}{" "}
                    {l.scope === "private" && <Lock className="ml-0.5 inline h-3 w-3 opacity-50" />}
                  </span>
                  {busyId === l.id ? (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  ) : on ? (
                    <Check className="h-4 w-4 text-[#00a884]" />
                  ) : (
                    <X className="h-4 w-4 opacity-0" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
