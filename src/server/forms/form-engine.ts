import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { sendPlainText } from "@/server/whatsapp/client";
import { sendInteractive, buttonsPayload, listPayload, MAX_BUTTONS } from "@/server/whatsapp/send";
import { getForm, type Form, type FormField } from "@/server/forms/forms";

// ---------------------------------------------------------------------------
// The form runner: one question at a time, answers validated, state kept per
// contact in `wa_form_sessions` (at most one live session per phone).
//
// Choice questions are sent as real WhatsApp UI — reply buttons for ≤3 options,
// a list message for more — so the customer taps instead of typing, and the
// answer arrives as a structured id we can trust.
// ---------------------------------------------------------------------------

export type FormSession = {
  phone: string;
  formId: string;
  step: number;
  answers: Record<string, string>;
  startedAt: string;
  updatedAt: string;
};

/** Words that let a customer escape a form at any point. */
const CANCEL_WORDS = ["cancel", "stop", "quit", "exit", "back"];
/** Abandoned sessions stop capturing messages after this long. */
const SESSION_TTL_MIN = 60;

export const isCancelWord = (text: string) => CANCEL_WORDS.includes(text.trim().toLowerCase());

/** Answer-id prefix so the webhook can route taps: "fa:<fieldId>:<optionIndex>". */
export const FORM_ANSWER_PREFIX = "fa:";

export async function getSession(phone: string): Promise<FormSession | null> {
  const db = await getDb();
  const d = await db.collection("wa_form_sessions").findOne({ phone });
  if (!d) return null;
  // Expire silently rather than trapping someone in a form they abandoned.
  const age = Date.now() - new Date((d.updatedAt as string) || 0).getTime();
  if (age > SESSION_TTL_MIN * 60_000) {
    await db.collection("wa_form_sessions").deleteOne({ phone });
    return null;
  }
  return {
    phone,
    formId: (d.formId as string) || "",
    step: typeof d.step === "number" ? d.step : 0,
    answers: (d.answers as Record<string, string>) || {},
    startedAt: (d.startedAt as string) || "",
    updatedAt: (d.updatedAt as string) || "",
  };
}

export async function clearSession(phone: string): Promise<void> {
  const db = await getDb();
  await db.collection("wa_form_sessions").deleteOne({ phone });
}

/** Ask field #step of the form. */
async function askField(phone: string, form: Form, step: number): Promise<void> {
  const field = form.fields[step];
  if (!field) return;
  const counter = form.fields.length > 1 ? `(${step + 1}/${form.fields.length}) ` : "";
  const body = `${counter}${field.prompt}`;

  if (field.type === "choice" && field.options.length > 0) {
    const choices = field.options.map((o, i) => ({
      id: `${FORM_ANSWER_PREFIX}${field.id}:${i}`,
      title: o,
    }));
    const payload =
      field.options.length <= MAX_BUTTONS
        ? buttonsPayload(phone, body, choices)
        : listPayload(phone, body, choices, { button: "Choose", sectionTitle: form.name });
    await sendInteractive(phone, payload, body, {
      author: "Form",
      ...(field.options.length <= MAX_BUTTONS
        ? { buttons: field.options.slice(0, MAX_BUTTONS) }
        : {}),
    });
    return;
  }
  await sendPlainText(phone, body).catch(() => {});
  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone,
    name: "",
    direction: "out",
    by: "bot",
    author: "Form",
    type: "text",
    mediaId: "",
    text: body,
    wamid: "",
    status: "sent",
    statusRank: 1,
    createdAt: new Date().toISOString(),
  });
}

/** Begin a form for a contact (replaces any half-finished session). */
export async function startForm(phone: string, form: Form): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db
    .collection("wa_form_sessions")
    .updateOne(
      { phone },
      { $set: { phone, formId: form.id, step: 0, answers: {}, startedAt: now, updatedAt: now } },
      { upsert: true },
    );
  if (form.intro) {
    await sendPlainText(phone, form.intro).catch(() => {});
    await db.collection("wachats").insertOne({
      phone,
      name: "",
      direction: "out",
      by: "bot",
      author: "Form",
      type: "text",
      mediaId: "",
      text: form.intro,
      wamid: "",
      status: "sent",
      statusRank: 1,
      createdAt: now,
    });
  }
  await askField(phone, form, 0);
}

/** Validate a raw answer against the field. Returns the clean value or an error. */
export function validateAnswer(
  field: FormField,
  raw: string,
): { value: string } | { error: string } {
  const v = raw.trim();
  if (!v) {
    return field.required ? { error: "Please type an answer." } : { value: "" };
  }
  switch (field.type) {
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)
        ? { value: v }
        : { error: "That doesn't look like an email address. Try again, e.g. name@example.com" };
    case "phone": {
      const digits = v.replace(/[^\d]/g, "");
      return digits.length >= 7 && digits.length <= 15
        ? { value: v }
        : { error: "That doesn't look like a phone number. Please include the full number." };
    }
    case "number":
      return Number.isFinite(Number(v.replace(/,/g, "")))
        ? { value: String(Number(v.replace(/,/g, ""))) }
        : { error: "Please reply with a number." };
    case "choice": {
      // Typed answers are accepted too — match an option case-insensitively.
      const hit = field.options.find((o) => o.toLowerCase() === v.toLowerCase());
      return hit ? { value: hit } : { error: `Please pick one of: ${field.options.join(", ")}` };
    }
    default:
      return { value: v.slice(0, 500) };
  }
}

/**
 * Feed an inbound message into the active session.
 * Returns true when the message was consumed by the form.
 */
export async function handleFormMessage(
  phone: string,
  text: string,
  tappedId: string,
): Promise<boolean> {
  const session = await getSession(phone);
  if (!session) return false;

  const form = await getForm(session.formId);
  if (!form || form.fields.length === 0) {
    await clearSession(phone);
    return false;
  }

  if (isCancelWord(text) && !tappedId) {
    await clearSession(phone);
    await sendPlainText(phone, "No problem — I've cancelled that. Message us any time. 👋").catch(
      () => {},
    );
    await logNote(phone, `📝 ${form.name}: cancelled by the customer`);
    return true;
  }

  const step = Math.min(session.step, form.fields.length - 1);
  const field = form.fields[step];

  // A tapped choice carries "fa:<fieldId>:<index>" — trust it over typed text,
  // but ignore taps meant for an older question.
  let raw = text;
  if (tappedId.startsWith(FORM_ANSWER_PREFIX)) {
    const [, fieldId, idxRaw] = tappedId.split(":");
    if (fieldId !== field.id) return true; // stale tap: swallow, don't advance
    const idx = parseInt(idxRaw, 10);
    raw = field.options[idx] ?? text;
  }

  const result = validateAnswer(field, raw);
  if ("error" in result) {
    await sendPlainText(phone, result.error).catch(() => {});
    return true; // stay on this question
  }

  const answers = { ...session.answers, [field.id]: result.value };
  const nextStep = step + 1;
  const db = await getDb();

  if (nextStep < form.fields.length) {
    await db
      .collection("wa_form_sessions")
      .updateOne(
        { phone },
        { $set: { step: nextStep, answers, updatedAt: new Date().toISOString() } },
      );
    await askField(phone, form, nextStep);
    return true;
  }

  await finishForm(phone, form, answers);
  return true;
}

/** Last answer received: persist, tag the contact, thank the customer. */
async function finishForm(
  phone: string,
  form: Form,
  answers: Record<string, string>,
): Promise<void> {
  const db = await getDb();
  await clearSession(phone);

  const rows = form.fields
    .filter((f) => answers[f.id] !== undefined && answers[f.id] !== "")
    .map((f) => ({ fieldId: f.id, prompt: f.prompt, value: answers[f.id] }));

  await db.collection("wa_form_submissions").insertOne({
    formId: form.id,
    formName: form.name,
    phone,
    answers: rows,
    createdAt: new Date().toISOString(),
  });
  if (ObjectId.isValid(form.id)) {
    await db
      .collection("wa_forms")
      .updateOne({ _id: new ObjectId(form.id) }, { $inc: { submissions: 1 } })
      .catch(() => {});
  }

  // Answers become CRM attributes (#29 → #10) so the contact record fills itself in.
  const attrSet: Record<string, string> = {};
  for (const f of form.fields) {
    const key = f.saveAs?.trim();
    if (key && answers[f.id]) attrSet[`attributes.${key}`] = answers[f.id];
  }
  if (Object.keys(attrSet).length > 0) {
    await db
      .collection("wa_settings")
      .updateOne({ phone }, { $set: { phone, ...attrSet } }, { upsert: true });
  }

  if (form.completion) {
    await sendPlainText(phone, form.completion).catch(() => {});
    await db.collection("wachats").insertOne({
      phone,
      name: "",
      direction: "out",
      by: "bot",
      author: "Form",
      type: "text",
      mediaId: "",
      text: form.completion,
      wamid: "",
      status: "sent",
      statusRank: 1,
      createdAt: new Date().toISOString(),
    });
  }

  const summary = rows.map((r) => `• ${r.prompt}: ${r.value}`).join("\n");
  await logNote(phone, `📝 ${form.name} completed\n${summary}`);

  // Put it back in the team's queue so a human sees the answers.
  if (form.notifyTeam) {
    await db
      .collection("wa_settings")
      .updateOne({ phone }, { $set: { phone, status: "open" } }, { upsert: true });
    await db
      .collection("wa_reads")
      .updateOne({ phone }, { $set: { phone, readAt: "" } }, { upsert: true });
  }
}

/** Internal note in the conversation — visible to agents, never sent out. */
async function logNote(phone: string, text: string): Promise<void> {
  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone,
    name: "",
    direction: "out",
    by: "bot",
    type: "note",
    author: "Forms",
    mediaId: "",
    text,
    wamid: "",
    createdAt: new Date().toISOString(),
  });
}
