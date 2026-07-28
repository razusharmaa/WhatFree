"use client";

// Automation settings (Service D): keyword auto-replies (#25) and the human
// handoff (#30). Rules answer instantly 24/7 — before the AI ever runs.
import * as React from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { Loader2, Plus, Trash2, ChevronDown, Zap, Hand, MessageSquareReply } from "lucide-react";
import { CARD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import type { KeywordRule, HandoffConfig } from "@/server/inbox/automation";

const MATCH_LABEL: Record<KeywordRule["match"], string> = {
  contains: "contains",
  exact: "is exactly",
  starts: "starts with",
};

const blankRule = (): KeywordRule => ({
  keyword: "",
  match: "contains",
  replyText: "",
  imageUrl: "",
  buttons: [],
  enabled: true,
  hits: 0,
});

export function AutomationManager() {
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [rules, setRules] = React.useState<KeywordRule[]>([]);
  const [handoff, setHandoff] = React.useState<HandoffConfig>({
    enabled: false,
    keywords: [],
    reply: "",
  });
  const [handoffKw, setHandoffKw] = React.useState("");

  React.useEffect(() => {
    fetch("/api/automation")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setRules(d.rules || []);
          setHandoff(d.handoff || { enabled: false, keywords: [], reply: "" });
          setHandoffKw((d.handoff?.keywords || []).join(", "));
        }
      })
      .catch(() => toast.error("Could not load automation settings"))
      .finally(() => setLoading(false));
  }, []);

  const setRule = (i: number, patch: Partial<KeywordRule>) =>
    setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setButton = (i: number, bi: number, v: string) =>
    setRules((rs) =>
      rs.map((r, j) => {
        if (j !== i) return r;
        const buttons = [...r.buttons];
        buttons[bi] = v;
        return { ...r, buttons: buttons.filter((b, k) => b || k < buttons.length - 1) };
      }),
    );

  const save = async () => {
    setSaving(true);
    const res = await fetch("/api/automation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rules: rules.filter((r) => r.keyword.trim() && (r.replyText.trim() || r.imageUrl.trim())),
        handoff: {
          ...handoff,
          keywords: handoffKw
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean),
        },
      }),
    });
    setSaving(false);
    if (res.ok) {
      const d = await res.json();
      setRules(d.rules || []);
      setHandoff(d.handoff);
      setHandoffKw((d.handoff?.keywords || []).join(", "));
      toast.success("Automation saved");
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not save");
  };

  if (loading) {
    return (
      <div className="mx-auto flex max-w-3xl justify-center py-16 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* keyword auto-replies (#25) */}
      <div className={`${CARD} p-5 md:p-6`}>
        <div className="mb-1 flex items-center gap-2">
          <Zap className="h-5 w-5 text-[#00a884]" />
          <h2 className="text-lg font-semibold">Keyword auto-replies</h2>
        </div>
        <p className="mb-5 text-sm text-muted-foreground">
          When a customer&apos;s message matches a keyword, the reply goes out instantly — 24/7,
          before the AI. Top rule wins. Replies can carry an image or up to 3 quick-reply buttons.
        </p>

        <div className="space-y-3">
          {rules.length === 0 && (
            <p className="rounded-xl border border-dashed border-black/15 px-4 py-6 text-center text-sm text-muted-foreground dark:border-white/15">
              No rules yet. Example: <b>price</b> → “Our packages start at Rs. 999 — reply{" "}
              <b>menu</b> for the full list.”
            </p>
          )}
          {rules.map((r, i) => (
            <div key={i} className="space-y-2.5 rounded-xl border p-3.5 dark:border-[#222d34]">
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 text-xs text-muted-foreground">If message</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger className="flex h-9 w-27.5 shrink-0 items-center justify-between gap-1 rounded-lg border bg-background px-2.5 text-xs font-medium transition hover:bg-muted dark:border-[#222d34] dark:bg-[#202c33]">
                      {MATCH_LABEL[r.match]}
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="min-w-32.5">
                      <DropdownMenuRadioGroup
                        value={r.match}
                        onValueChange={(v) =>
                          setRule(i, { match: (v as KeywordRule["match"]) ?? "contains" })
                        }
                      >
                        <DropdownMenuRadioItem value="contains">contains</DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="exact">is exactly</DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="starts">starts with</DropdownMenuRadioItem>
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Input
                    value={r.keyword}
                    onChange={(e) => setRule(i, { keyword: e.target.value })}
                    placeholder="keyword, e.g. price"
                    className="h-9 min-w-0 flex-1"
                  />
                </div>
                <div className="flex items-center gap-2 sm:ml-auto">
                  {r.hits > 0 && (
                    <span className="text-[11px] text-muted-foreground">
                      {r.hits} hit{r.hits === 1 ? "" : "s"}
                    </span>
                  )}
                  <Switch
                    checked={r.enabled}
                    onCheckedChange={(v) => setRule(i, { enabled: !!v })}
                    className="data-checked:bg-[#00a884]"
                  />
                  <button
                    onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}
                    aria-label="Remove rule"
                    className="rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <Textarea
                value={r.replyText}
                onChange={(e) => setRule(i, { replyText: e.target.value })}
                placeholder="Reply message…"
                rows={2}
                className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  value={r.imageUrl}
                  onChange={(e) => setRule(i, { imageUrl: e.target.value })}
                  placeholder="Image URL (optional — reply becomes the caption)"
                  className="h-9 text-xs"
                />
                <div className="flex gap-1.5">
                  {[0, 1, 2].map((bi) => (
                    <Input
                      key={bi}
                      value={r.buttons[bi] || ""}
                      onChange={(e) => setButton(i, bi, e.target.value)}
                      placeholder={`Button ${bi + 1}`}
                      maxLength={20}
                      disabled={!!r.imageUrl}
                      title={r.imageUrl ? "Buttons can't be combined with an image" : ""}
                      className="h-9 min-w-0 flex-1 text-xs"
                    />
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>

        <Button
          variant="outline"
          onClick={() => setRules((rs) => [...rs, blankRule()])}
          className="mt-3 h-10 gap-1.5 rounded-xl"
        >
          <Plus className="h-4 w-4" /> Add rule
        </Button>
      </div>

      {/* human handoff (#30) */}
      <div className={`${CARD} p-5 md:p-6`}>
        <div className="mb-1 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Hand className="h-5 w-5 text-[#00a884]" />
            <h2 className="text-lg font-semibold">Human handoff</h2>
          </div>
          <Switch
            checked={handoff.enabled}
            onCheckedChange={(v) => setHandoff((h) => ({ ...h, enabled: !!v }))}
            className="data-checked:bg-[#00a884]"
          />
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          When a customer types one of these words, the AI stops for that chat, the conversation is
          auto-assigned to an agent, and the team gets a push notification.
        </p>
        <div className={`space-y-3 ${handoff.enabled ? "" : "pointer-events-none opacity-50"}`}>
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              Trigger words (comma-separated)
            </p>
            <Input
              value={handoffKw}
              onChange={(e) => setHandoffKw(e.target.value)}
              placeholder="agent, human, support"
              className="h-10"
            />
          </div>
          <div>
            <p className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <MessageSquareReply className="h-3 w-3" /> Confirmation sent to the customer
            </p>
            <Textarea
              value={handoff.reply}
              onChange={(e) => setHandoff((h) => ({ ...h, reply: e.target.value }))}
              rows={2}
              className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
            />
          </div>
        </div>
      </div>

      <Button
        onClick={save}
        disabled={saving}
        className={`${PRIMARY_BTN} h-11 w-full gap-1.5 sm:w-auto`}
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save automation
      </Button>
    </div>
  );
}
