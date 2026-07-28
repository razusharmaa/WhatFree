import type { Db } from "mongodb";
import { getDb } from "@/server/db/mongo";

// ---------------------------------------------------------------------------
// No-code automation (Service D): keyword auto-replies (#25) + human handoff
// (#30). One `wa_automation` config doc holds everything, saved atomically
// from the admin page. The webhook consults it on every inbound text (and on
// tapped quick-reply buttons, which arrive as text).
//
//   rule = { keyword, match, replyText, imageUrl?, buttons[≤3], enabled, hits }
//   handoff = { enabled, keywords[], reply }
// ---------------------------------------------------------------------------

export type KeywordRule = {
  keyword: string;
  match: "contains" | "exact" | "starts";
  replyText: string;
  imageUrl: string; // optional image (sent with replyText as the caption)
  buttons: string[]; // up to 3 quick-reply buttons attached to the reply
  enabled: boolean;
  hits: number;
};

export type HandoffConfig = {
  enabled: boolean;
  keywords: string[]; // e.g. ["agent", "human"]
  reply: string; // confirmation sent to the customer
};

export type AutomationConfig = { rules: KeywordRule[]; handoff: HandoffConfig };

const DEFAULT_HANDOFF: HandoffConfig = {
  enabled: false,
  keywords: ["agent", "human"],
  reply: "🙋 You're connected to our team — a real person will reply shortly.",
};

const normButtons = (b: unknown): string[] =>
  (Array.isArray(b) ? b : [])
    .map((x) =>
      String(x || "")
        .trim()
        .slice(0, 20),
    ) // WhatsApp cap: 20 chars/button
    .filter(Boolean)
    .slice(0, 3); // WhatsApp cap: 3 buttons

export async function getAutomation(): Promise<AutomationConfig> {
  const db = await getDb();
  const doc = await db.collection("wa_automation").findOne({ _id: "automation" } as never);
  const rules: KeywordRule[] = (Array.isArray(doc?.rules) ? doc!.rules : [])
    .map((r: Record<string, unknown>): KeywordRule => ({
      keyword: String(r.keyword || "")
        .trim()
        .toLowerCase()
        .slice(0, 60),
      match: (r.match === "exact" || r.match === "starts"
        ? r.match
        : "contains") as KeywordRule["match"],
      replyText: String(r.replyText || "").slice(0, 2000),
      imageUrl: String(r.imageUrl || "").slice(0, 500),
      buttons: normButtons(r.buttons),
      enabled: r.enabled !== false,
      hits: typeof r.hits === "number" ? r.hits : 0,
    }))
    .filter((r: KeywordRule) => r.keyword);
  const h = (doc?.handoff || {}) as Partial<HandoffConfig>;
  return {
    rules,
    handoff: {
      enabled: !!h.enabled,
      keywords: (Array.isArray(h.keywords) ? h.keywords : DEFAULT_HANDOFF.keywords)
        .map((k) => String(k).trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 10),
      reply: String(h.reply || DEFAULT_HANDOFF.reply).slice(0, 500),
    },
  };
}

/** Save the whole automation config (validated/normalized). Editor+ callers only. */
export async function saveAutomation(input: {
  rules?: unknown;
  handoff?: unknown;
}): Promise<AutomationConfig> {
  const db = await getDb();
  const rules = (Array.isArray(input.rules) ? input.rules : [])
    .slice(0, 50)
    .map((r: Record<string, unknown>): KeywordRule => ({
      keyword: String(r.keyword || "")
        .trim()
        .toLowerCase()
        .slice(0, 60),
      match: (r.match === "exact" || r.match === "starts"
        ? r.match
        : "contains") as KeywordRule["match"],
      replyText: String(r.replyText || "")
        .trim()
        .slice(0, 2000),
      imageUrl: String(r.imageUrl || "")
        .trim()
        .slice(0, 500),
      buttons: normButtons(r.buttons),
      enabled: r.enabled !== false,
      hits: typeof r.hits === "number" ? r.hits : 0,
    }))
    .filter((r) => r.keyword && (r.replyText || r.imageUrl));
  const h = (input.handoff || {}) as Partial<HandoffConfig>;
  const handoff: HandoffConfig = {
    enabled: !!h.enabled,
    keywords: (Array.isArray(h.keywords) ? h.keywords : [])
      .map((k) => String(k).trim().toLowerCase().slice(0, 30))
      .filter(Boolean)
      .slice(0, 10),
    reply:
      String(h.reply || DEFAULT_HANDOFF.reply)
        .trim()
        .slice(0, 500) || DEFAULT_HANDOFF.reply,
  };
  if (handoff.enabled && handoff.keywords.length === 0) handoff.keywords = DEFAULT_HANDOFF.keywords;

  await db
    .collection("wa_automation")
    .updateOne({ _id: "automation" } as never, { $set: { rules, handoff } }, { upsert: true });
  return { rules: rules as KeywordRule[], handoff };
}

/** First enabled rule matching this inbound text (case-insensitive). */
export function matchKeywordRule(
  text: string,
  rules: KeywordRule[],
): { rule: KeywordRule; index: number } | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (!r.enabled) continue;
    const hit =
      r.match === "exact"
        ? t === r.keyword
        : r.match === "starts"
          ? t.startsWith(r.keyword)
          : t.includes(r.keyword);
    if (hit) return { rule: r, index: i };
  }
  return null;
}

/** Does this text ask for a human? (exact word match on any handoff keyword) */
export function matchesHandoff(text: string, handoff: HandoffConfig): boolean {
  if (!handoff.enabled) return false;
  const t = text.trim().toLowerCase();
  return handoff.keywords.some((k) => t === k || t.split(/\W+/).includes(k));
}

/** Count a keyword hit (fire-and-forget analytics). */
export async function bumpKeywordHit(db: Db, index: number): Promise<void> {
  await db
    .collection("wa_automation")
    .updateOne({ _id: "automation" } as never, { $inc: { [`rules.${index}.hits`]: 1 } })
    .catch(() => {});
}
