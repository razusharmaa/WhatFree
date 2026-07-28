"use client";

// Per-message action sheet (reply / copy / forward / select / delete) and the
// forward picker (send to a typed number or an existing contact).
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Reply,
  Copy,
  Forward,
  CheckSquare,
  Trash2,
  Loader2,
  Send,
  Download,
  ImageIcon,
} from "lucide-react";
import { initials } from "@/lib/format";
import type { Msg, Chat } from "@/components/inbox/types";

/** Long-press / right-click action sheet for a single message. Open when `msg` is set. */
export function MessageActionsDialog({
  msg,
  onClose,
  onReply,
  onCopy,
  onForward,
  onSelectMore,
  onDelete,
  onCopyImage,
  onDownloadImage,
}: {
  msg: Msg | null;
  onClose: () => void;
  onReply: () => void;
  onCopy: () => void;
  onForward: () => void;
  onSelectMore: () => void;
  onDelete: () => void;
  onCopyImage: () => void;
  onDownloadImage: () => void;
}) {
  const isImage = msg?.type === "image";
  // Private notes are internal: no Reply / Forward / Select (any of those could
  // push the note toward WhatsApp) — only Copy and Delete.
  const isNote = msg?.type === "note";
  // Forwarding re-sends via the text/image pipeline — docs, audio, video and
  // stickers can't be re-sent that way, so hide Forward for them.
  const canForward =
    !isNote && (msg?.type === "text" || msg?.type === "image" || msg?.type === "other");
  return (
    <Dialog
      open={!!msg}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-xs">
        <DialogHeader>
          <DialogTitle className="line-clamp-2 min-w-0 pr-8 text-sm font-normal leading-snug text-muted-foreground wrap-anywhere">
            {isNote ? "📝 " : ""}
            {(msg?.text || "📷 Photo").slice(0, 90)}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-1">
          {isImage && (
            <>
              <Button variant="ghost" className="justify-start gap-2.5" onClick={onCopyImage}>
                <ImageIcon className="h-4 w-4 text-[#00a884]" /> Copy image
              </Button>
              <Button variant="ghost" className="justify-start gap-2.5" onClick={onDownloadImage}>
                <Download className="h-4 w-4 text-[#00a884]" /> Download
              </Button>
            </>
          )}
          {!isNote && (
            <Button variant="ghost" className="justify-start gap-2.5" onClick={onReply}>
              <Reply className="h-4 w-4 text-[#00a884]" /> Reply
            </Button>
          )}
          <Button variant="ghost" className="justify-start gap-2.5" onClick={onCopy}>
            <Copy className="h-4 w-4 text-[#00a884]" /> {isImage ? "Copy text" : "Copy"}
          </Button>
          {canForward && (
            <Button variant="ghost" className="justify-start gap-2.5" onClick={onForward}>
              <Forward className="h-4 w-4 text-[#00a884]" /> Forward
            </Button>
          )}
          {!isNote && (
            <Button variant="ghost" className="justify-start gap-2.5" onClick={onSelectMore}>
              <CheckSquare className="h-4 w-4 text-[#00a884]" /> Select more
            </Button>
          )}
          <Button
            variant="ghost"
            className="justify-start gap-2.5 text-red-600 hover:text-red-600"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Forward one or more messages to a typed number or an existing contact. Open when `msgs` is non-empty. */
export function ForwardDialog({
  msgs,
  onClose,
  phone,
  onPhone,
  search,
  onSearch,
  sending,
  onForward,
  chats,
}: {
  msgs: Msg[];
  onClose: () => void;
  phone: string;
  onPhone: (v: string) => void;
  search: string;
  onSearch: (v: string) => void;
  sending: boolean;
  onForward: (to: string) => void;
  chats: Chat[];
}) {
  return (
    <Dialog
      open={msgs.length > 0}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            Forward {msgs.length > 1 ? `${msgs.length} messages` : "message"}
          </DialogTitle>
          <DialogDescription className="line-clamp-2 min-w-0 wrap-anywhere">
            {(msgs[0]?.text || "📷 Photo").slice(0, 90)}
            {msgs.length > 1 ? " …" : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input
            placeholder="Send to number… e.g. 97798XXXXXXXX"
            value={phone}
            onChange={(e) => onPhone(e.target.value)}
            inputMode="tel"
          />
          <Button
            onClick={() => onForward(phone)}
            disabled={sending || phone.replace(/[^\d]/g, "").length < 8}
            className="shrink-0 bg-[#00a884] p-0 px-3 hover:bg-[#008f72]"
            aria-label="Forward to number"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
        <Input
          placeholder="Search contacts…"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
        <div className="max-h-56 space-y-1 overflow-y-auto">
          {chats.filter(
            (c) => c.phone.includes(search) || c.name.toLowerCase().includes(search.toLowerCase()),
          ).length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {search ? "No contacts match your search." : "No contacts yet."}
            </p>
          )}
          {chats
            .filter(
              (c) =>
                c.phone.includes(search) || c.name.toLowerCase().includes(search.toLowerCase()),
            )
            .slice(0, 30)
            .map((c) => (
              <button
                key={c.phone}
                onClick={() => onForward(c.phone)}
                disabled={sending}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-[#00a884]/10 disabled:opacity-50"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#00a884]/15 text-sm font-semibold text-[#008069] dark:text-[#25d366]">
                  {initials(c.name, c.phone)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.name || "+" + c.phone}</p>
                  <p className="truncate text-xs text-muted-foreground">+{c.phone}</p>
                </div>
                <Forward className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
