import type { Db } from "mongodb";
import { getDb } from "@/server/db/mongo";

// ---------------------------------------------------------------------------
// Conversation workflow state (Service A of the feature plan).
//
// Each conversation (one customer phone) carries lightweight team-workflow
// metadata on its `wa_settings` document:
//   assignedTo  – username of the owning agent ("" = unassigned)
//   status      – "open" | "pending" | "resolved"     (missing = "open")
//   snoozeUntil – ISO timestamp; hidden from the default list until then
//
// Invariants enforced here (single choke-point so no route can drift):
//   * status only ever holds one of the three known values
//   * a customer reply always re-opens the chat and clears any snooze
//   * assignment only points at an existing, enabled user
// ---------------------------------------------------------------------------

export type ConversationStatus = "open" | "pending" | "resolved";

export const CONVERSATION_STATUSES: ConversationStatus[] = ["open", "pending", "resolved"];

export type ConversationMeta = {
  assignedTo: string;
  status: ConversationStatus;
  snoozeUntil: string; // ISO or ""
};

/** Normalize a raw wa_settings doc into a full ConversationMeta (with defaults). */
export function metaOf(doc: Record<string, unknown> | null | undefined): ConversationMeta {
  const status = doc?.status;
  return {
    assignedTo: typeof doc?.assignedTo === "string" ? (doc.assignedTo as string) : "",
    status: CONVERSATION_STATUSES.includes(status as ConversationStatus)
      ? (status as ConversationStatus)
      : "open",
    snoozeUntil: typeof doc?.snoozeUntil === "string" ? (doc.snoozeUntil as string) : "",
  };
}

/** Validate + persist a partial workflow update. Returns an error string or null. */
export async function updateConversationMeta(
  phone: string,
  patch: { assignedTo?: string; status?: string; snoozeUntil?: string },
): Promise<string | null> {
  const db = await getDb();
  const set: Record<string, unknown> = {};

  if (patch.assignedTo !== undefined) {
    const username = String(patch.assignedTo).trim().toLowerCase();
    if (username) {
      // Identity matches the session rule: password accounts → username,
      // Google accounts → email.
      const user = await db
        .collection("wa_users")
        .findOne(
          { $or: [{ username }, { email: username }], disabled: { $ne: true } },
          { projection: { _id: 1 } },
        );
      if (!user) return "That user does not exist or is disabled";
    }
    set.assignedTo = username;
  }

  if (patch.status !== undefined) {
    if (!CONVERSATION_STATUSES.includes(patch.status as ConversationStatus))
      return "Invalid status";
    set.status = patch.status;
  }

  if (patch.snoozeUntil !== undefined) {
    const v = String(patch.snoozeUntil);
    if (v && Number.isNaN(Date.parse(v))) return "Invalid snooze time";
    set.snoozeUntil = v ? new Date(v).toISOString() : "";
  }

  if (Object.keys(set).length === 0) return "Nothing to update";
  await db
    .collection("wa_settings")
    .updateOne({ phone }, { $set: { phone, ...set } }, { upsert: true });
  return null;
}

/**
 * Called from the webhook on every inbound customer message:
 * wake a snoozed chat and re-open a pending/resolved one, so the sidebar
 * to-do list always reflects "the customer is waiting on us".
 * One conditional write — a no-op for already-open, unsnoozed chats.
 */
export async function reopenOnInbound(db: Db, phone: string): Promise<void> {
  await db.collection("wa_settings").updateOne(
    {
      phone,
      $or: [{ status: { $in: ["pending", "resolved"] } }, { snoozeUntil: { $gt: "" } }],
    },
    { $set: { status: "open", snoozeUntil: "" } },
  );
}

// ---------------------------------------------------------------------------
// Auto-routing (#5): assign brand-new / unassigned conversations automatically.
// Config lives in one `wa_routing` doc:
//   { mode: "off" | "round-robin", rules: [{ keyword, assignTo }] }
// Keyword rules always run first; round-robin only fills in when no rule hit.
// ---------------------------------------------------------------------------

export type RoutingRule = { keyword: string; assignTo: string };
export type RoutingConfig = { mode: "off" | "round-robin"; rules: RoutingRule[] };

export async function getRoutingConfig(): Promise<RoutingConfig> {
  const db = await getDb();
  const doc = await db.collection("wa_routing").findOne({ _id: "routing" } as never);
  const rules = Array.isArray(doc?.rules)
    ? (doc!.rules as RoutingRule[]).filter(
        (r) => r && typeof r.keyword === "string" && typeof r.assignTo === "string",
      )
    : [];
  return { mode: doc?.mode === "round-robin" ? "round-robin" : "off", rules };
}

export async function saveRoutingConfig(input: {
  mode?: string;
  rules?: unknown;
}): Promise<RoutingConfig> {
  const db = await getDb();
  const mode = input.mode === "round-robin" ? "round-robin" : "off";
  const rules: RoutingRule[] = Array.isArray(input.rules)
    ? (input.rules as RoutingRule[])
        .filter(
          (r) =>
            r &&
            typeof r.keyword === "string" &&
            r.keyword.trim() &&
            typeof r.assignTo === "string" &&
            r.assignTo.trim(),
        )
        .slice(0, 50)
        .map((r) => ({
          keyword: r.keyword.trim().toLowerCase().slice(0, 60),
          assignTo: r.assignTo.trim().toLowerCase(),
        }))
    : [];
  await db
    .collection("wa_routing")
    .updateOne({ _id: "routing" } as never, { $set: { mode, rules } }, { upsert: true });
  return { mode, rules };
}

/** All enabled users, minimal fields — the assignable pool. */
async function assignablePool(db: Db): Promise<string[]> {
  const users = await db
    .collection("wa_users")
    .find({ disabled: { $ne: true } }, { projection: { username: 1, email: 1 } })
    .toArray();
  // Password accounts → username; Google accounts → email (same as the session).
  return users
    .map((u) => (u.username as string) || (u.email as string) || "")
    .filter(Boolean)
    .sort();
}

/**
 * Pick an owner for an unassigned conversation. Keyword rules first (the
 * message text contains the keyword), then round-robin over enabled users.
 * Returns the chosen username or "" (leave unassigned). Never throws.
 */
export async function autoRouteConversation(db: Db, phone: string, text: string): Promise<string> {
  try {
    const meta = await db
      .collection("wa_settings")
      .findOne({ phone }, { projection: { assignedTo: 1 } });
    if (meta?.assignedTo) return ""; // already owned — nothing to do

    const cfg = await getRoutingConfig();
    const pool = await assignablePool(db);
    if (pool.length === 0) return "";

    let pick = "";
    const lower = (text || "").toLowerCase();
    for (const rule of cfg.rules) {
      if (rule.keyword && lower.includes(rule.keyword) && pool.includes(rule.assignTo)) {
        pick = rule.assignTo;
        break;
      }
    }
    if (!pick && cfg.mode === "round-robin") {
      // Atomic counter → fair rotation even with concurrent webhooks.
      const r = await db
        .collection("wa_routing")
        .findOneAndUpdate(
          { _id: "rr-counter" } as never,
          { $inc: { i: 1 } },
          { upsert: true, returnDocument: "after" },
        );
      pick = pool[((r?.i as number) || 0) % pool.length];
    }
    if (!pick) return "";

    await db
      .collection("wa_settings")
      .updateOne({ phone }, { $set: { phone, assignedTo: pick } }, { upsert: true });
    return pick;
  } catch {
    return ""; // routing must never break message ingestion
  }
}

// ---------------------------------------------------------------------------
// Presence (#6): who is viewing / typing in a conversation right now.
// Tiny heartbeat docs in `wa_presence`, cleaned up by a TTL index (see mongo.ts).
// Piggybacks on the message-poll request — no extra endpoint, no websockets.
// ---------------------------------------------------------------------------

const PRESENCE_FRESH_MS = 12_000;

export async function touchPresence(
  db: Db,
  phone: string,
  username: string,
  name: string,
  typing: boolean,
): Promise<void> {
  await db
    .collection("wa_presence")
    .updateOne(
      { phone, username },
      { $set: { phone, username, name, typing, at: new Date() } },
      { upsert: true },
    );
}

/** Other agents active in this conversation within the freshness window. */
export async function listViewers(
  db: Db,
  phone: string,
  exceptUsername: string,
): Promise<{ username: string; name: string; typing: boolean }[]> {
  const since = new Date(Date.now() - PRESENCE_FRESH_MS);
  const rows = await db
    .collection("wa_presence")
    .find({ phone, username: { $ne: exceptUsername }, at: { $gte: since } })
    .limit(10)
    .toArray();
  return rows.map((r) => ({
    username: r.username as string,
    name: (r.name as string) || "",
    typing: !!r.typing,
  }));
}
