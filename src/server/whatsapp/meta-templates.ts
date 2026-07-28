import { getAppConfig } from "@/server/config/app-config";
import { countTemplateVars } from "@/lib/template-preview";

// ---------------------------------------------------------------------------
// Meta template manager (#38) — create, submit, list (with real status), and
// delete official WhatsApp message templates via the Graph API, so day-to-day
// template work never needs Meta Business Manager.
//
// Scope note: only TEXT headers/footers/quick-reply buttons are supported for
// submission. An IMAGE header requires Meta's separate resumable media-upload
// flow (create an upload session, stream the bytes, get a handle, reference
// it in the template) — a meaningfully bigger, fragier integration on its own.
// Left out deliberately for now; the app's own quick-reply templates (send
// straight to a chat, no Meta review) already support images.
// ---------------------------------------------------------------------------

export type MetaTemplateStatus =
  "APPROVED" | "PENDING" | "REJECTED" | "IN_APPEAL" | "PAUSED" | "DISABLED" | string;

export type MetaTemplate = {
  name: string;
  language: string;
  category: string;
  status: MetaTemplateStatus;
  body: string;
  header: string;
  footer: string;
  buttons: string[];
  varCount: number;
  rejectedReason: string;
};

type MetaComponent = {
  type: string;
  format?: string;
  text?: string;
  buttons?: { type: string; text: string }[];
};
type MetaTemplateRaw = {
  name: string;
  language: string;
  category: string;
  status: string;
  rejected_reason?: string;
  components?: MetaComponent[];
};

function parseComponents(components: MetaComponent[] = []) {
  const body = components.find((c) => c.type === "BODY")?.text || "";
  const header = components.find((c) => c.type === "HEADER" && c.format === "TEXT")?.text || "";
  const footer = components.find((c) => c.type === "FOOTER")?.text || "";
  const buttons = (components.find((c) => c.type === "BUTTONS")?.buttons || []).map((b) => b.text);
  // Shared, Meta-correct counting (highest {{n}} index) — the same rule the
  // create form and submission validation use, so they can never disagree.
  const varCount = countTemplateVars(body);
  return { body, header, footer, buttons, varCount };
}

// Listing is cheap to re-poll (that IS the "status tracking" — Meta has no
// webhook for template approval on most setups) but still worth a short cache
// so switching tabs / refocusing the page doesn't hammer the Graph API.
let cache: { at: number; items: MetaTemplate[] } | null = null;
const CACHE_MS = 60_000;

/** All templates on this WABA, any status — the admin manager's full list. */
export async function listAllMetaTemplates(
  force = false,
): Promise<{ items: MetaTemplate[]; error?: string }> {
  const { wabaId, whatsappToken } = await getAppConfig();
  if (!wabaId) return { items: [], error: "missing_waba" };
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return { items: cache.items };

  const r = await fetch(
    `https://graph.facebook.com/v21.0/${wabaId}/message_templates?fields=name,status,language,category,components,rejected_reason&limit=200&access_token=${whatsappToken}`,
  );
  const d = await r.json().catch(() => ({}));
  if (!r.ok) return { items: [], error: d?.error?.message || "Could not load templates" };

  const items: MetaTemplate[] = ((d.data || []) as MetaTemplateRaw[]).map((t) => {
    const parsed = parseComponents(t.components);
    return {
      name: t.name,
      language: t.language,
      category: t.category,
      status: t.status,
      rejectedReason: t.rejected_reason || "",
      ...parsed,
    };
  });
  cache = { at: Date.now(), items };
  return { items };
}

/** Only APPROVED templates — the set broadcasts and campaigns are allowed to use. */
export async function listApprovedMetaTemplates(): Promise<{
  items: MetaTemplate[];
  error?: string;
}> {
  const { items, error } = await listAllMetaTemplates();
  return { items: items.filter((t) => t.status === "APPROVED"), error };
}

export function bustMetaTemplateCache() {
  cache = null;
}

export type NewMetaTemplate = {
  name: string;
  language: string;
  category: "MARKETING" | "UTILITY" | "AUTHENTICATION";
  header?: string;
  body: string;
  footer?: string;
  buttons?: string[]; // up to 3 quick-reply buttons
  bodyExamples?: string[]; // one example value per {{n}} in the body, in order
};

const NAME_RE = /^[a-z0-9_]{1,512}$/;

/** Create + submit a new template for Meta's review. Returns an error string or ok. */
export async function createMetaTemplate(
  input: NewMetaTemplate,
): Promise<{ ok: boolean; error?: string }> {
  const name = input.name.trim().toLowerCase();
  if (!NAME_RE.test(name))
    return { ok: false, error: "Name must be lowercase letters, numbers and underscores only" };
  const body = input.body.trim();
  if (!body) return { ok: false, error: "Body text is required" };
  if (body.length > 1024) return { ok: false, error: "Body must be 1024 characters or fewer" };

  const varCount = countTemplateVars(body); // same rule as the create form — they can never disagree
  // Positional, hole-intolerant: examples[i] belongs to {{i+1}}. (A filter()
  // here would silently shift a later value into an earlier variable's slot.)
  const examples = (input.bodyExamples || []).slice(0, varCount).map((e) => String(e || "").trim());
  if (varCount > 0 && (examples.length < varCount || examples.some((e) => !e))) {
    return {
      ok: false,
      error: `Provide an example value for each variable (${varCount} needed) — Meta requires this to review the template`,
    };
  }

  const components: Record<string, unknown>[] = [];
  if (input.header?.trim())
    components.push({ type: "HEADER", format: "TEXT", text: input.header.trim().slice(0, 60) });
  components.push({
    type: "BODY",
    text: body,
    ...(varCount > 0 ? { example: { body_text: [examples] } } : {}),
  });
  if (input.footer?.trim())
    components.push({ type: "FOOTER", text: input.footer.trim().slice(0, 60) });
  const buttons = (input.buttons || [])
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, 3);
  if (buttons.length > 0) {
    components.push({
      type: "BUTTONS",
      buttons: buttons.map((text) => ({ type: "QUICK_REPLY", text: text.slice(0, 25) })),
    });
  }

  const { wabaId, whatsappToken } = await getAppConfig();
  if (!wabaId)
    return {
      ok: false,
      error: "Add your WhatsApp Business Account ID first (Admin → WhatsApp / Meta → Broadcasts)",
    };

  const res = await fetch(`https://graph.facebook.com/v21.0/${wabaId}/message_templates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${whatsappToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name, language: input.language, category: input.category, components }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok)
    return {
      ok: false,
      error: d?.error?.error_user_msg || d?.error?.message || "Meta rejected the template",
    };

  bustMetaTemplateCache();
  return { ok: true };
}

/** Delete/withdraw a template by name. */
export async function deleteMetaTemplate(name: string): Promise<{ ok: boolean; error?: string }> {
  const { wabaId, whatsappToken } = await getAppConfig();
  if (!wabaId) return { ok: false, error: "missing_waba" };
  const res = await fetch(
    `https://graph.facebook.com/v21.0/${wabaId}/message_templates?name=${encodeURIComponent(name)}&access_token=${whatsappToken}`,
    { method: "DELETE" },
  );
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: d?.error?.message || "Could not delete the template" };
  bustMetaTemplateCache();
  return { ok: true };
}
