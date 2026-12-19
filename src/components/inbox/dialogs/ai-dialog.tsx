"use client";

// AI auto-reply integration settings: off (manual inbox), n8n webhook, or a
// custom HTTP backend, plus the fallback-on-error behaviour and a test button.
import Link from "next/link";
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
import { Loader2, Zap, Sparkles, ArrowRight } from "lucide-react";
import type { AiCfg } from "@/components/inbox/types";

export function AiDialog({
  open,
  onOpenChange,
  ai,
  aiGlobalOff,
  onChange,
  testing,
  onTest,
  saving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ai: AiCfg | null;
  aiGlobalOff?: boolean;
  onChange: (cfg: AiCfg) => void;
  testing: boolean;
  onTest: () => void;
  saving: boolean;
  onSave: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>AI integration</DialogTitle>
          <DialogDescription>
            Connect any AI backend, or turn it off for a fully manual inbox. No code needed.
          </DialogDescription>
        </DialogHeader>
        {aiGlobalOff && (
          <div className="rounded-xl border border-amber-400/50 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/30 dark:text-amber-200">
            <b>AI auto-reply is currently forced OFF globally</b> in{" "}
            <Link href="/admin" className="underline">
              Admin dashboard
            </Link>
            . Re-enable it there when you want automated replies to resume.
          </div>
        )}
        {!ai ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { m: "off", label: "Off", hint: "Manual only" },
                  { m: "n8n", label: "n8n", hint: "Webhook URL" },
                  { m: "webhook", label: "Custom", hint: "Any HTTP API" },
                  { m: "direct", label: "Direct", hint: "This app's AI key" },
                ] as const
              ).map((o) => (
                <button
                  key={o.m}
                  onClick={() => onChange({ ...ai, mode: o.m })}
                  className={`rounded-xl border p-3 text-center transition ${ai.mode === o.m ? "border-[#00a884] bg-[#00a884]/10" : "hover:bg-muted dark:border-[#222d34]"}`}
                >
                  <p className="text-sm font-semibold">{o.label}</p>
                  <p className="text-[11px] text-muted-foreground">{o.hint}</p>
                </button>
              ))}
            </div>

            {ai.mode === "off" ? (
              <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">
                AI is off. Customer messages are logged for you to answer manually — nothing is
                auto-sent.
              </p>
            ) : ai.mode === "direct" ? (
              <>
                <div className="flex items-start gap-2.5 rounded-xl border border-[#00a884]/30 bg-[#00a884]/5 p-3">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#00a884]" />
                  <p className="text-sm text-muted-foreground">
                    Uses the API key configured in{" "}
                    <b className="text-foreground">Admin → AI provider</b> — no separate URL needed
                    here. That page also has the optional knowledge base and per-feature toggles.
                  </p>
                </div>
                <Link
                  href="/admin/ai-provider"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#008069] hover:underline dark:text-[#25d366]"
                >
                  Open AI provider settings <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Fallback reply{" "}
                    <span className="opacity-60">
                      (when the AI errors — leave empty to stay silent)
                    </span>
                  </p>
                  <Input
                    placeholder="Sorry, please try again in a moment."
                    value={ai.fallback}
                    onChange={(e) => onChange({ ...ai, fallback: e.target.value })}
                  />
                  <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={ai.sendFallbackOnError}
                      onChange={(e) => onChange({ ...ai, sendFallbackOnError: e.target.checked })}
                      className="h-4 w-4 accent-[#00a884]"
                    />
                    Send the fallback when the AI is unreachable
                  </label>
                </div>
                <Button
                  variant="outline"
                  onClick={onTest}
                  disabled={testing}
                  className="w-full gap-2"
                >
                  {testing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Zap className="h-4 w-4" />
                  )}{" "}
                  Send a test message
                </Button>
              </>
            ) : (
              <>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    {ai.mode === "n8n" ? "n8n Webhook URL" : "Webhook URL"}
                  </p>
                  <Input
                    placeholder="https://your-host/webhook/whatsapp-in"
                    value={ai.url}
                    onChange={(e) => onChange({ ...ai, url: e.target.value })}
                  />
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Receives{" "}
                    <code className="rounded bg-muted px-1">
                      {"{ from, name, text, phone, message, wamid }"}
                    </code>{" "}
                    and must reply with JSON{" "}
                    <code className="rounded bg-muted px-1">{"{ output }"}</code> (or reply / text /
                    message).
                  </p>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Authorization header <span className="opacity-60">(optional)</span>
                  </p>
                  <Input
                    placeholder="Bearer your-secret-token"
                    value={ai.authHeader}
                    onChange={(e) => onChange({ ...ai, authHeader: e.target.value })}
                  />
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Fallback reply{" "}
                    <span className="opacity-60">
                      (when the AI errors — leave empty to stay silent)
                    </span>
                  </p>
                  <Input
                    placeholder="Sorry, please try again in a moment."
                    value={ai.fallback}
                    onChange={(e) => onChange({ ...ai, fallback: e.target.value })}
                  />
                  <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={ai.sendFallbackOnError}
                      onChange={(e) => onChange({ ...ai, sendFallbackOnError: e.target.checked })}
                      className="h-4 w-4 accent-[#00a884]"
                    />
                    Send the fallback when the AI is unreachable
                  </label>
                </div>
                <Button
                  variant="outline"
                  onClick={onTest}
                  disabled={testing || !ai.url}
                  className="w-full gap-2"
                >
                  {testing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Zap className="h-4 w-4" />
                  )}{" "}
                  Send a test message
                </Button>
              </>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={onSave}
            disabled={!ai || saving}
            className="gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
