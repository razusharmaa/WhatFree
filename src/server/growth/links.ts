import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";

// ---------------------------------------------------------------------------
// Tracked click-to-chat links + QR codes (#51).
//
// A wa.me link gives you no analytics: WhatsApp hands the business no referrer,
// so "which poster actually worked?" is unanswerable. So every link here is a
// SHORT LINK we own — /l/<code> — which counts the click, then redirects to
// wa.me with the prefilled message.
//
// The prefilled text also carries a compact `[#<code>]` token. That's the only
// way to attribute the resulting CONVERSATION (not just the click) back to the
// poster/bio/ad it came from, because the inbound webhook has nothing else to
// tie it to. attribution.ts turns that token into the contact's source.
// ---------------------------------------------------------------------------

export type TrackedLink = {
  id: string;
  code: string; // short, URL-safe; the /l/<code> path segment
  name: string; // internal label — "Table tent QR", "Instagram bio"
  message: string; // prefilled first message
  channel: string; // free-form grouping: qr, instagram, ad, packaging…
  clicks: number;
  chats: number; // clicks that actually became a conversation
  lastClickAt: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

const MAX_LINKS = 200;
/** No 0/O/1/I/l — these get mistyped when a code is read off a printed poster. */
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const CODE_LEN = 6;

export const LINK_TOKEN_RE = /\[#([a-z2-9]{4,12})\]/i;

function randomCode(): string {
  let out = "";
  for (let i = 0; i < CODE_LEN; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

function docToLink(d: Record<string, unknown>): TrackedLink {
  return {
    id: String(d._id),
    code: (d.code as string) || "",
    name: (d.name as string) || "",
    message: (d.message as string) || "",
    channel: (d.channel as string) || "",
    clicks: typeof d.clicks === "number" ? d.clicks : 0,
    chats: typeof d.chats === "number" ? d.chats : 0,
    lastClickAt: (d.lastClickAt as string) || "",
    active: d.active !== false,
    createdAt: (d.createdAt as string) || "",
    updatedAt: (d.updatedAt as string) || "",
  };
}

export type LinkInput = {
  name?: unknown;
  message?: unknown;
  channel?: unknown;
  active?: unknown;
  code?: unknown;
};

function normalize(input: LinkInput, partial: boolean): string | Record<string, unknown> {
  const set: Record<string, unknown> = {};
  if (input.name !== undefined || !partial) {
    const name = String(input.name || "")
      .trim()
      .slice(0, 60);
    if (!name) return "Give the link a name so you can tell them apart";
    set.name = name;
  }
  if (input.message !== undefined)
    set.message = String(input.message || "")
      .trim()
      .slice(0, 600);
  if (input.channel !== undefined) {
    set.channel = String(input.channel || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9 _-]/g, "")
      .slice(0, 30);
  }
  if (input.active !== undefined) set.active = input.active !== false;
  return set;
}

/** Codes must stay unique — they're the public URL. */
async function uniqueCode(): Promise<string> {
  const db = await getDb();
  for (let i = 0; i < 25; i++) {
    const code = randomCode();
    if (!(await db.collection("wa_links").findOne({ code }))) return code;
  }
  return `${randomCode()}${Date.now().toString(36).slice(-3)}`;
}

export async function listLinks(): Promise<TrackedLink[]> {
  const db = await getDb();
  const rows = await db
    .collection("wa_links")
    .find({})
    .sort({ createdAt: -1 })
    .limit(MAX_LINKS)
    .toArray();
  return rows.map(docToLink);
}

export async function getLinkByCode(code: string): Promise<TrackedLink | null> {
  const c = String(code || "")
    .trim()
    .toLowerCase();
  if (!c) return null;
  const db = await getDb();
  const d = await db.collection("wa_links").findOne({ code: c });
  return d ? docToLink(d) : null;
}

export async function getLink(id: string): Promise<TrackedLink | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  const d = await db.collection("wa_links").findOne({ _id: new ObjectId(id) });
  return d ? docToLink(d) : null;
}

export async function createLink(input: LinkInput): Promise<string | TrackedLink> {
  const set = normalize(input, false);
  if (typeof set === "string") return set;
  const db = await getDb();
  if ((await db.collection("wa_links").countDocuments({})) >= MAX_LINKS) {
    return `You can keep at most ${MAX_LINKS} links`;
  }
  const now = new Date().toISOString();
  const doc = {
    message: "",
    channel: "",
    active: true,
    clicks: 0,
    chats: 0,
    lastClickAt: "",
    ...set,
    code: await uniqueCode(),
    createdAt: now,
    updatedAt: now,
  };
  const r = await db.collection("wa_links").insertOne(doc);
  return docToLink({ _id: r.insertedId, ...doc });
}

export async function updateLink(id: string, input: LinkInput): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid link";
  const set = normalize(input, true);
  if (typeof set === "string") return set;
  if (Object.keys(set).length === 0) return "Nothing to update";
  const db = await getDb();
  const r = await db
    .collection("wa_links")
    .updateOne(
      { _id: new ObjectId(id) },
      { $set: { ...set, updatedAt: new Date().toISOString() } },
    );
  return r.matchedCount === 0 ? "Link not found" : null;
}

export async function deleteLink(id: string): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid link";
  const db = await getDb();
  const r = await db.collection("wa_links").deleteOne({ _id: new ObjectId(id) });
  return r.deletedCount === 0 ? "Link not found" : null;
}

/** Count a click. Fire-and-forget: never delay the redirect for analytics. */
export async function recordClick(code: string): Promise<void> {
  const db = await getDb();
  await db
    .collection("wa_links")
    .updateOne({ code }, { $inc: { clicks: 1 }, $set: { lastClickAt: new Date().toISOString() } });
}

/** A click that turned into a real conversation — the number that matters. */
export async function recordChat(code: string): Promise<void> {
  const db = await getDb();
  await db.collection("wa_links").updateOne({ code }, { $inc: { chats: 1 } });
}

/**
 * The prefilled first message, with the attribution token appended.
 * Kept in one place so the QR, the copyable link and the webhook parser can
 * never disagree about the format.
 */
export function prefillText(link: TrackedLink): string {
  const body = link.message.trim();
  return body ? `${body}\n\n[#${link.code}]` : `[#${link.code}]`;
}

/** The wa.me destination a short link redirects to. */
export function waUrl(businessNumber: string, link: TrackedLink): string {
  const digits = String(businessNumber || "").replace(/[^\d]/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(prefillText(link))}`;
}

/** The public short link we hand out (and encode into the QR). */
export const shortUrl = (baseUrl: string, link: TrackedLink) =>
  `${baseUrl.replace(/\/+$/, "")}/l/${link.code}`;
