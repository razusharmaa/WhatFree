"use client";

// Auto-routing settings (#5): decide who owns a brand-new conversation.
//   1. Keyword rules run first — "message contains X → assign to Y".
//   2. Round-robin (optional) fills in when no rule matched.
// Stored via /api/routing; applied in the webhook the moment a customer with
// no assigned agent messages in.
import * as React from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Loader2, Plus, Trash2, ChevronDown, Route, Check } from "lucide-react";
import {
  CARD,
  FIELD,
  PRIMARY_BTN,
  SEGMENT,
  SEGMENT_BTN,
  SEGMENT_BTN_ACTIVE,
} from "@/components/admin/admin-ui";
import type { Teammate } from "@/components/inbox/types";

type Rule = { keyword: string; assignTo: string };

export function RoutingManager() {
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [mode, setMode] = React.useState<"off" | "round-robin">("off");
  const [rules, setRules] = React.useState<Rule[]>([]);
  const [teammates, setTeammates] = React.useState<Teammate[]>([]);

  React.useEffect(() => {
    Promise.all([
      fetch("/api/routing").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/users/assignable").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([cfg, users]) => {
        if (cfg) {
          setMode(cfg.mode === "round-robin" ? "round-robin" : "off");
          setRules(cfg.rules || []);
        }
        if (users?.users) setTeammates(users.users);
      })
      .catch(() => toast.error("Could not load routing settings"))
      .finally(() => setLoading(false));
  }, []);

  const setRule = (i: number, patch: Partial<Rule>) =>
    setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    setSaving(true);
    const res = await fetch("/api/routing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, rules: rules.filter((r) => r.keyword.trim() && r.assignTo) }),
    });
    setSaving(false);
    if (res.ok) {
      const d = await res.json();
      setRules(d.rules || []);
      toast.success("Routing rules saved");
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Could not save");
    }
  };

  const nameOf = (username: string) =>
    teammates.find((t) => t.username === username)?.name || username || "Choose agent";

  if (loading) {
    return (
      <div className="mx-auto flex max-w-3xl justify-center py-16 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className={`${CARD} p-5 md:p-6`}>
        <div className="mb-1 flex items-center gap-2">
          <Route className="h-5 w-5 text-[#00a884]" />
          <h2 className="text-lg font-semibold">Auto-assign new chats</h2>
        </div>
        <p className="mb-5 text-sm text-muted-foreground">
          When a customer with no assigned agent messages in, these rules pick an owner
          automatically. Keyword rules are checked first; round-robin shares out everything else.
        </p>

        {/* Default mode */}
        <p className="mb-2 text-[13px] font-medium">If no keyword rule matches</p>
        <div className={`${SEGMENT} mb-6 grid max-w-sm grid-cols-2`}>
          {(
            [
              ["off", "Leave unassigned"],
              ["round-robin", "Round-robin"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              onClick={() => setMode(v)}
              className={`${SEGMENT_BTN} ${mode === v ? SEGMENT_BTN_ACTIVE : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === "round-robin" && (
          <p className="-mt-4 mb-6 text-xs text-muted-foreground">
            New chats rotate fairly across all {teammates.length} active team member
            {teammates.length === 1 ? "" : "s"}.
          </p>
        )}

        {/* Keyword rules */}
        <p className="mb-2 text-[13px] font-medium">Keyword rules</p>
        <div className="space-y-2.5">
          {rules.length === 0 && (
            <p className="rounded-xl border border-dashed border-black/15 px-4 py-5 text-center text-sm text-muted-foreground dark:border-white/15">
              No keyword rules yet. Example: messages containing <b>&quot;price&quot;</b> → assign
              to your sales agent.
            </p>
          )}
          {rules.map((r, i) => (
            <div
              key={i}
              className="flex flex-col gap-2 rounded-xl border border-black/6 p-2.5 sm:flex-row sm:items-center sm:border-0 sm:p-0 dark:border-[#222d34] sm:dark:border-0"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="shrink-0 text-xs text-muted-foreground">contains</span>
                <Input
                  value={r.keyword}
                  onChange={(e) => setRule(i, { keyword: e.target.value })}
                  placeholder="keyword, e.g. price"
                  className={`${FIELD} h-10 min-w-0 flex-1`}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-xs text-muted-foreground">→ assign</span>
                <DropdownMenu>
                  <DropdownMenuTrigger className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-black/10 bg-[#f0f2f5] px-3.5 text-sm transition hover:bg-black/5 sm:w-40 sm:flex-none dark:border-[#222d34] dark:bg-[#202c33] dark:hover:bg-[#2a3942]">
                    <span className="truncate">{nameOf(r.assignTo)}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56">
                    {teammates.map((t) => (
                      <DropdownMenuItem
                        key={t.username}
                        onClick={() => setRule(i, { assignTo: t.username })}
                      >
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#00a884]/15 text-[10px] font-bold uppercase text-[#008069] dark:text-[#25d366]">
                          {t.username.slice(0, 2)}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{t.name}</span>
                        {r.assignTo === t.username && (
                          <Check className="h-4 w-4 shrink-0 text-[#00a884]" />
                        )}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <button
                  onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}
                  aria-label="Remove rule"
                  className="shrink-0 rounded-full p-2 text-red-500 transition hover:bg-red-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            onClick={() => setRules((rs) => [...rs, { keyword: "", assignTo: "" }])}
            className="h-10 gap-1.5 rounded-xl"
          >
            <Plus className="h-4 w-4" /> Add rule
          </Button>
          <Button onClick={save} disabled={saving} className={`${PRIMARY_BTN} h-10 gap-1.5`}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save routing
          </Button>
        </div>
      </div>

      <div className={`${CARD} p-5 text-sm text-muted-foreground`}>
        <p className="mb-1 font-medium text-foreground">How it works</p>
        <ol className="list-inside list-decimal space-y-1">
          <li>A customer messages in and their chat has no assigned agent.</li>
          <li>Keyword rules run top-to-bottom — the first match wins.</li>
          <li>If none match and round-robin is on, the next agent in rotation gets the chat.</li>
          <li>Already-assigned chats are never re-routed — ownership is sticky.</li>
        </ol>
      </div>
    </div>
  );
}
