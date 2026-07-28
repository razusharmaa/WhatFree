"use client";

// Contact profile drawer (#9 + #10): one place for everything about a person —
// identity, workflow state, labels, and the custom attribute editor (city,
// plan, budget… any key→value). Opens from the chat header and from the
// /contacts page. Saves granularly so nothing else on the doc is clobbered.
import * as React from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Phone,
  Tag,
  Plus,
  X,
  Check,
  Loader2,
  Pencil,
  MessageSquareText,
  BellOff,
  Ban,
  ListChecks,
} from "lucide-react";
import { initials } from "@/lib/format";
import type { Label } from "@/components/inbox/types";
import type { Contact } from "@/server/contacts/contacts";

export function ContactDrawer({
  phone,
  open,
  onClose,
  labels,
  onChanged,
  showOpenChat = false,
}: {
  phone: string | null;
  open: boolean;
  onClose: () => void;
  labels: Label[];
  onChanged?: () => void; // parent refresh (chat list / contact table)
  showOpenChat?: boolean; // "Open chat" button (used outside the inbox)
}) {
  const router = useRouter();
  const [contact, setContact] = React.useState<Contact | null>(null);
  const [loading, setLoading] = React.useState(false);
  // name editing
  const [editingName, setEditingName] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState("");
  // new-attribute form
  const [attrKey, setAttrKey] = React.useState("");
  const [attrVal, setAttrVal] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [labelBusy, setLabelBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!phone) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/contacts/${encodeURIComponent(phone)}`);
      if (res.ok) setContact((await res.json()).contact);
      else setContact(null);
    } catch {
      setContact(null);
    } finally {
      setLoading(false);
    }
  }, [phone]);

  React.useEffect(() => {
    if (open) {
      setEditingName(false);
      setAttrKey("");
      setAttrVal("");
      load();
    }
  }, [open, load]);

  const patch = async (body: Record<string, unknown>, okMsg: string) => {
    if (!phone) return false;
    setBusy(true);
    const res = await fetch(`/api/contacts/${encodeURIComponent(phone)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (res.ok) {
      toast.success(okMsg);
      await load();
      onChanged?.();
      return true;
    }
    toast.error((await res.json().catch(() => ({}))).error || "Could not save");
    return false;
  };

  const saveName = async () => {
    if (
      await patch({ customName: nameDraft.trim() }, nameDraft.trim() ? "Name saved" : "Name reset")
    ) {
      setEditingName(false);
    }
  };

  const addAttr = async () => {
    if (!attrKey.trim() || !attrVal.trim()) return;
    if (await patch({ setAttrs: { [attrKey]: attrVal } }, "Attribute saved")) {
      setAttrKey("");
      setAttrVal("");
    }
  };

  const toggleLabel = async (l: Label) => {
    if (!phone || labelBusy) return;
    setLabelBusy(l.id);
    const res = await fetch(`/api/chats/${encodeURIComponent(phone)}/labels`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ labelId: l.id }),
    });
    setLabelBusy(null);
    if (res.ok) {
      await load();
      onChanged?.();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not update label");
  };

  const c = contact;

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md dark:bg-[#111b21]"
      >
        {/* identity header */}
        <SheetHeader className="items-center gap-1 border-b bg-[#f0f2f5] px-6 pb-5 pt-8 text-center dark:border-[#222d34] dark:bg-[#202c33]">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#00a884]/15 text-2xl font-bold text-[#008069] dark:text-[#25d366]">
            {c ? initials(c.name, c.phone) : "…"}
          </div>
          {editingName ? (
            <div className="flex w-full max-w-[260px] items-center gap-1.5 pt-1">
              <Input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveName();
                }}
                placeholder={c?.profileName || "Contact name"}
                autoFocus
                className="h-9 text-center"
              />
              <button
                onClick={saveName}
                disabled={busy}
                aria-label="Save name"
                className="rounded-full p-2 text-[#00a884] hover:bg-[#00a884]/10"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
              </button>
            </div>
          ) : (
            <SheetTitle className="flex items-center justify-center gap-1.5 pt-1 text-lg">
              {loading ? (
                <Skeleton className="h-6 w-36" />
              ) : (
                c?.name || (c ? "+" + c.phone : "Contact")
              )}
              {c && (
                <button
                  onClick={() => {
                    setNameDraft(c.customName || "");
                    setEditingName(true);
                  }}
                  aria-label="Edit name"
                  className="rounded-full p-1.5 text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </SheetTitle>
          )}
          <SheetDescription className="flex items-center justify-center gap-1.5 text-sm">
            <Phone className="h-3.5 w-3.5" /> +{phone}
            {c?.profileName && c.customName && c.profileName !== c.customName && (
              <span className="text-xs">· WhatsApp: {c.profileName}</span>
            )}
          </SheetDescription>
          {/* status chips */}
          {c && (c.optedOut || c.blocked) && (
            <div className="flex justify-center gap-1.5 pt-1">
              {c.optedOut && (
                <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  <BellOff className="h-3 w-3" /> Opted out of broadcasts
                </span>
              )}
              {c.blocked && (
                <span className="flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-medium text-red-500">
                  <Ban className="h-3 w-3" /> Blocked
                </span>
              )}
            </div>
          )}
          {showOpenChat && c && (
            <Button
              onClick={() => router.push(`/?chat=${encodeURIComponent(c.phone)}`)}
              className="mt-2 h-9 gap-1.5 rounded-full bg-[#00a884] px-4 hover:bg-[#008f72]"
            >
              <MessageSquareText className="h-4 w-4" /> Open chat
            </Button>
          )}
        </SheetHeader>

        <div className="space-y-6 px-6 py-5">
          {/* quick facts */}
          {c && (
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-black/3 px-3 py-2.5 dark:bg-white/5">
                <p className="text-lg font-semibold">{c.messages.toLocaleString()}</p>
                <p className="text-[11px] text-muted-foreground">messages</p>
              </div>
              <div className="rounded-xl bg-black/3 px-3 py-2.5 dark:bg-white/5">
                <p className="text-lg font-semibold">
                  {c.lastAt
                    ? new Date(c.lastAt).toLocaleDateString([], { month: "short", day: "numeric" })
                    : "—"}
                </p>
                <p className="text-[11px] text-muted-foreground">last activity</p>
              </div>
            </div>
          )}

          {/* labels */}
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Tag className="h-3 w-3" /> Labels
            </h3>
            {labels.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No labels yet — create them from the inbox filter row (✏️).
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {labels.map((l) => {
                  const on = !!c?.labels.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      onClick={() => toggleLabel(l)}
                      disabled={labelBusy !== null || !c}
                      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition disabled:opacity-60 ${on ? "border-transparent bg-[#00a884]/15 text-[#008069] dark:bg-[#0a332c] dark:text-[#25d366]" : "border-black/10 text-muted-foreground hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"}`}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
                      {l.name}
                      {labelBusy === l.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        on && <Check className="h-3 w-3" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* custom attributes (#10) */}
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <ListChecks className="h-3 w-3" /> Attributes
            </h3>
            <div className="space-y-1.5">
              {c && Object.entries(c.attributes).length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Store anything about this contact — city, plan, budget… Attributes can be used as{" "}
                  <code className="rounded bg-black/5 px-1 dark:bg-white/10">
                    {"{{variables}}"}
                  </code>{" "}
                  in broadcasts.
                </p>
              )}
              {c &&
                Object.entries(c.attributes)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([k, v]) => (
                    <div
                      key={k}
                      className="group flex items-center gap-2 rounded-lg bg-black/3 px-3 py-2 dark:bg-white/5"
                    >
                      <span className="shrink-0 rounded bg-[#00a884]/12 px-1.5 py-0.5 text-[11px] font-semibold text-[#008069] dark:text-[#25d366]">
                        {k}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm">{v}</span>
                      <button
                        onClick={() => patch({ removeAttrs: [k] }, "Attribute removed")}
                        disabled={busy}
                        aria-label={`Remove ${k}`}
                        className="rounded-full p-1 text-muted-foreground opacity-0 transition hover:bg-red-500/10 hover:text-red-500 group-hover:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
              {/* add form */}
              <div className="flex items-center gap-1.5 pt-1">
                <Input
                  value={attrKey}
                  onChange={(e) => setAttrKey(e.target.value)}
                  placeholder="name (e.g. city)"
                  className="h-9 w-[38%] text-[13px]"
                />
                <Input
                  value={attrVal}
                  onChange={(e) => setAttrVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addAttr();
                  }}
                  placeholder="value (e.g. Pokhara)"
                  className="h-9 flex-1 text-[13px]"
                />
                <Button
                  onClick={addAttr}
                  disabled={busy || !attrKey.trim() || !attrVal.trim()}
                  size="icon"
                  aria-label="Add attribute"
                  className="h-9 w-9 shrink-0 bg-[#00a884] hover:bg-[#008f72]"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
