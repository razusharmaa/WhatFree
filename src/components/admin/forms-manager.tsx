"use client";

// Admin → Forms (#49): build the question sets the bot asks in chat, and read
// back what customers answered. Each form is a keyword trigger plus an ordered
// list of questions; answers can be written straight onto the contact as a CRM
// attribute, so the contact record fills itself in.
import * as React from "react";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  Loader2,
  ClipboardList,
  ChevronDown,
  ChevronUp,
  Inbox,
  X,
  MessageSquareText,
} from "lucide-react";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { CARD, FIELD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";

type FieldType = "text" | "email" | "phone" | "number" | "choice";
const TYPE_LABEL: Record<FieldType, string> = {
  text: "Text",
  email: "Email",
  phone: "Phone",
  number: "Number",
  choice: "Choice",
};
const MATCH_LABEL = { contains: "contains", exact: "is exactly", starts: "starts with" } as const;

type FormField = {
  id: string;
  prompt: string;
  type: FieldType;
  options: string[];
  required: boolean;
  saveAs: string;
};
type FormRow = {
  id: string;
  name: string;
  trigger: string;
  matchMode: keyof typeof MATCH_LABEL;
  intro: string;
  completion: string;
  fields: FormField[];
  active: boolean;
  notifyTeam: boolean;
  submissions: number;
};
type Submission = {
  id: string;
  formId: string;
  formName: string;
  phone: string;
  answers: { fieldId: string; prompt: string; value: string }[];
  createdAt: string;
};

const blankField = (): FormField => ({
  id: "",
  prompt: "",
  type: "text",
  options: [],
  required: true,
  saveAs: "",
});

export function FormsManager() {
  const [forms, setForms] = React.useState<FormRow[] | null>(null);
  const [subs, setSubs] = React.useState<Submission[]>([]);
  const [tab, setTab] = React.useState<"forms" | "answers">("forms");
  const [editing, setEditing] = React.useState<FormRow | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<FormRow | null>(null);

  const load = React.useCallback(async () => {
    const [f, s] = await Promise.all([
      fetch("/api/forms")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch("/api/forms/submissions")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);
    setForms(f?.forms || []);
    setSubs(s?.submissions || []);
  }, []);
  React.useEffect(() => {
    load();
  }, [load]);

  const doDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/forms/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Form deleted");
      load();
    } else toast.error("Could not delete");
  };

  return (
    <div className="space-y-4">
      <section className={cn(CARD, "p-5 sm:p-6")}>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h2 className="flex-1 text-base font-semibold tracking-tight">Chat forms</h2>
          <Button
            onClick={() => setEditing({ ...emptyForm })}
            size="sm"
            className={cn(PRIMARY_BTN, "h-9 gap-1.5 px-3.5 text-[13px]")}
          >
            <Plus className="h-4 w-4" /> New form
          </Button>
        </div>
        <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
          The bot asks these questions one at a time right in the chat — no app, no link. Answers
          are saved as contact attributes, so your CRM fills itself in.
        </p>

        <div className="mb-4 flex gap-1.5">
          <TabBtn active={tab === "forms"} onClick={() => setTab("forms")}>
            Forms {forms ? `(${forms.length})` : ""}
          </TabBtn>
          <TabBtn active={tab === "answers"} onClick={() => setTab("answers")}>
            Answers {subs.length ? `(${subs.length})` : ""}
          </TabBtn>
        </div>

        {tab === "forms" ? (
          forms === null ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
          ) : forms.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground dark:border-white/15">
              <ClipboardList className="h-9 w-9 opacity-50" />
              <p>No forms yet. A lead-capture form takes about a minute.</p>
              <Button
                variant="outline"
                onClick={() => setEditing({ ...emptyForm })}
                className="mt-1 gap-1.5"
              >
                <Plus className="h-4 w-4" /> Create one
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {forms.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl border p-3 dark:border-[#222d34]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
                      {f.name}
                      {!f.active && (
                        <span className="rounded-full bg-black/6 px-2 py-0.5 text-[10px] text-muted-foreground dark:bg-white/10">
                          Off
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[12px] text-muted-foreground">
                      Starts when a message {MATCH_LABEL[f.matchMode]} <b>“{f.trigger}”</b> ·{" "}
                      {f.fields.length} question{f.fields.length === 1 ? "" : "s"} · {f.submissions}{" "}
                      submission{f.submissions === 1 ? "" : "s"}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setEditing(f)} className="h-8">
                    Edit
                  </Button>
                  <button
                    onClick={() => setDeleteTarget(f)}
                    aria-label="Delete form"
                    className="rounded-full p-2 text-red-500 transition hover:bg-red-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )
        ) : (
          <SubmissionsList subs={subs} />
        )}
      </section>

      {editing && (
        <FormEditorDialog
          form={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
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
              Answers already collected are kept. Anyone mid-way through this form is released.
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

const emptyForm: FormRow = {
  id: "",
  name: "",
  trigger: "",
  matchMode: "contains",
  intro: "",
  completion: "",
  fields: [blankField()],
  active: true,
  notifyTeam: true,
  submissions: 0,
};

function TabBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition ${
        active
          ? "bg-[#00a884] text-white"
          : "bg-black/5 text-muted-foreground hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15"
      }`}
    >
      {children}
    </button>
  );
}

function SubmissionsList({ subs }: { subs: Submission[] }) {
  if (subs.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground dark:border-white/15">
        <Inbox className="h-9 w-9 opacity-50" />
        <p>No answers collected yet.</p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {subs.map((s) => (
        <div key={s.id} className="rounded-xl border p-3 dark:border-[#222d34]">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium">{s.formName}</span>
            <a
              href={`/?chat=${s.phone}`}
              className="inline-flex items-center gap-1 text-[12px] text-[#008069] hover:underline dark:text-[#25d366]"
            >
              <MessageSquareText className="h-3 w-3" /> +{s.phone}
            </a>
            <span className="ml-auto text-[11px] text-muted-foreground">
              {s.createdAt ? new Date(s.createdAt).toLocaleString() : ""}
            </span>
          </div>
          <dl className="space-y-0.5">
            {s.answers.map((a, i) => (
              <div key={i} className="flex flex-wrap gap-x-2 text-[12.5px]">
                <dt className="text-muted-foreground">{a.prompt}</dt>
                <dd className="font-medium">{a.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function FormEditorDialog({
  form,
  onClose,
  onSaved,
}: {
  form: FormRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = React.useState<FormRow>({
    ...form,
    fields: form.fields.map((f) => ({ ...f, options: [...f.options] })),
  });
  const [saving, setSaving] = React.useState(false);
  const isNew = !form.id;

  const set = <K extends keyof FormRow>(k: K, v: FormRow[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const setField = (i: number, patch: Partial<FormField>) =>
    setDraft((d) => ({ ...d, fields: d.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));
  const moveField = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.fields.length) return;
    const next = [...draft.fields];
    [next[i], next[j]] = [next[j], next[i]];
    set("fields", next);
  };

  const save = async () => {
    setSaving(true);
    const body = {
      name: draft.name,
      trigger: draft.trigger,
      matchMode: draft.matchMode,
      intro: draft.intro,
      completion: draft.completion,
      active: draft.active,
      notifyTeam: draft.notifyTeam,
      fields: draft.fields
        .filter((f) => f.prompt.trim())
        .map((f) => ({ ...f, options: f.type === "choice" ? f.options.filter(Boolean) : [] })),
    };
    const res = isNew
      ? await fetch("/api/forms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      : await fetch(`/api/forms/${draft.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.ok) {
      toast.success(isNew ? "Form created" : "Form saved");
      onSaved();
    } else toast.error(data.error || "Could not save");
  };

  const valid =
    draft.name.trim() && draft.trigger.trim() && draft.fields.some((f) => f.prompt.trim());

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-h-[88vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? "New form" : "Edit form"}</DialogTitle>
          <DialogDescription>
            Asked one question at a time, right inside the chat.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Form name
            </label>
            <Input
              value={draft.name}
              onChange={(e) => set("name", e.target.value)}
              maxLength={60}
              placeholder="Lead capture"
              className={cn(FIELD, "h-10")}
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Starts when a message…
              </label>
              <div className="flex gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger className="h-10 shrink-0 rounded-lg border px-3 text-[13px] transition hover:bg-muted dark:border-[#222d34] dark:bg-[#202c33]">
                    {MATCH_LABEL[draft.matchMode]}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuRadioGroup
                      value={draft.matchMode}
                      onValueChange={(v) =>
                        set("matchMode", (v as FormRow["matchMode"]) || "contains")
                      }
                    >
                      <DropdownMenuRadioItem value="contains">contains</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="exact">is exactly</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="starts">starts with</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Input
                  value={draft.trigger}
                  onChange={(e) => set("trigger", e.target.value)}
                  maxLength={40}
                  placeholder="quote"
                  className={cn(FIELD, "h-10 min-w-0 flex-1")}
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Intro message <span className="opacity-60">(optional)</span>
            </label>
            <Textarea
              value={draft.intro}
              onChange={(e) => set("intro", e.target.value)}
              rows={2}
              maxLength={600}
              placeholder="Happy to help! Just a couple of quick questions."
              className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
            />
          </div>

          {/* questions */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">
                Questions ({draft.fields.length})
              </p>
              <button
                onClick={() => set("fields", [...draft.fields, blankField()])}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-[#008069] transition hover:bg-[#00a884]/10 dark:text-[#25d366]"
              >
                <Plus className="h-3.5 w-3.5" /> Add question
              </button>
            </div>
            <div className="space-y-2">
              {draft.fields.map((f, i) => (
                <div key={i} className="rounded-xl border p-2.5 dark:border-[#222d34]">
                  {/* Reorder + delete live on their own line so the inputs below
                      keep full width on a phone. */}
                  <div className="mb-2 flex items-center gap-1.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-black/5 text-[11px] font-semibold text-muted-foreground dark:bg-white/10">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
                      {f.prompt.trim() || "New question"}
                    </span>
                    <button
                      onClick={() => moveField(i, -1)}
                      disabled={i === 0}
                      aria-label="Move up"
                      className="shrink-0 rounded p-1 text-muted-foreground transition hover:text-foreground disabled:opacity-30"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => moveField(i, 1)}
                      disabled={i === draft.fields.length - 1}
                      aria-label="Move down"
                      className="shrink-0 rounded p-1 text-muted-foreground transition hover:text-foreground disabled:opacity-30"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() =>
                        set(
                          "fields",
                          draft.fields.filter((_, j) => j !== i),
                        )
                      }
                      aria-label="Remove question"
                      className="shrink-0 rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-start gap-1.5">
                    <div className="min-w-0 flex-1 space-y-2">
                      <Input
                        value={f.prompt}
                        onChange={(e) => setField(i, { prompt: e.target.value })}
                        maxLength={300}
                        placeholder="What's your name?"
                        className="h-9 text-sm"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <DropdownMenu>
                          <DropdownMenuTrigger className="h-8 shrink-0 rounded-lg border px-2.5 text-[12px] transition hover:bg-muted dark:border-[#222d34] dark:bg-[#202c33]">
                            {TYPE_LABEL[f.type]}
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start">
                            <DropdownMenuRadioGroup
                              value={f.type}
                              onValueChange={(v) =>
                                setField(i, { type: (v as FieldType) || "text" })
                              }
                            >
                              {(Object.keys(TYPE_LABEL) as FieldType[]).map((t) => (
                                <DropdownMenuRadioItem key={t} value={t}>
                                  {TYPE_LABEL[t]}
                                </DropdownMenuRadioItem>
                              ))}
                            </DropdownMenuRadioGroup>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        <Input
                          value={f.saveAs}
                          onChange={(e) => setField(i, { saveAs: e.target.value })}
                          maxLength={30}
                          placeholder="save as (e.g. email)"
                          title="Contact attribute to store this answer in"
                          className="h-8 min-w-0 flex-1 text-xs"
                        />
                        <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                          <Switch
                            checked={f.required}
                            onCheckedChange={(v) => setField(i, { required: !!v })}
                            size="sm"
                            className="data-checked:bg-[#00a884]"
                          />
                          Required
                        </label>
                      </div>
                      {f.type === "choice" && (
                        <ChoiceOptions
                          values={f.options}
                          onChange={(options) => setField(i, { options })}
                        />
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Thank-you message
            </label>
            <Textarea
              value={draft.completion}
              onChange={(e) => set("completion", e.target.value)}
              rows={2}
              maxLength={600}
              placeholder="Thanks! Someone from our team will be in touch shortly."
              className="resize-none text-sm dark:border-[#222d34] dark:bg-[#202c33]"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 dark:border-[#222d34]">
            <span>
              <span className="block text-[13px] font-medium">Alert the team on completion</span>
              <span className="block text-[11.5px] text-muted-foreground">
                Reopens the chat and marks it unread so someone follows up.
              </span>
            </span>
            <Switch
              checked={draft.notifyTeam}
              onCheckedChange={(v) => set("notifyTeam", !!v)}
              className="shrink-0 data-checked:bg-[#00a884]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 dark:border-[#222d34]">
            <span className="text-[13px] font-medium">Form is active</span>
            <Switch
              checked={draft.active}
              onCheckedChange={(v) => set("active", !!v)}
              className="shrink-0 data-checked:bg-[#00a884]"
            />
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={saving || !valid}
            className={cn(PRIMARY_BTN, "h-10 gap-1.5")}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{" "}
            {isNew ? "Create form" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChoiceOptions({
  values,
  onChange,
}: {
  values: string[];
  onChange: (v: string[]) => void;
}) {
  const [draft, setDraft] = React.useState("");
  const commit = () => {
    const incoming = draft
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (!incoming.length) return;
    const merged = [...values];
    for (const v of incoming) {
      if (merged.length >= 10) break;
      if (!merged.some((x) => x.toLowerCase() === v.toLowerCase())) merged.push(v);
    }
    onChange(merged);
    setDraft("");
  };
  return (
    <div className="rounded-lg bg-black/2 p-2 dark:bg-white/3">
      {values.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1.5">
          {values.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1 rounded-full bg-[#00a884]/12 py-0.5 pl-2 pr-0.5 text-[11.5px] font-medium text-[#008069] dark:text-[#25d366]"
            >
              {v}
              <button
                onClick={() => onChange(values.filter((x) => x !== v))}
                aria-label={`Remove ${v}`}
                className="rounded-full p-0.5 transition hover:bg-black/10 dark:hover:bg-white/15"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-1.5">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
          onBlur={commit}
          placeholder="Yes, No, Maybe — up to 10"
          className="h-8 min-w-0 flex-1 text-xs"
        />
        <Button variant="outline" onClick={commit} className="h-8 shrink-0 px-2.5 text-xs">
          Add
        </Button>
      </div>
      <p className="mt-1 text-[10.5px] text-muted-foreground">
        3 or fewer become tappable buttons; more become a picker list.
      </p>
    </div>
  );
}
