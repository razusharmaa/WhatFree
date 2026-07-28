import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import type { SessionUser } from "@/server/auth/session";

// ---------------------------------------------------------------------------
// Labels (#11): custom filter chips for conversations.
//
//   * PUBLIC labels — created by editors/admins, visible & usable by everyone.
//   * PRIVATE labels — any user may keep up to 5, visible only to them.
//
// A label = { name, color, scope, owner }. Chats reference labels by id in
// `wa_settings.labels` (array of id strings). All permission checks live here
// so every route shares the same rules.
// ---------------------------------------------------------------------------

export const LABEL_COLORS = [
  "#00a884",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#ef4444",
  "#f59e0b",
  "#10b981",
  "#64748b",
] as const;

export const PRIVATE_LABEL_LIMIT = 5;

export type Label = {
  id: string;
  name: string;
  color: string;
  scope: "public" | "private";
  owner: string; // "" for public, username/email for private
};

const isEditor = (u: SessionUser) => u.role === "editor" || u.role === "admin";

function normColor(c: unknown): string {
  const v = String(c || "");
  return (LABEL_COLORS as readonly string[]).includes(v) ? v : LABEL_COLORS[0];
}

function normName(n: unknown): string {
  return String(n || "")
    .trim()
    .slice(0, 24);
}

/** All labels this user can see: every public one + their own private ones. */
export async function listLabels(user: SessionUser): Promise<Label[]> {
  const db = await getDb();
  const rows = await db
    .collection("wa_labels")
    .find({ $or: [{ scope: "public" }, { scope: "private", owner: user.username }] })
    .sort({ scope: 1, name: 1 }) // public first, then A→Z
    .toArray();
  return rows.map((r) => ({
    id: String(r._id),
    name: r.name as string,
    color: (r.color as string) || LABEL_COLORS[0],
    scope: r.scope === "private" ? "private" : "public",
    owner: (r.owner as string) || "",
  }));
}

/** Create a label. Returns an error string or the new label. */
export async function createLabel(
  user: SessionUser,
  input: { name?: unknown; color?: unknown; scope?: unknown },
): Promise<string | Label> {
  const name = normName(input.name);
  if (!name) return "Label name is required";
  const scope = input.scope === "private" ? "private" : "public";
  if (scope === "public" && !isEditor(user))
    return "Only editors and admins can create shared labels";

  const db = await getDb();
  if (scope === "private") {
    const count = await db
      .collection("wa_labels")
      .countDocuments({ scope: "private", owner: user.username });
    if (count >= PRIVATE_LABEL_LIMIT)
      return `You can keep at most ${PRIVATE_LABEL_LIMIT} private labels`;
  }
  // No duplicate names within the same visibility bucket.
  const clash = await db
    .collection("wa_labels")
    .findOne(
      scope === "public"
        ? { scope: "public", name }
        : { scope: "private", owner: user.username, name },
      { projection: { _id: 1 } },
    );
  if (clash) return "A label with that name already exists";

  const doc = {
    name,
    color: normColor(input.color),
    scope,
    owner: scope === "private" ? user.username : "",
    createdAt: new Date().toISOString(),
  };
  const r = await db.collection("wa_labels").insertOne(doc);
  return { id: String(r.insertedId), name: doc.name, color: doc.color, scope, owner: doc.owner };
}

/** May this user modify/delete this label doc? */
function canManage(user: SessionUser, doc: Record<string, unknown>): boolean {
  return doc.scope === "private" ? doc.owner === user.username : isEditor(user);
}

/** Rename / recolor a label. Returns an error string or null. */
export async function updateLabel(
  user: SessionUser,
  id: string,
  patch: { name?: unknown; color?: unknown },
): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid label";
  const db = await getDb();
  const doc = await db.collection("wa_labels").findOne({ _id: new ObjectId(id) });
  if (!doc) return "Label not found";
  if (!canManage(user, doc)) return "You can't edit this label";

  const set: Record<string, string> = {};
  if (patch.name !== undefined) {
    const name = normName(patch.name);
    if (!name) return "Label name is required";
    set.name = name;
  }
  if (patch.color !== undefined) set.color = normColor(patch.color);
  if (Object.keys(set).length === 0) return "Nothing to update";

  await db.collection("wa_labels").updateOne({ _id: doc._id }, { $set: set });
  return null;
}

/** Delete a label and detach it from every chat. Returns an error string or null. */
export async function deleteLabel(user: SessionUser, id: string): Promise<string | null> {
  if (!ObjectId.isValid(id)) return "Invalid label";
  const db = await getDb();
  const doc = await db.collection("wa_labels").findOne({ _id: new ObjectId(id) });
  if (!doc) return "Label not found";
  if (!canManage(user, doc)) return "You can't delete this label";

  await db.collection("wa_labels").deleteOne({ _id: doc._id });
  await db.collection("wa_settings").updateMany({ labels: id }, { $pull: { labels: id } } as never);
  return null;
}

/**
 * Toggle a label on a conversation. Any user may apply any label they can see
 * (public or their own private). Returns an error string or the new state.
 */
export async function toggleChatLabel(
  user: SessionUser,
  phone: string,
  labelId: string,
): Promise<string | { on: boolean }> {
  if (!ObjectId.isValid(labelId)) return "Invalid label";
  const db = await getDb();
  const doc = await db.collection("wa_labels").findOne({ _id: new ObjectId(labelId) });
  if (!doc) return "Label not found";
  if (doc.scope === "private" && doc.owner !== user.username) return "That label is private";

  const settings = await db
    .collection("wa_settings")
    .findOne({ phone }, { projection: { labels: 1 } });
  const has = Array.isArray(settings?.labels) && (settings!.labels as string[]).includes(labelId);
  await db
    .collection("wa_settings")
    .updateOne(
      { phone },
      has
        ? ({ $pull: { labels: labelId } } as never)
        : ({ $set: { phone }, $addToSet: { labels: labelId } } as never),
      { upsert: true },
    );
  return { on: !has };
}
