"use client";

// Admin → Links & QR (#51 + #54).
//
// Every link is a short link we own, so clicks are countable and the prefilled
// message stays editable after the poster is printed. The stats panel answers
// the question the whole service exists for: which channel actually brings
// customers in.
import * as React from "react";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  Loader2,
  Link2,
  Check,
  QrCode,
  Download,
  ExternalLink,
  BarChart3,
  MousePointerClick,
  MessageSquareText,
  Megaphone,
  Globe,
  Sparkles,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { CARD, FIELD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";

type TrackedLink = {
  id: string;
  code: string;
  name: string;
  message: string;
  channel: string;
  clicks: number;
  chats: number;
  lastClickAt: string;
  active: boolean;
};
type SourceStat = { type: string; code: string; label: string; contacts: number };

const SOURCE_ICON: Record<string, React.ReactNode> = {
  ad: <Megaphone className="h-3.5 w-3.5" />,
  link: <Link2 className="h-3.5 w-3.5" />,
  widget: <Globe className="h-3.5 w-3.5" />,
  organic: <Sparkles className="h-3.5 w-3.5" />,
};
const SOURCE_LABEL: Record<string, string> = {
  ad: "Click-to-WhatsApp ad",
  link: "Tracked link / QR",
  widget: "Website widget",
  organic: "Organic",
};

export function LinksManager() {
  const [links, setLinks] = React.useState<TrackedLink[] | null>(null);
  const [stats, setStats] = React.useState<SourceStat[]>([]);
  const [baseUrl, setBaseUrl] = React.useState("");
  const [businessNumber, setBusinessNumber] = React.useState("");
  const [editing, setEditing] = React.useState<TrackedLink | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<TrackedLink | null>(null);
  const [qrTarget, setQrTarget] = React.useState<TrackedLink | null>(null);
  const [copied, setCopied] = React.useState("");

  const load = React.useCallback(async () => {
    const d = await fetch("/api/links")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (d) {
      setLinks(d.links || []);
      setStats(d.stats || []);
      setBaseUrl(d.baseUrl || "");
      setBusinessNumber(d.businessNumber || "");
    } else setLinks([]);
  }, []);
  React.useEffect(() => {
    load();
  }, [load]);

  const short = (l: TrackedLink) => `${baseUrl}/l/${l.code}`;

  const copy = async (l: TrackedLink) => {
    await navigator.clipboard.writeText(short(l)).catch(() => {});
    setCopied(l.id);
    toast.success("Link copied");
    setTimeout(() => setCopied(""), 1600);
  };

  const doDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/links/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Link deleted");
      load();
    } else toast.error("Could not delete");
  };

  const toggle = async (l: TrackedLink, active: boolean) => {
    setLinks((list) => (list || []).map((x) => (x.id === l.id ? { ...x, active } : x)));
    const res = await fetch(`/api/links/${l.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active }),
    });
    if (!res.ok) {
      setLinks((list) => (list || []).map((x) => (x.id === l.id ? l : x)));
      toast.error("Could not update");
    }
  };

  const totalContacts = stats.reduce((a, s) => a + s.contacts, 0);

  return (
    <div className="space-y-4">
      {!businessNumber && (
        <section
          className={cn(
            CARD,
            "border-amber-500/40 p-4 text-[13px] text-amber-700 dark:text-amber-500",
          )}
        >
          Set your <b>business number</b> in Settings → General first — links and QR codes need it
          to know where to send people.
        </section>
      )}

      {/* Where leads come from (#54) */}
      <section className={cn(CARD, "p-4 sm:p-6")}>
        <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <BarChart3 className="h-4 w-4 text-muted-foreground" /> Where your customers came from
        </h2>
        <p className="mt-0.5 mb-3 text-[12.5px] text-muted-foreground">
          First touch per contact — an ad lead stays credited to the ad even if they later scan a
          QR.
        </p>
        {stats.length === 0 ? (
          <p className="rounded-xl border border-dashed py-6 text-center text-[12.5px] text-muted-foreground dark:border-white/15">
            No contacts yet.
          </p>
        ) : (
          <div className="space-y-1.5">
            {stats.map((s, i) => {
              const pct = totalContacts ? Math.round((s.contacts / totalContacts) * 100) : 0;
              return (
                <div
                  key={i}
                  className="flex items-center gap-3 rounded-xl border p-2.5 dark:border-[#222d34]"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#00a884]/12 text-[#008069] dark:text-[#25d366]">
                    {SOURCE_ICON[s.type] || SOURCE_ICON.organic}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">
                      {s.label || SOURCE_LABEL[s.type] || s.type}
                    </span>
                    <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/10">
                      <span
                        className="block h-full rounded-full bg-[#00a884]"
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[14px] font-semibold tabular-nums">
                      {s.contacts}
                    </span>
                    <span className="block text-[10.5px] text-muted-foreground">{pct}%</span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Links (#51) */}
      <section className={cn(CARD, "p-4 sm:p-6")}>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 text-base font-semibold tracking-tight">
            Links &amp; QR codes
          </h2>
          <Button
            onClick={() =>
              setEditing({
                id: "",
                code: "",
                name: "",
                message: "",
                channel: "",
                clicks: 0,
                chats: 0,
                lastClickAt: "",
                active: true,
              })
            }
            size="sm"
            className={cn(PRIMARY_BTN, "h-9 gap-1.5 px-3.5 text-[13px]")}
          >
            <Plus className="h-4 w-4" /> New link
          </Button>
        </div>
        <p className="mb-4 text-[12.5px] leading-relaxed text-muted-foreground">
          Each one counts its clicks and tags every resulting conversation, so you can tell a table
          tent from an Instagram bio. Print the QR, paste the link — the message stays editable
          after.
        </p>

        {links === null ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
        ) : links.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed py-10 text-center dark:border-white/15">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00a884]/10">
              <QrCode className="h-5 w-5 text-[#00a884]" />
            </span>
            <p className="text-[13.5px] font-medium">No links yet</p>
            <p className="max-w-xs text-[12px] leading-relaxed text-muted-foreground">
              Start with one for your Instagram bio and one QR for the counter — then compare them
              here.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {links.map((l) => (
              <div
                key={l.id}
                className={cn(
                  "rounded-xl border p-3 dark:border-[#222d34]",
                  !l.active && "opacity-60",
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[13.5px] font-medium">{l.name}</span>
                      {l.channel && (
                        <Badge variant="secondary" className="text-[10px]">
                          {l.channel}
                        </Badge>
                      )}
                      {!l.active && (
                        <Badge variant="secondary" className="text-[10px]">
                          off
                        </Badge>
                      )}
                    </span>
                    <code className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">
                      {short(l)}
                    </code>
                  </span>

                  <span className="flex shrink-0 items-center gap-3 text-center">
                    <span>
                      <span className="flex items-center gap-1 text-[13px] font-semibold tabular-nums">
                        <MousePointerClick className="h-3 w-3 text-muted-foreground" />
                        {l.clicks}
                      </span>
                      <span className="text-[10px] text-muted-foreground">clicks</span>
                    </span>
                    <span>
                      <span className="flex items-center gap-1 text-[13px] font-semibold tabular-nums text-[#008069] dark:text-[#25d366]">
                        <MessageSquareText className="h-3 w-3" />
                        {l.chats}
                      </span>
                      <span className="text-[10px] text-muted-foreground">chats</span>
                    </span>
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t pt-2.5 dark:border-[#222d34]">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => copy(l)}
                    className="h-8 gap-1.5"
                  >
                    {copied === l.id ? (
                      <Check className="h-3.5 w-3.5 text-[#00a884]" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    {copied === l.id ? "Copied" : "Copy"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setQrTarget(l)}
                    className="h-8 gap-1.5"
                  >
                    <QrCode className="h-3.5 w-3.5" /> QR
                  </Button>
                  <a href={short(l)} target="_blank" rel="noopener noreferrer">
                    <Button variant="outline" size="sm" className="h-8 gap-1.5">
                      <ExternalLink className="h-3.5 w-3.5" /> Test
                    </Button>
                  </a>
                  <Button variant="outline" size="sm" onClick={() => setEditing(l)} className="h-8">
                    Edit
                  </Button>
                  <span className="ml-auto flex items-center gap-2">
                    <Switch
                      checked={l.active}
                      onCheckedChange={(v) => toggle(l, !!v)}
                      size="sm"
                      className="data-checked:bg-[#00a884]"
                    />
                    <button
                      onClick={() => setDeleteTarget(l)}
                      aria-label="Delete link"
                      className="rounded-full p-1.5 text-muted-foreground transition hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {editing && (
        <LinkDialog
          link={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
      {qrTarget && (
        <QrDialog link={qrTarget} shortUrl={short(qrTarget)} onClose={() => setQrTarget(null)} />
      )}

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(o) => {
          if (!o) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
            <DialogDescription>
              Anything already printed with this QR stops working. Contacts already attributed to it
              keep their source.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={doDelete} className="gap-1.5">
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LinkDialog({
  link,
  onClose,
  onSaved,
}: {
  link: TrackedLink;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = !link.id;
  const [name, setName] = React.useState(link.name);
  const [message, setMessage] = React.useState(link.message);
  const [channel, setChannel] = React.useState(link.channel);
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    const body = { name, message, channel };
    const res = isNew
      ? await fetch("/api/links", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      : await fetch(`/api/links/${link.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.ok) {
      toast.success(isNew ? "Link created" : "Link saved");
      onSaved();
    } else toast.error(d.error || "Could not save");
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-h-[88vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? "New tracked link" : "Edit link"}</DialogTitle>
          <DialogDescription>
            Clicks are counted, and the resulting chat is tagged with this link.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <div>
            <Label className="mb-1 block text-[12.5px] font-medium">Name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder="Counter QR"
              className={cn(FIELD, "h-10")}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Only you see this — it labels the stats.
            </p>
          </div>
          <div>
            <Label className="mb-1 block text-[12.5px] font-medium">
              Channel <span className="opacity-60">(optional)</span>
            </Label>
            <Input
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              maxLength={30}
              placeholder="qr, instagram, packaging…"
              className={cn(FIELD, "h-10")}
            />
          </div>
          <div>
            <Label className="mb-1 block text-[12.5px] font-medium">Prefilled message</Label>
            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              maxLength={600}
              placeholder="Hi! I'd like to know more about…"
              className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
            />
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              What the customer&apos;s message box is pre-filled with. A short tracking tag is added
              on the end automatically — that&apos;s what links the chat back to this link.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={saving || !name.trim()}
            className={cn(PRIMARY_BTN, "h-10 gap-1.5")}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{" "}
            {isNew ? "Create" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function QrDialog({
  link,
  shortUrl,
  onClose,
}: {
  link: TrackedLink;
  shortUrl: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{link.name}</DialogTitle>
          <DialogDescription>
            Scanning opens WhatsApp with your message ready to send.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-3">
          <div className="rounded-2xl bg-white p-3 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/links/${link.id}/qr?format=svg&size=512`}
              alt={`QR code for ${link.name}`}
              className="h-48 w-48"
            />
          </div>
          <code className="max-w-full truncate text-[11.5px] text-muted-foreground">
            {shortUrl}
          </code>
        </div>

        <Separator />

        <div className="flex flex-wrap gap-2">
          <a href={`/api/links/${link.id}/qr?format=svg&download=1`} className="flex-1">
            <Button variant="outline" className="w-full gap-1.5">
              <Download className="h-4 w-4" /> SVG
            </Button>
          </a>
          <a href={`/api/links/${link.id}/qr?format=png&size=1024&download=1`} className="flex-1">
            <Button variant="outline" className="w-full gap-1.5">
              <Download className="h-4 w-4" /> PNG
            </Button>
          </a>
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          SVG prints crisply at any size — use it for posters. PNG (1024px) suits social posts.
        </p>
      </DialogContent>
    </Dialog>
  );
}
