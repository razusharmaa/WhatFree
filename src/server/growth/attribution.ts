import { getDb } from "@/server/db/mongo";
import { getLinkByCode, recordChat, LINK_TOKEN_RE } from "@/server/growth/links";

// ---------------------------------------------------------------------------
// Where did this customer come from? (#53 + #54)
//
// Three signals, in order of trust:
//   1. Meta's `referral` object — attached to the first message when the chat
//      started from a Click-to-WhatsApp ad. Authoritative, comes from Meta.
//   2. Our own `[#code]` token — carried by the prefilled text of a tracked
//      link/QR. The only way to attribute a wa.me click.
//   3. Nothing — organic.
//
// Attribution is FIRST-TOUCH: the source is written once and never overwritten.
// A customer who arrives from an ad and later scans a table QR stays credited
// to the ad, which is what makes the numbers comparable over time.
// ---------------------------------------------------------------------------

export type ContactSource = {
  type: "ad" | "link" | "widget" | "organic";
  code: string; // link code (link/widget) — "" otherwise
  label: string; // human name: link name, or the ad headline
  adId: string; // Meta ad/adgroup id for CTWA
  url: string; // source url (the ad's destination, or the page the widget was on)
  at: string; // first touch, ISO
};

/** Meta's Click-to-WhatsApp referral payload (subset we care about). */
export type MetaReferral = {
  source_url?: string;
  source_id?: string;
  source_type?: string;
  headline?: string;
  body?: string;
  ctwa_clid?: string;
};

function emptySource(): ContactSource {
  return { type: "organic", code: "", label: "", adId: "", url: "", at: "" };
}

/**
 * Write the source once. Returns true when THIS call is the one that set it —
 * used to increment a link's "chats" counter exactly once per contact.
 */
async function setIfFirstTouch(phone: string, source: ContactSource): Promise<boolean> {
  const db = await getDb();

  // Two steps on purpose. Upserting with the "no source yet" filter looks
  // tidier but is a trap: once a contact HAS a source the filter stops
  // matching, so Mongo tries to insert a second doc for the same phone and
  // trips the unique index. Ensure the doc exists first, then write the source
  // only when the slot is still free.
  await db
    .collection("wa_settings")
    .updateOne({ phone }, { $setOnInsert: { phone } }, { upsert: true });

  const r = await db
    .collection("wa_settings")
    .updateOne(
      { phone, $or: [{ source: { $exists: false } }, { "source.type": "organic" }] },
      { $set: { source } },
    );
  return r.modifiedCount > 0;
}

/** CTWA (#53): the chat began from a Meta ad. */
export async function attributeAd(phone: string, referral: MetaReferral): Promise<void> {
  const source: ContactSource = {
    type: "ad",
    code: String(referral.ctwa_clid || "").slice(0, 120),
    label: String(referral.headline || referral.body || "Click-to-WhatsApp ad").slice(0, 120),
    adId: String(referral.source_id || "").slice(0, 60),
    url: String(referral.source_url || "").slice(0, 400),
    at: new Date().toISOString(),
  };
  await setIfFirstTouch(phone, source);
}

/**
 * Tracked link / QR / widget (#51, #52): the first message carries `[#code]`.
 * Returns the matched code so the caller can log it.
 */
export async function attributeFromText(phone: string, text: string): Promise<string> {
  const m = text.match(LINK_TOKEN_RE);
  if (!m) return "";
  const code = m[1].toLowerCase();
  const link = await getLinkByCode(code);
  if (!link) return "";

  const isFirst = await setIfFirstTouch(phone, {
    type: link.channel === "widget" ? "widget" : "link",
    code: link.code,
    label: link.name,
    adId: "",
    url: "",
    at: new Date().toISOString(),
  });
  // Only count a conversation once per contact, not per message.
  if (isFirst) await recordChat(link.code).catch(() => {});
  return link.code;
}

export async function getSource(phone: string): Promise<ContactSource> {
  const db = await getDb();
  const d = await db.collection("wa_settings").findOne({ phone }, { projection: { source: 1 } });
  return (d?.source as ContactSource) || emptySource();
}

export type SourceStat = { type: string; code: string; label: string; contacts: number };

/**
 * Leads grouped by where they came from — the answer to "which poster/ad
 * actually works?". Contacts with no recorded source count as organic.
 */
export async function sourceStats(): Promise<SourceStat[]> {
  const db = await getDb();
  const rows = await db
    .collection("wa_settings")
    .aggregate([
      {
        $group: {
          _id: {
            type: { $ifNull: ["$source.type", "organic"] },
            code: { $ifNull: ["$source.code", ""] },
            label: { $ifNull: ["$source.label", ""] },
          },
          contacts: { $sum: 1 },
        },
      },
      { $sort: { contacts: -1 } },
      { $limit: 50 },
    ])
    .toArray();

  return rows.map((r) => {
    const id = r._id as { type: string; code: string; label: string };
    return {
      type: id.type || "organic",
      code: id.code || "",
      label: id.label || "",
      contacts: (r.contacts as number) || 0,
    };
  });
}
