import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";

// ---------------------------------------------------------------------------
// Chat forms (#49, delivering #29's data collection).
//
// A form is a list of questions the bot asks ONE AT A TIME in the chat. The
// customer answers in normal WhatsApp messages (or taps a choice), and the
// answers land on the contact as CRM attributes plus a stored submission.
//
// Deliberately NOT Meta's native Flows (#48): Flows need a Flow JSON build, an
// RSA keypair, and a public encrypted endpoint that Meta health-checks. This
// runs on the webhook we already have, works on every WhatsApp client, and
// needs zero extra Meta setup.
// ---------------------------------------------------------------------------

export type FieldType = "text" | "email" | "phone" | "number" | "choice";

export type FormField = {
  id: string; // stable key within the form
  prompt: string; // the question the customer sees
  type: FieldType;
  options: string[]; // choice only
  required: boolean;
  saveAs: string; // contact attribute key ("" = keep in the submission only)
};

export type Form = {
  id: string;
  name: string;
  trigger: string; // keyword that starts it
  matchMode: "contains" | "exact" | "starts";
  intro: string; // sent before the first question ("" = skip)
  completion: string; // sent after the last answer
  fields: FormField[];
  active: boolean;
  notifyTeam: boolean; // mark the chat unread + note when a submission lands
  submissions: number;
  createdAt: string;
  updatedAt: string;
};

export const MAX_FORMS = 30;
export const MAX_FIELDS = 15;
export const MAX_OPTIONS = 10;

function docToForm(d: Record<string, unknown>): Form {
  return {
    id: String(d._id),
    name: (d.name as string) || "",
    trigger: (d.trigger as string) || "",
    matchMode: (["contains", "exact", "starts"] as const).includes(d.matchMode as never)
      ? (d.matchMode as Form["matchMode"])
      : "contains",
    intro: (d.intro as string) || "",
    completion: (d.completion as string) || "",
    fields: Array.isArray(d.fields) ? (d.fields as FormField[]) : [],
    active: d.active !== false,
    notifyTeam: d.notifyTeam !== false,
    submissions: typeof d.submissions === "number" ? d.submissions : 0,
    createdAt: (d.createdAt as string) || "",
    updatedAt: (d.updatedAt as string) || "",
  };
}

const FIELD_TYPES: FieldType[] = ["text", "email", "phone", "number", "choice"];

/** Normalize a client-supplied field list — ids are regenerated, never trusted. */
function normalizeFields(raw: unknown): FormField[] {
  if (!Array.isArray(raw)) return [];
  const out: FormField[] = [];
  const used = new Set<string>();
  for (const f of raw.slice(0, MAX_FIELDS)) {
    const rec = (f || {}) as Partial<FormField>;
    const prompt = String(rec.prompt ?? "")
      .trim()
      .slice(0, 300);
    if (!prompt) continue;
    const type = FIELD_TYPES.includes(rec.type as FieldType) ? (rec.type as FieldType) : "text";

    const options =
      type === "choice"
        ? [
            ...new Set(
              (Array.isArray(rec.options) ? rec.options : [])
                .map((o) =>
                  String(o ?? "")
                    .trim()
                    .slice(0, 24),
                )
                .filter(Boolean),
            ),
          ].slice(0, MAX_OPTIONS)
        : [];
    if (type === "choice" && options.length === 0) continue; // a choice with no choices is broken

    // Keep the caller's id when it's sane, else derive one — ids must be stable
    // because in-flight sessions reference them.
    let id = String(rec.id ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 30);
    if (!id) id = `q${out.length + 1}`;
    while (used.has(id)) id = `${id}_${out.length + 1}`;
    used.add(id);

    out.push({
      id,
      prompt,
      type,
      options,
      required: rec.required !== false,
      saveAs: String(rec.saveAs ?? "")
        .trim()
        .slice(0, 30)
        .replace(/[.$]/g, ""), // no Mongo path chars
    });
  }
  return out;
}

export type FormInput = {
  name?: unknown;
  trigger?: unknown;
  matchMode?: unknown;
  intro?: unknown;
  completion?: unknown;
  fields?: unknown;
  active?: unknown;
  notifyTeam?: unknown;
};

function normalizeInput(input: FormInput, partial: boolean): string | Record<string, unknown> {
  const set: Record<string, unknown> = {};
  if (input.name !== undefined || !partial) {
    const name = String(input.name || "")
      .trim()
      .slice(0, 60);
    if (!name) return "Give the form a name";
    set.name = name;
  }
  if (input.trigger !== undefined || !partial) {
    const trigger = String(input.trigger || "")
      .trim()
      .toLowerCase()
      .slice(0, 40);
    if (!trigger) return "Add a trigger keyword so customers can start it";
    set.trigger = trigger;
  }
  if (input.matchMode !== undefined) {
    set.matchMode = (["contains", "exact", "starts"] as const).includes(input.matchMode as never)
      ? input.matchMode
      : "contains";
  }
  if (input.intro !== undefined)
    set.intro = String(input.intro || "")
      .trim()
      .slice(0, 600);
  if (input.completion !== undefined)
    set.completion = String(input.completion || "")
      .trim()
      .slice(0, 600);
  if (input.active !== undefined) set.active = input.active !== false;
  if (input.notifyTeam !== undefined) set.notifyTeam = input.notifyTeam !== false;
  if (input.fields !== undefined) {
    const fields = normalizeFields(input.fields);
    if (fields.length === 0) return "A form needs at least one question";
    set.fields = fields;
  } else if (!partial) {
    return "A form needs at least one question";
  }
  return set;
}

// ---- queries --------------------------------------------------------------

export async function listForms(activeOnly = false): Promise<Form[]> {
  const db = await getDb();
  const rows = await db
    .collection("wa_forms")
    .find(activeOnly ? { active: { $ne: false } } : {})
    .sort({ createdAt: -1 })
    .limit(MAX_FORMS)
    .toArray();
  return rows.map(docToForm);
}

export async function getForm(id: string): Promise<Form | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  const d = await db.collection("wa_forms").findOne({ _id: new ObjectId(id) });
  return d ? docToForm(d) : null;
}

// ---- writes ---------------------------------------------------------------

export async function createForm(input: FormInput): Promise<string | Form> {
  const set = normalizeInput(input, false);
  if (typeof set === "string") return set;
  const db = await getDb();
  if ((await db.collection("wa_forms").countDocuments({})) >= MAX_FORMS) {
    return `You can keep at most ${MAX_FORMS} forms`;
  }
  const now = new Date().toISOString();
  const doc = {
    matchMode: "contains",
    intro: "",
    completion: "",
    active: true,
    notifyTeam: true,
    submissions: 0,
    ...set,
    createdAt: now,
    updatedAt: now,
  };
  const r = await db.collection("wa_forms").insertOne(doc);
  return docToForm({ _id: r.insertedId, ...doc });
}

export async function updateForm(id: string, input: FormInput): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid form";
  const set = normalizeInput(input, true);
  if (typeof set === "string") return set;
  if (Object.keys(set).length === 0) return "Nothing to update";
  const db = await getDb();
  const r = await db
    .collection("wa_forms")
    .updateOne(
      { _id: new ObjectId(id) },
      { $set: { ...set, updatedAt: new Date().toISOString() } },
    );
  return r.matchedCount === 0 ? "Form not found" : null;
}

export async function deleteForm(id: string): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid form";
  const db = await getDb();
  const r = await db.collection("wa_forms").deleteOne({ _id: new ObjectId(id) });
  if (r.deletedCount === 0) return "Form not found";
  // Abandon any session that was mid-way through the deleted form.
  await db.collection("wa_form_sessions").deleteMany({ formId: id });
  return null;
}

/** First active form whose trigger matches the message. */
export function matchFormTrigger(text: string, forms: Form[]): Form | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  for (const f of forms) {
    if (!f.active || !f.trigger || f.fields.length === 0) continue;
    const k = f.trigger;
    const hit =
      f.matchMode === "exact"
        ? t === k
        : f.matchMode === "starts"
          ? t.startsWith(k)
          : t.includes(k);
    if (hit) return f;
  }
  return null;
}

// ---- submissions ----------------------------------------------------------

export type Submission = {
  id: string;
  formId: string;
  formName: string;
  phone: string;
  answers: { fieldId: string; prompt: string; value: string }[];
  createdAt: string;
};

export async function listSubmissions(formId = "", limit = 100): Promise<Submission[]> {
  const db = await getDb();
  const rows = await db
    .collection("wa_form_submissions")
    .find(formId ? { formId } : {})
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 500))
    .toArray();
  return rows.map((d) => ({
    id: String(d._id),
    formId: (d.formId as string) || "",
    formName: (d.formName as string) || "",
    phone: (d.phone as string) || "",
    answers: Array.isArray(d.answers) ? (d.answers as Submission["answers"]) : [],
    createdAt: (d.createdAt as string) || "",
  }));
}
