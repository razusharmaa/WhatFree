"use client";

// Small confirmation dialogs used by the inbox orchestrator. Presentational —
// they hold no state of their own; the shell owns the open flag and the action.
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle, ExternalLink, LogOut, Send, Trash2 } from "lucide-react";
import { buildWhatsAppBusinessUrl, type ChargeRisk } from "@/lib/wa-pricing";

/** A reusable confirm prompt. Open when `state` is set; the shell owns that state. */
export function ConfirmDialog({
  state,
  onOpenChange,
}: {
  state: {
    title: string;
    message: string;
    confirmLabel?: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={!!state} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{state?.title}</DialogTitle>
          <DialogDescription>{state?.message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={state?.destructive ? "destructive" : "default"}
            className={state?.destructive ? "gap-1.5" : "gap-1.5 bg-[#00a884] hover:bg-[#008f72]"}
            onClick={() => {
              state?.onConfirm();
              onOpenChange(false);
            }}
          >
            {state?.destructive && <Trash2 className="h-4 w-4" />}{" "}
            {state?.confirmLabel || "Confirm"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type ChargeWarningState = {
  risk: ChargeRisk;
  phone?: string;
  prefillText?: string;
  actionLabel?: string;
  onForceSend: () => void;
};

/**
 * Shown when Admin → WhatsApp charge warning is ON and an outbound message
 * could incur Meta Cloud API charges or fail outside the 24h window.
 * Offers a free WhatsApp Business deep-link, Cancel, or explicit Force Send.
 */
export function ChargeWarningDialog({
  state,
  onOpenChange,
}: {
  state: ChargeWarningState | null;
  onOpenChange: (open: boolean) => void;
}) {
  const waUrl = state?.phone ? buildWhatsAppBusinessUrl(state.phone, state.prefillText) : "";
  return (
    <Dialog open={!!state} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            {state?.risk.title || "WhatsApp Cloud API charge warning"}
          </DialogTitle>
          <DialogDescription className="pt-1 text-foreground/90">
            {state?.risk.summary}
          </DialogDescription>
        </DialogHeader>

        {state?.risk.detail && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-50/80 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
            {state.risk.detail}
          </div>
        )}

        <div className="flex flex-col gap-2 pt-1">
          {waUrl && (
            <Button
              type="button"
              className="w-full gap-1.5 bg-[#00a884] text-white hover:bg-[#008f72]"
              onClick={() => {
                window.open(waUrl, "_blank", "noopener,noreferrer");
                onOpenChange(false);
              }}
            >
              <ExternalLink className="h-4 w-4" />
              Open in WhatsApp Business (Free)
            </Button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="gap-1.5"
              onClick={() => {
                const run = state?.onForceSend;
                onOpenChange(false);
                run?.();
              }}
            >
              <Send className="h-4 w-4" />
              {state?.actionLabel || "Force send"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Confirm signing out of the inbox. */
export function LogoutDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Log out of the inbox?</DialogTitle>
          <DialogDescription>
            You&apos;ll need your password or fingerprint to get back in.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} className="gap-1.5">
            <LogOut className="h-4 w-4" /> Log out
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Confirm permanently deleting the open conversation. */
export function DeleteChatDialog({
  open,
  onOpenChange,
  chatName,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chatName: string;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this conversation?</DialogTitle>
          <DialogDescription>
            All messages with {chatName} will be permanently removed. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} className="gap-1.5">
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
