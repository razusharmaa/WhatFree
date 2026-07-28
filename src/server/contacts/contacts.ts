import type { Db } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { refreshChatRollup, rollupActivity, knownChatPhones } from "@/server/inbox/chat-rollup";

// ---------------------------------------------------------------------------
// Contacts & CRM (Service B).
//
// A "contact" is the union of everyone who ever messaged (rows in `wachats`)
// and everyone added manually / via CSV import (a `wa_settings` doc with no
// chat yet). `wa_settings` (keyed by phone) is the single write-side store:
// customName, labels, muted/blocked/optedOut, workflow state — and now
// `attributes`, an arbitrary key→value map (city, plan, budget, …) that powers
// personalization and filtering, WATI-style.
// ---------------------------------------------------------------------------

export type Contact = {
  phone: string;
  name: string; // best display name (custom > WhatsApp profile)
  profileName: string;
  customName: string;
  labels: string[];
  attributes: Record<string, string>;
  optedOut: boolean;
  blocked: boolean;
  lastAt: string; // ISO of last message ("" = imported, never chatted)
  messages: number;
};

export const ATTR_LIMIT = 20;

/** Normalize to digits-only international format. Returns "" when invalid. */
export function normPhone(raw: string): string {
  const p = String(raw || "").replace(/[^\d]/g, "");
  return p.length >= 8 && p.length <= 15 ? p : "";
}

/** Attribute keys: short, lowercase, url-safe — safe to use as {{variables}}. */
export function normAttrKey(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 24);
}

function normAttrValue(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .slice(0, 120);
}

/** Merge chat activity + settings into the full contact list (in memory — fine into the thousands). */
async function allContacts(db: Db): Promise<Contact[]> {
  // Activity + profile name come from the per-chat rollup rather than two more
  // full-collection aggregations. Those cost O(total messages) each — 1.4s at
  // 100k messages — while the rollup is O(conversations) and already maintained.
  const [actMap, settings] = await Promise.all([
    (await refreshChatRollup().catch(() => null), rollupActivity()),
    // Project only the CRM fields. These docs also carry bot/workflow state and
    // per-chat scratch data, which would otherwise be pulled over the wire for
    // every contact on every list request.
    db
      .collection("wa_settings")
      .find(
        {},
        {
          projection: {
            phone: 1,
            customName: 1,
            labels: 1,
            attributes: 1,
            optedOut: 1,
            blocked: 1,
          },
        },
      )
      .toArray(),
  ]);
  const nameMap = new Map([...actMap].map(([phone, a]) => [phone, a.name]));
  const byPhone = new Map<string, Contact>();

  const phones = new Set<string>([...actMap.keys(), ...settings.map((s) => s.phone as string)]);
  const settingsMap = new Map(settings.map((s) => [s.phone as string, s]));

  for (const phone of phones) {
    if (!phone) continue;
    const s = settingsMap.get(phone);
    const act = actMap.get(phone);
    const profileName = nameMap.get(phone) || "";
    const customName = (s?.customName as string) || "";
    byPhone.set(phone, {
      phone,
      name: customName || profileName,
      profileName,
      customName,
      labels: Array.isArray(s?.labels) ? (s!.labels as string[]) : [],
      attributes: (s?.attributes as Record<string, string>) || {},
      optedOut: !!s?.optedOut,
      blocked: !!s?.blocked,
      lastAt: (act?.lastAt as string) || "",
      messages: (act?.messages as number) || 0,
    });
  }
  return [...byPhone.values()];
}

export type ContactQuery = {
  q?: string;
  label?: string; // label id, or "none" for unlabeled
  sort?: "recent" | "name" | "messages";
  page?: number;
  per?: number;
};

/** Search / filter / sort / paginate the contact list. */
export async function listContacts(
  query: ContactQuery,
): Promise<{ contacts: Contact[]; total: number }> {
  const db = await getDb();
  let list = await allContacts(db);

  const q = (query.q || "").trim().toLowerCase();
  if (q) {
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        Object.values(c.attributes).some((v) => v.toLowerCase().includes(q)),
    );
  }
  if (query.label === "none") list = list.filter((c) => c.labels.length === 0);
  else if (query.label) list = list.filter((c) => c.labels.includes(query.label!));

  const sort = query.sort || "recent";
  list.sort(
    (a, b) =>
      sort === "name"
        ? (a.name || a.phone).localeCompare(b.name || b.phone)
        : sort === "messages"
          ? b.messages - a.messages
          : a.lastAt < b.lastAt
            ? 1
            : -1, // recent (never-chatted imports sink last)
  );

  const per = Math.min(Math.max(query.per || 50, 10), 200);
  const page = Math.max(query.page || 0, 0);
  return { contacts: list.slice(page * per, page * per + per), total: list.length };
}

/** One contact's merged profile (null when the phone is unknown). */
export async function getContact(phone: string): Promise<Contact | null> {
  const p = normPhone(phone);
  if (!p) return null;
  const db = await getDb();
  const list = await allContacts(db);
  return list.find((c) => c.phone === p) || null;
}

/**
 * Update a contact's CRM fields: display name and/or attributes.
 * Attribute ops are granular (set some keys, remove others) so two agents
 * editing different fields never clobber each other. Returns error or null.
 */
export async function updateContact(
  phone: string,
  patch: { customName?: string; setAttrs?: Record<string, unknown>; removeAttrs?: string[] },
): Promise<string | null> {
  const p = normPhone(phone);
  if (!p) return "Invalid phone number";
  const db = await getDb();

  const set: Record<string, unknown> = {};
  const unset: Record<string, string> = {};

  if (patch.customName !== undefined) set.customName = String(patch.customName).trim().slice(0, 60);

  if (patch.setAttrs) {
    const existing = await db
      .collection("wa_settings")
      .findOne({ phone: p }, { projection: { attributes: 1 } });
    const current = (existing?.attributes as Record<string, string>) || {};
    let count = Object.keys(current).length;
    for (const [rawKey, rawVal] of Object.entries(patch.setAttrs)) {
      const key = normAttrKey(rawKey);
      if (!key) return "Attribute names can only use letters, numbers, _ and -";
      const val = normAttrValue(rawVal);
      if (!val) return "Attribute value can't be empty";
      if (!(key in current) && count >= ATTR_LIMIT)
        return `A contact can have at most ${ATTR_LIMIT} attributes`;
      if (!(key in current)) count++;
      set[`attributes.${key}`] = val;
    }
  }
  for (const rawKey of patch.removeAttrs || []) {
    const key = normAttrKey(rawKey);
    if (key) unset[`attributes.${key}`] = "";
  }

  if (Object.keys(set).length === 0 && Object.keys(unset).length === 0) return "Nothing to update";
  await db.collection("wa_settings").updateOne(
    { phone: p },
    {
      $set: { phone: p, ...set },
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    },
    { upsert: true },
  );
  return null;
}

export type ImportRow = { phone: string; name?: string; attributes?: Record<string, unknown> };

/**
 * Bulk upsert from CSV import. Never overwrites an existing custom name with
 * an empty one; attributes merge key-by-key. Optionally applies a label to
 * every imported contact. Returns per-row outcome counts.
 */
export async function importContacts(
  rows: ImportRow[],
  labelId?: string,
): Promise<{ imported: number; updated: number; invalid: number }> {
  const db = await getDb();
  const col = db.collection("wa_settings");

  const seen = new Set<string>();
  let imported = 0,
    updated = 0,
    invalid = 0;

  const batch = rows.slice(0, 5000);
  // "Already known?" is only ever asked about the phones in THIS batch, so scope
  // both lookups to them. Loading every settings doc and every distinct chat
  // phone scaled with the whole database instead of the upload — and the
  // distinct() also risked the 16MB BSON array cap.
  const batchPhones = [...new Set(batch.map((r) => normPhone(r.phone)).filter(Boolean))];
  const [existingDocs, chatted] = await Promise.all([
    col.find({ phone: { $in: batchPhones } }, { projection: { phone: 1 } }).toArray(),
    knownChatPhones(batchPhones),
  ]);
  const existing = new Set(existingDocs.map((d) => d.phone as string));

  const ops: import("mongodb").AnyBulkWriteOperation[] = [];
  for (const row of batch) {
    const phone = normPhone(row.phone);
    if (!phone || seen.has(phone)) {
      invalid++;
      continue;
    }
    seen.add(phone);

    const set: Record<string, unknown> = { phone };
    const name = String(row.name || "")
      .trim()
      .slice(0, 60);
    if (name) set.customName = name;
    for (const [k, v] of Object.entries(row.attributes || {})) {
      const key = normAttrKey(k);
      const val = normAttrValue(v);
      if (key && val) set[`attributes.${key}`] = val;
    }

    ops.push({
      updateOne: {
        filter: { phone },
        update: {
          $set: set,
          ...(labelId ? { $addToSet: { labels: labelId } } : {}),
        },
        upsert: true,
      },
    });
    if (existing.has(phone) || chatted.has(phone)) updated++;
    else imported++;
  }

  if (ops.length > 0) await col.bulkWrite(ops as never, { ordered: false });
  return { imported, updated, invalid };
}

/** Render a contact list as CSV (attribute keys become columns). */
export function contactsToCsv(contacts: Contact[], labelNames: Map<string, string>): string {
  const attrKeys = [...new Set(contacts.flatMap((c) => Object.keys(c.attributes)))].sort();
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const header = ["phone", "name", "labels", "opted_out", "messages", "last_activity", ...attrKeys];
  const lines = [header.join(",")];
  for (const c of contacts) {
    lines.push(
      [
        c.phone,
        esc(c.name),
        esc(c.labels.map((id) => labelNames.get(id) || id).join("; ")),
        c.optedOut ? "yes" : "no",
        String(c.messages),
        c.lastAt ? c.lastAt.slice(0, 10) : "",
        ...attrKeys.map((k) => esc(c.attributes[k] || "")),
      ].join(","),
    );
  }
  return lines.join("\n");
}
