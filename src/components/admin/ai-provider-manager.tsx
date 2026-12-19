"use client";

// AI provider (Service E): ONE shared API key + provider powers every AI
// feature below — direct auto-reply's knowledge base, agent copilot, and the
// composer's rewrite/translate — so turning on any single feature never means
// "go set up another key." Each feature has its own switch because AI tokens
// cost money: leave everything off until you actually want that capability.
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
import {
  Loader2,
  Zap,
  Check,
  ChevronDown,
  BookOpen,
  Sparkles,
  Languages,
  Plus,
  Pencil,
  Trash2,
  ExternalLink,
  Info,
  Send,
  ScrollText,
  History,
} from "lucide-react";
import { CARD, FIELD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { useConfig } from "@/components/admin/config-provider";

// Mirrors server/config/ai-provider.ts's clamp range — kept as plain constants
// here (not imported) since that module pulls in server-only config code that
// must never end up in the client bundle.
const MEMORY_MIN = 2;
const MEMORY_MAX = 30;
const MEMORY_DEFAULT = 10;

// Same Number.isFinite reasoning as the server's clampMemoryTurns: a stored
// "0" is a valid (if extreme) value, not "unset" — `|| DEFAULT` would silently
// turn it into 10 instead of clamping it to 2.
function clampTurns(raw: string): number {
  const n = parseInt(raw, 10);
  return Math.min(MEMORY_MAX, Math.max(MEMORY_MIN, Number.isFinite(n) ? n : MEMORY_DEFAULT));
}

const PROVIDERS = [
  {
    v: "openai",
    label: "OpenAI",
    model: "gpt-4o-mini",
    url: "https://platform.openai.com/api-keys",
  },
  {
    v: "anthropic",
    label: "Anthropic (Claude)",
    model: "claude-3-5-haiku-20241022",
    url: "https://console.anthropic.com/settings/keys",
  },
  {
    v: "google",
    label: "Google (Gemini)",
    model: "gemini-1.5-flash",
    url: "https://aistudio.google.com/apikey",
  },
] as const;

type Entry = { id: string; title: string; content: string; createdAt: string };

/** One AI feature toggle row: switch + label + cost-awareness caption. */
function FeatureRow({
  label,
  caption,
  checked,
  disabled,
  onChange,
  icon,
}: {
  label: string;
  caption: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
  icon: React.ReactNode;
}) {
  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 dark:border-[#222d34] ${disabled ? "opacity-60" : ""}`}
    >
      <div className="flex gap-2.5">
        <span className="mt-0.5 text-[#00a884]">{icon}</span>
        <div>
          <p className="text-sm font-medium">{label}</p>
          <p className="text-[12px] leading-relaxed text-muted-foreground">{caption}</p>
        </div>
      </div>
      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        className="mt-0.5 shrink-0 data-checked:bg-[#00a884]"
      />
    </div>
  );
}

/** Same shape as FeatureRow, but with a paired "how many past messages" number field. */
function MemoryFeatureRow({
  checked,
  disabled,
  onChange,
  turns,
  onTurns,
  min,
  max,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
  turns: number;
  onTurns: (n: number) => void;
  min: number;
  max: number;
}) {
  return (
    <div
      className={`rounded-xl border p-3.5 dark:border-[#222d34] ${disabled ? "opacity-60" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-2.5">
          <span className="mt-0.5 text-[#00a884]">
            <History className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-medium">Remember conversation history</p>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              Off by default, Direct auto-reply only sees the customer&apos;s latest message. Turn
              this on so it also sees the last few messages of that chat — real memory, like a real
              conversation. Adds those messages to every AI call, so it costs a few more tokens per
              reply.
            </p>
          </div>
        </div>
        <Switch
          checked={checked}
          disabled={disabled}
          onCheckedChange={onChange}
          className="mt-0.5 shrink-0 data-checked:bg-[#00a884]"
        />
      </div>
      {checked && (
        <div className="mt-3 flex items-center gap-2 pl-6.5">
          <label className="text-xs text-muted-foreground">Remember the last</label>
          <Input
            type="number"
            min={min}
            max={max}
            value={turns}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              onTurns(Math.min(max, Math.max(min, Number.isFinite(n) ? n : min)));
            }}
            className="h-8 w-16 px-2 text-center text-sm"
          />
          <span className="text-xs text-muted-foreground">messages (max {max})</span>
        </div>
      )}
    </div>
  );
}

export function AiProviderManager() {
  const cfg = useConfig();
  const keys = [
    "aiProvider",
    "aiApiKey",
    "aiModel",
    "aiKnowledgeBaseOn",
    "aiCopilotOn",
    "aiTranslateOn",
    "aiTranslateLanguage",
    "aiTemplatesOn",
    "aiMemoryOn",
    "aiMemoryTurns",
  ];
  const dirty = cfg.hasEdits(keys);
  const saving = cfg.savingKey === keys[0];

  const provider = (cfg.displayVal("aiProvider") || "openai") as (typeof PROVIDERS)[number]["v"];
  const providerInfo = PROVIDERS.find((p) => p.v === provider) || PROVIDERS[0];
  const hasKey = cfg.isSet("aiApiKey");
  const [editingKey, setEditingKey] = React.useState(false);
  const [testing, setTesting] = React.useState(false);

  const setToggle = (key: string, v: boolean) => cfg.setEdit(key, v ? "true" : "");
  const isOn = (key: string) => cfg.displayVal(key) === "true";

  const testKey = async () => {
    setTesting(true);
    const res = await fetch("/api/admin-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "test-ai",
        aiProvider: provider,
        aiApiKey: cfg.displayVal("aiApiKey", true),
        aiModel: cfg.displayVal("aiModel"),
      }),
    });
    setTesting(false);
    const d = await res.json().catch(() => ({}));
    if (d.ok) toast.success(`✓ ${d.info || "Connected"}`);
    else toast.error(d.error || "Test failed");
  };

  const save = async () => {
    if (
      !cfg.hasEdits(["aiApiKey"]) &&
      !hasKey &&
      (isOn("aiKnowledgeBaseOn") || isOn("aiCopilotOn") || isOn("aiTranslateOn"))
    ) {
      toast.error("Add your AI API key first");
      return;
    }
    await cfg.saveKeys(keys);
    setEditingKey(false);
  };

  // ---- Knowledge base entries ----
  const [entries, setEntries] = React.useState<Entry[] | null>(null);
  const [kbBusy, setKbBusy] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState("");
  const [newContent, setNewContent] = React.useState("");
  const [editId, setEditId] = React.useState<string | null>(null);
  const [editTitle, setEditTitle] = React.useState("");
  const [editContent, setEditContent] = React.useState("");

  const loadEntries = React.useCallback(async () => {
    const res = await fetch("/api/knowledge");
    if (res.ok) setEntries((await res.json()).entries || []);
  }, []);
  React.useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const addEntry = async () => {
    if (!newTitle.trim() || !newContent.trim()) return;
    setKbBusy(true);
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle, content: newContent }),
    });
    setKbBusy(false);
    if (res.ok) {
      setNewTitle("");
      setNewContent("");
      toast.success("Added");
      loadEntries();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not add");
  };
  const saveEdit = async () => {
    if (!editId || !editTitle.trim() || !editContent.trim()) return;
    setKbBusy(true);
    const res = await fetch(`/api/knowledge/${editId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: editTitle, content: editContent }),
    });
    setKbBusy(false);
    if (res.ok) {
      setEditId(null);
      toast.success("Updated");
      loadEntries();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not update");
  };
  const removeEntry = async (id: string) => {
    setKbBusy(true);
    const res = await fetch(`/api/knowledge/${id}`, { method: "DELETE" });
    setKbBusy(false);
    if (res.ok) {
      toast.success("Deleted");
      loadEntries();
    } else toast.error((await res.json().catch(() => ({}))).error || "Could not delete");
  };

  if (!cfg.ready) {
    return (
      <div className="mx-auto flex max-w-3xl justify-center py-16 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  const aiGlobalOff = cfg.displayVal("aiAutoReplyOn") === "false";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {aiGlobalOff && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/50 bg-amber-50 p-4 dark:border-amber-500/35 dark:bg-amber-950/25">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              AI auto-reply is forced OFF globally
            </p>
            <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
              No automated AI replies will be sent to any customer until you re-enable it.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={cfg.savingKey === "aiAutoReplyOn"}
            onClick={async () => {
              if (await cfg.savePatch({ aiAutoReplyOn: "true" })) {
                toast.success("AI auto-reply re-enabled");
              }
            }}
          >
            Turn back ON
          </Button>
        </div>
      )}

      {/* shared key */}
      <div className={`${CARD} p-5 md:p-6`}>
        <div className="mb-1 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#00a884]" />
          <h2 className="text-lg font-semibold">AI provider</h2>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          One API key powers every AI feature on this page. This is separate from your n8n
          integration — the per-chat <b>AI integration</b> dialog lets you pick n8n, a custom
          webhook, or <b>Direct</b> (this key) for auto-replies; only one runs per message, so
          nothing here can conflict with n8n.
        </p>

        <div className="mb-4 flex items-center gap-2 rounded-lg border bg-black/2 p-2.5 text-xs text-muted-foreground dark:border-[#222d34] dark:bg-white/2">
          <Info className="h-3.5 w-3.5 shrink-0" />
          Every AI feature stays OFF until you switch it on below — enabling nothing costs nothing.
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="px-0.5 text-[13px] font-medium text-foreground/80">Provider</label>
            <DropdownMenu>
              <DropdownMenuTrigger
                className={`${FIELD} flex items-center justify-between gap-2 border`}
              >
                {providerInfo.label}
                <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-55">
                <DropdownMenuRadioGroup
                  value={provider}
                  onValueChange={(v) => v && cfg.setEdit("aiProvider", v)}
                >
                  {PROVIDERS.map((p) => (
                    <DropdownMenuRadioItem key={p.v} value={p.v}>
                      {p.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <a
              href={providerInfo.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 inline-flex w-fit items-center gap-1.5 text-[12px] font-medium text-[#008069] hover:underline dark:text-[#25d366]"
            >
              <ExternalLink className="h-3 w-3" /> Get your {providerInfo.label} API key
            </a>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="px-0.5 text-[13px] font-medium text-foreground/80">
              Model <span className="opacity-60">(optional override)</span>
            </label>
            <Input
              className={FIELD}
              placeholder={providerInfo.model}
              value={cfg.displayVal("aiModel")}
              onChange={(e) => cfg.setEdit("aiModel", e.target.value)}
            />
            <p className="px-0.5 text-[12px] text-muted-foreground">
              Default:{" "}
              <code className="rounded bg-black/5 px-1 dark:bg-white/10">{providerInfo.model}</code>{" "}
              — cheap and fast. Only change if you know you want a different one.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-1.5">
          <label className="px-0.5 text-[13px] font-medium text-foreground/80">API key</label>
          {hasKey && !editingKey ? (
            <div className="flex h-11 items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3.5">
              <span className="flex items-center gap-2 text-[14px]">
                <Check className="h-4 w-4 text-[#00a884]" />{" "}
                <span className="text-muted-foreground">Configured</span>
              </span>
              <button
                type="button"
                onClick={() => setEditingKey(true)}
                className="text-[13px] font-medium text-foreground/70 hover:text-foreground hover:underline"
              >
                Edit
              </button>
            </div>
          ) : (
            <>
              <Input
                type="password"
                className={FIELD}
                autoFocus={editingKey}
                placeholder={hasKey ? "Enter a new key" : "sk-…"}
                value={cfg.displayVal("aiApiKey", true)}
                onChange={(e) => cfg.setEdit("aiApiKey", e.target.value)}
              />
              {hasKey && (
                <button
                  type="button"
                  onClick={() => {
                    cfg.clearEdit("aiApiKey");
                    setEditingKey(false);
                  }}
                  className="self-start text-[12px] text-muted-foreground hover:text-foreground hover:underline"
                >
                  Cancel — keep the current key
                </button>
              )}
            </>
          )}
        </div>

        <div className="mt-4 flex gap-2">
          <Button
            variant="outline"
            onClick={testKey}
            disabled={testing || (!hasKey && !cfg.displayVal("aiApiKey", true))}
            className="h-9 gap-1.5 rounded-md px-4"
          >
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}{" "}
            Test key
          </Button>
        </div>

        {/* feature toggles */}
        <div className="mt-5 space-y-2.5 border-t pt-5 dark:border-[#222d34]">
          <FeatureRow
            icon={<BookOpen className="h-4 w-4" />}
            label="Knowledge base for Direct auto-reply"
            caption="When auto-reply mode is set to Direct, answers are grounded in the entries below. Costs a token call per customer message that reaches the AI."
            checked={isOn("aiKnowledgeBaseOn")}
            disabled={!hasKey && !cfg.displayVal("aiApiKey", true)}
            onChange={(v) => setToggle("aiKnowledgeBaseOn", v)}
          />
          <FeatureRow
            icon={<Sparkles className="h-4 w-4" />}
            label="Agent copilot — “✨ Suggest reply”"
            caption="Adds a button in the composer that drafts a reply for the agent to review — never sent automatically. Costs a token call each time an agent taps it."
            checked={isOn("aiCopilotOn")}
            disabled={!hasKey && !cfg.displayVal("aiApiKey", true)}
            onChange={(v) => setToggle("aiCopilotOn", v)}
          />
          <FeatureRow
            icon={<Languages className="h-4 w-4" />}
            label="Composer rewrite / translate"
            caption="Adds a “✨” menu to translate the draft or adjust its tone before sending. Costs a token call each time it's used."
            checked={isOn("aiTranslateOn")}
            disabled={!hasKey && !cfg.displayVal("aiApiKey", true)}
            onChange={(v) => setToggle("aiTranslateOn", v)}
          />
          {/* The composer always offers "Translate to English". This adds a
              second one-tap target — your own local language — instead of the
              app shipping with someone else's locale baked in. */}
          {isOn("aiTranslateOn") && (
            <div className="rounded-xl border p-3.5 pl-9 dark:border-[#222d34]">
              <label htmlFor="translate-lang" className="text-sm font-medium">
                Your local language{" "}
                <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                Adds a second one-tap option beside “Translate to English”. Leave blank for English
                only.
              </p>
              <Input
                id="translate-lang"
                value={cfg.displayVal("aiTranslateLanguage")}
                onChange={(e) => cfg.setEdit("aiTranslateLanguage", e.target.value)}
                maxLength={40}
                placeholder="e.g. Nepali, Spanish, Arabic, Portuguese"
                className={`${FIELD} mt-2.5 max-w-xs`}
              />
            </div>
          )}
          <FeatureRow
            icon={<Send className="h-4 w-4" />}
            label="Let AI send templates"
            caption="When Direct auto-reply is active, the AI may send one of your enabled Templates instead of writing free text, when it's a clean match for the request. Manage templates from the inbox's Templates menu."
            checked={isOn("aiTemplatesOn")}
            disabled={!hasKey && !cfg.displayVal("aiApiKey", true)}
            onChange={(v) => setToggle("aiTemplatesOn", v)}
          />
          <MemoryFeatureRow
            checked={isOn("aiMemoryOn")}
            disabled={!hasKey && !cfg.displayVal("aiApiKey", true)}
            onChange={(v) => setToggle("aiMemoryOn", v)}
            turns={clampTurns(cfg.displayVal("aiMemoryTurns"))}
            onTurns={(n) => cfg.setEdit("aiMemoryTurns", String(n))}
            min={MEMORY_MIN}
            max={MEMORY_MAX}
          />
        </div>

        <div className="mt-5 border-t pt-4 dark:border-[#222d34]">
          <Button
            onClick={save}
            disabled={saving || !dirty}
            className={`${PRIMARY_BTN} gap-1.5 disabled:opacity-50`}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{" "}
            {dirty ? "Save changes" : "Saved"}
          </Button>
        </div>
      </div>

      {/* agent rules — the AI's "brain": instructions it must always follow */}
      <div className={`${CARD} p-5 md:p-6`}>
        <div className="mb-1 flex items-center gap-2">
          <ScrollText className="h-5 w-5 text-[#00a884]" />
          <h2 className="text-lg font-semibold">Agent rules</h2>
        </div>
        <p className="mb-3 text-sm text-muted-foreground">
          Instructions the AI must always follow — its personality, tone, boundaries, and any
          business-specific rules. Applied to both <b>Direct auto-reply</b> and <b>Copilot</b>{" "}
          suggestions.
        </p>
        <div className="mb-3 flex items-start gap-2 rounded-lg border bg-black/2 p-2.5 text-xs text-muted-foreground dark:border-[#222d34] dark:bg-white/2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            These rules are re-sent to the AI on <b>every</b> reply — that&apos;s unavoidable, the
            model has no memory of them otherwise. With today&apos;s cheap models (the defaults
            here) a few hundred extra words typically costs a small fraction of a cent per reply —
            but shorter, tighter rules always cost less. Check your provider&apos;s pricing page for
            exact rates.
          </span>
        </div>
        <Textarea
          value={cfg.displayVal("aiAgentRules")}
          onChange={(e) => cfg.setEdit("aiAgentRules", e.target.value)}
          rows={6}
          maxLength={4000}
          placeholder={
            "Examples:\n" +
            "- Always reply in the customer's own language.\n" +
            "- Keep replies under 3 sentences.\n" +
            "- Never discuss pricing for enterprise plans — say a team member will follow up.\n" +
            "- Be warm, friendly, and use the customer's name when known."
          }
          className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground">
            {cfg.displayVal("aiAgentRules").length}/4000 chars · ~
            {Math.ceil(cfg.displayVal("aiAgentRules").length / 4)} tokens/reply
          </span>
          <Button
            onClick={() => cfg.saveKeys(["aiAgentRules"])}
            disabled={cfg.savingKey === "aiAgentRules" || !cfg.hasEdits(["aiAgentRules"])}
            className={`${PRIMARY_BTN} h-9 gap-1.5 px-4 disabled:opacity-50`}
          >
            {cfg.savingKey === "aiAgentRules" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {cfg.hasEdits(["aiAgentRules"]) ? "Save changes" : "Saved"}
          </Button>
        </div>
      </div>

      {/* knowledge base entries */}
      <div className={`${CARD} p-5 md:p-6`}>
        <div className="mb-1 flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[#00a884]" />
          <h2 className="text-lg font-semibold">Knowledge base</h2>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          Short FAQ-style entries the Direct auto-reply (and copilot) can answer from — e.g.
          &ldquo;Refund policy&rdquo;, &ldquo;Opening hours&rdquo;. Only used when the toggle above
          is on.
        </p>

        <div className="space-y-2.5 rounded-xl border bg-black/2 p-3.5 dark:border-[#222d34] dark:bg-white/2">
          <Input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Title, e.g. Refund policy"
            className="h-10"
          />
          <Textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="What should the AI know?"
            rows={3}
            className="resize-none dark:border-[#222d34] dark:bg-[#202c33]"
          />
          <Button
            onClick={addEntry}
            disabled={kbBusy || !newTitle.trim() || !newContent.trim()}
            className="h-9 gap-1.5 rounded-lg bg-[#00a884] px-4 hover:bg-[#008f72]"
          >
            {kbBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{" "}
            Add entry
          </Button>
        </div>

        <div className="mt-3 space-y-2">
          {entries === null ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Loading…</p>
          ) : entries.length === 0 ? (
            <p className="rounded-xl border border-dashed border-black/15 px-4 py-6 text-center text-sm text-muted-foreground dark:border-white/15">
              No entries yet. Add your first FAQ above.
            </p>
          ) : (
            entries.map((e) =>
              editId === e.id ? (
                <div key={e.id} className="space-y-2 rounded-xl border p-3 dark:border-[#222d34]">
                  <Input
                    value={editTitle}
                    onChange={(ev) => setEditTitle(ev.target.value)}
                    className="h-9"
                  />
                  <Textarea
                    value={editContent}
                    onChange={(ev) => setEditContent(ev.target.value)}
                    rows={3}
                    className="resize-none dark:border-[#222d34] dark:bg-[#202c33]"
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setEditId(null)}>
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={saveEdit}
                      disabled={kbBusy}
                      className="bg-[#00a884] hover:bg-[#008f72]"
                    >
                      {kbBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  key={e.id}
                  className="flex items-start justify-between gap-3 rounded-xl border p-3 dark:border-[#222d34]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{e.title}</p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{e.content}</p>
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <button
                      onClick={() => {
                        setEditId(e.id);
                        setEditTitle(e.title);
                        setEditContent(e.content);
                      }}
                      className="rounded-full p-1.5 text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                      aria-label="Edit"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => removeEntry(e.id)}
                      className="rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10"
                      aria-label="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ),
            )
          )}
        </div>
      </div>
    </div>
  );
}
