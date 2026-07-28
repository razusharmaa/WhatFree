import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";

// ---------------------------------------------------------------------------
// Knowledge base (#33) — the "KnowBot" feature: short FAQ-style entries the
// direct-AI auto-reply (and copilot) can answer from. Retrieval uses MongoDB's
// built-in $text index — NOT Atlas Vector Search, which needs a paid M10+
// cluster. $text works on the free M0 tier, costs nothing extra, and is good
// enough for FAQ-scale knowledge (tens to low hundreds of entries).
// ---------------------------------------------------------------------------

export type KnowledgeEntry = { id: string; title: string; content: string; createdAt: string };

const MAX_ENTRIES = 200; // FAQ-scale guard — keeps $text search fast without an extra service
const MAX_CONTEXT_CHARS = 2000; // caps how much knowledge gets stuffed into one prompt (token cost)

export async function listKnowledge(): Promise<KnowledgeEntry[]> {
  const db = await getDb();
  const rows = await db
    .collection("wa_knowledge")
    .find({})
    .sort({ createdAt: -1 })
    .limit(MAX_ENTRIES)
    .toArray();
  return rows.map((r) => ({
    id: String(r._id),
    title: r.title as string,
    content: r.content as string,
    createdAt: r.createdAt as string,
  }));
}

export async function createKnowledge(
  title: string,
  content: string,
): Promise<string | KnowledgeEntry> {
  const t = title.trim().slice(0, 120);
  const c = content.trim().slice(0, 4000);
  if (!t || !c) return "Title and content are both required";
  const db = await getDb();
  const count = await db.collection("wa_knowledge").countDocuments({});
  if (count >= MAX_ENTRIES) return `You can keep at most ${MAX_ENTRIES} knowledge entries`;
  const doc = { title: t, content: c, createdAt: new Date().toISOString() };
  const r = await db.collection("wa_knowledge").insertOne(doc);
  return { id: String(r.insertedId), ...doc };
}

export async function updateKnowledge(
  id: string,
  title: string,
  content: string,
): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid entry";
  const t = title.trim().slice(0, 120);
  const c = content.trim().slice(0, 4000);
  if (!t || !c) return "Title and content are both required";
  const db = await getDb();
  await db
    .collection("wa_knowledge")
    .updateOne({ _id: new ObjectId(id) }, { $set: { title: t, content: c } });
  return null;
}

export async function deleteKnowledge(id: string): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid entry";
  const db = await getDb();
  await db.collection("wa_knowledge").deleteOne({ _id: new ObjectId(id) });
  return null;
}

/**
 * Find the entries most relevant to a customer's message, via MongoDB's
 * $text index, and format them as a compact context block for the LLM prompt.
 * Returns "" when nothing relevant is found (caller just skips the KB step).
 */
export async function retrieveKnowledgeContext(query: string, limit = 3): Promise<string> {
  const q = query.trim();
  if (!q) return "";
  const db = await getDb();
  let hits: { title: string; content: string }[] = [];
  try {
    const rows = await db
      .collection("wa_knowledge")
      .find(
        { $text: { $search: q } },
        { projection: { title: 1, content: 1, score: { $meta: "textScore" } } },
      )
      .sort({ score: { $meta: "textScore" } })
      .limit(limit)
      .toArray();
    hits = rows.map((r) => ({ title: r.title as string, content: r.content as string }));
  } catch {
    return ""; // index not ready yet / transient — direct AI still answers, just without KB context
  }
  if (hits.length === 0) return "";
  let out = "";
  for (const h of hits) {
    const chunk = `- ${h.title}: ${h.content}\n`;
    if (out.length + chunk.length > MAX_CONTEXT_CHARS) break;
    out += chunk;
  }
  return out.trim();
}
