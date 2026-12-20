"use client";

// Assorted smaller inbox dialogs: in-chat search, the media/links viewer, the
// edit-name form, the new-chat composer, and the fullscreen image overlay.
// All presentational — the orchestrator owns the state and passes it in.
import * as React from "react";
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
import { Link2, Loader2, Send, X, MessageSquareText, ExternalLink } from "lucide-react";
import { timeShort } from "@/lib/format";
import type { Hit, MediaData } from "@/components/inbox/types";

/**
 * Media + links shared in the open conversation. Self-fetching and
 * cursor-paginated per tab: 30 items per page, more load automatically as you
 * scroll (IntersectionObserver sentinel) - huge chats never load everything.
 */
export function MediaLinksDialog({
  open,
  onOpenChange,
  phone,
  onPreview,
  onJump,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  phone: string | null;
  onPreview: (src: string) => void;
  onJump: (id: string, createdAt: string) => void; // scroll the chat to this message
}) {
  type MediaItem = { id: string; src: string; caption: string; createdAt: string };
  type LinkItem = { id: string; url: string; createdAt: string };
  type TabState<T> = {
    items: T[];
    before: string;
    hasMore: boolean;
    total: number | null;
    loaded: boolean;
  };

  const [tab, setTab] = React.useState<"media" | "links">("media");
  const [media, setMedia] = React.useState<TabState<MediaItem>>({
    items: [],
    before: "",
    hasMore: false,
    total: null,
    loaded: false,
  });
  const [links, setLinks] = React.useState<TabState<LinkItem>>({
    items: [],
    before: "",
    hasMore: false,
    total: null,
    loaded: false,
  });
  const busyRef = React.useRef(false);
  const listRef = React.useRef<HTMLDivElement>(null);
  const sentinelRef = React.useRef<HTMLDivElement>(null);

  const loadPage = React.useCallback(
    async (which: "media" | "links", reset = false) => {
      if (!phone || busyRef.current) return;
      busyRef.current = true;
      try {
        const before = reset ? "" : which === "media" ? media.before : links.before;
        const res = await fetch(
          `/api/chats/${encodeURIComponent(phone)}/media?tab=${which}${before ? `&before=${encodeURIComponent(before)}` : ""}`,
        );
        const d = await res.json();
        const next = { before: (d.nextBefore as string) || "", hasMore: !!d.hasMore, loaded: true };
        if (which === "media") {
          setMedia((p) => {
            const base = reset ? [] : p.items;
            const have = new Set(base.map((i) => i.id));
            return {
              ...next,
              total: d.total ?? p.total,
              items: [...base, ...((d.items || []) as MediaItem[]).filter((i) => !have.has(i.id))],
            };
          });
        } else {
          setLinks((p) => {
            const base = reset ? [] : p.items;
            const have = new Set(base.map((i) => i.url)); // dedupe repeated URLs across pages
            return {
              ...next,
              total: d.total ?? p.total,
              items: [...base, ...((d.items || []) as LinkItem[]).filter((i) => !have.has(i.url))],
            };
          });
        }
      } catch {
        /* transient */
      } finally {
        busyRef.current = false;
      }
    },
    [phone, media.before, links.before],
  );

  // Opening (or switching chats) starts fresh; each tab lazy-loads on first visit.
  React.useEffect(() => {
    if (!open) return;
    setMedia({ items: [], before: "", hasMore: false, total: null, loaded: false });
    setLinks({ items: [], before: "", hasMore: false, total: null, loaded: false });
    setTab("media");
    loadPage("media", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phone]);
  React.useEffect(() => {
    if (open && tab === "links" && !links.loaded) loadPage("links", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, open]);

  // Infinite scroll inside the dialog list.
  const cur = tab === "media" ? media : links;
  React.useEffect(() => {
    if (!open || !cur.hasMore) return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadPage(tab);
      },
      { root: listRef.current, rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [open, tab, cur.hasMore, loadPage]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Media & links</DialogTitle>
        </DialogHeader>
        <div className="flex gap-1 rounded-full bg-[#f0f2f5] p-1 dark:bg-[#202c33]">
          {(["media", "links"] as const).map((t) => {
            const st = t === "media" ? media : links;
            return (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 rounded-full py-1.5 text-sm font-medium capitalize transition ${tab === t ? "bg-white text-[#008069] shadow-sm dark:bg-[#2a3942] dark:text-[#25d366]" : "text-muted-foreground"}`}
              >
                {t} {st.total !== null ? `(${st.total})` : ""}
              </button>
            );
          })}
        </div>
        <div ref={listRef} className="max-h-80 overflow-y-auto">
          {!cur.loaded ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : tab === "media" ? (
            media.items.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No photos in this chat.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {media.items.map((im) => (
                  <div key={im.id} className="group relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={im.src}
                      alt={im.caption}
                      onClick={() => onPreview(im.src)}
                      className="aspect-square w-full cursor-pointer rounded-md object-cover"
                      loading="lazy"
                    />
                    <button
                      onClick={() => onJump(im.id, im.createdAt)}
                      title="Show in chat"
                      aria-label="Show in chat"
                      className="absolute bottom-1 right-1 rounded-md bg-black/55 p-1 text-white opacity-90 transition hover:bg-black/75 active:scale-90"
                    >
                      <MessageSquareText className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : links.items.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No links in this chat.</p>
          ) : (
            <div className="space-y-1">
              {links.items.map((l, i) => (
                // Row click = jump to the message in the chat; the arrow opens the URL.
                <div
                  key={l.id + i}
                  onClick={() => onJump(l.id, l.createdAt)}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm transition hover:bg-[#00a884]/5 active:scale-[0.99] dark:border-[#222d34]"
                >
                  <Link2 className="h-4 w-4 shrink-0 text-[#00a884]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[#027eb5] dark:text-[#53bdeb]">
                      {l.url}
                    </span>
                    <span className="block text-[10px] text-muted-foreground">
                      {timeShort(l.createdAt)} · tap to show in chat
                    </span>
                  </span>
                  <a
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title="Open link"
                    aria-label="Open link"
                    className="shrink-0 rounded-full p-2 text-muted-foreground transition hover:bg-black/5 hover:text-foreground active:scale-90 dark:hover:bg-white/10"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              ))}
            </div>
          )}
          {/* pagination sentinel */}
          {cur.loaded && cur.hasMore && (
            <div ref={sentinelRef} className="flex justify-center py-3">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          )}
          {cur.loaded && !cur.hasMore && cur.items.length > 30 && (
            <p className="py-2 text-center text-[11px] text-muted-foreground">All loaded</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
/** Edit the inbox-only display name for a contact. */
export function EditNameDialog({
  open,
  onOpenChange,
  value,
  onChange,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit name</DialogTitle>
          <DialogDescription>
            Shown only inside this inbox. Leave empty to use their WhatsApp profile name.
          </DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          placeholder="e.g. Raju — VIP reseller"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSave();
          }}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={onSave} className="bg-[#00a884] hover:bg-[#008f72]">
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Start a brand-new conversation with any number. */
export function NewChatDialog({
  open,
  onOpenChange,
  phone,
  onPhone,
  text,
  onText,
  sending,
  onSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  phone: string;
  onPhone: (v: string) => void;
  text: string;
  onText: (v: string) => void;
  sending: boolean;
  onSend: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New chat</DialogTitle>
          <DialogDescription>
            Send a WhatsApp message to any number (with country code). If they haven&apos;t messaged
            you within 24h, WhatsApp may require an approved template instead.
          </DialogDescription>
        </DialogHeader>
        <Input
          placeholder="Number with country code, e.g. 9779812345678"
          value={phone}
          onChange={(e) => onPhone(e.target.value)}
          inputMode="tel"
        />
        <textarea
          placeholder="Message…"
          value={text}
          onChange={(e) => onText(e.target.value)}
          rows={3}
          className="w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#00a884]"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={onSend}
            disabled={sending || phone.replace(/[^\d]/g, "").length < 8 || !text.trim()}
            className="gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{" "}
            Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Preview + caption an image before sending it to the open chat. Open when `pending` is set. */
export function ImageConfirmDialog({
  pending,
  caption,
  onCaption,
  sending,
  chatName,
  onCancel,
  onSend,
}: {
  pending: { file?: File; url: string; templateId?: string } | null;
  caption: string;
  onCaption: (v: string) => void;
  sending: boolean;
  chatName: string;
  onCancel: () => void;
  onSend: () => void;
}) {
  return (
    <Dialog
      open={!!pending}
      onOpenChange={(o) => {
        if (!o) onCancel();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Send image to {chatName}?</DialogTitle>
        </DialogHeader>
        {pending && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pending.url}
            alt="to send"
            className="max-h-72 w-full rounded-lg bg-black/5 object-contain"
          />
        )}
        <textarea
          autoFocus
          rows={3}
          placeholder="Add or edit caption (optional)…"
          value={caption}
          onChange={(e) => onCaption(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !e.repeat) {
              e.preventDefault();
              onSend();
            }
          }}
          className="w-full resize-none rounded-xl border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#00a884]"
        />
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={sending}>
            Cancel
          </Button>
          <Button
            onClick={onSend}
            disabled={sending}
            className="gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{" "}
            Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Fullscreen tap-to-close image viewer (Esc also closes). Renders nothing when `src` is null. */
export function ImagePreviewOverlay({ src, onClose }: { src: string | null; onClose: () => void }) {
  React.useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [src, onClose]);
  if (!src) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
    >
      <button
        className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white"
        aria-label="Close"
      >
        <X className="h-6 w-6" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="preview" className="max-h-full max-w-full rounded-lg object-contain" />
    </div>
  );
}
