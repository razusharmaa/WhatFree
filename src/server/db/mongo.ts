import { MongoClient, type Db } from "mongodb";

// The ONLY required env var. DB_NAME is optional (sensible default), so a new
// deploy only needs the connection string.
const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || "whatsapp_inbox";

if (!uri) {
  throw new Error(
    "MONGODB_URI is not set — it's the only required environment variable. " +
      "Add your MongoDB connection string (e.g. a free Atlas cluster) and redeploy.",
  );
}

declare global {
  var _mongoPromise: Promise<MongoClient> | undefined;

  var _indexesReady: Promise<void> | undefined;
}

// Reuse one connection across hot reloads / route invocations.
if (!global._mongoPromise) {
  global._mongoPromise = new MongoClient(uri).connect();
}
const clientPromise = global._mongoPromise;

/**
 * Create the indexes the hot query paths rely on. Without these, MongoDB does a
 * full collection scan on every chat-list load, per-chat page and search — fine
 * with a few hundred messages, quadratically painful at scale. Best-effort and
 * idempotent: createIndex is a no-op if the index already exists, and we swallow
 * errors so a hiccup here never breaks a request.
 */
async function ensureIndexes(db: Db): Promise<void> {
  try {
    await Promise.all([
      // per-chat pagination (find by phone, newest first) — the busiest query
      db.collection("wachats").createIndex({ phone: 1, createdAt: -1 }),
      // chat-list aggregation sorts the whole collection by time
      db.collection("wachats").createIndex({ createdAt: -1 }),
      // per-phone lookups for read state + inbox overrides (mute / custom name)
      db.collection("wa_reads").createIndex({ phone: 1 }),
      db.collection("wa_settings").createIndex({ phone: 1 }),
      // template lookup by shortcut while typing "/"
      db.collection("wa_templates").createIndex({ shortcut: 1 }),
      // presence heartbeats (who's viewing/typing a chat) self-delete after 60s
      db.collection("wa_presence").createIndex({ at: 1 }, { expireAfterSeconds: 60 }),
      db.collection("wa_presence").createIndex({ phone: 1, username: 1 }),
      // full-text search over knowledge-base entries (Service E's KB retrieval) —
      // core MongoDB $text, works on the free tier (no Atlas Search needed)
      db.collection("wa_knowledge").createIndex({ title: "text", content: "text" }),
      // commerce (Service G): order dashboard filters + per-customer lookups
      db.collection("wa_orders").createIndex({ createdAt: -1 }),
      db.collection("wa_orders").createIndex({ status: 1, createdAt: -1 }),
      db.collection("wa_orders").createIndex({ phone: 1, createdAt: -1 }),
      db.collection("wa_orders").createIndex({ orderNo: 1 }),
      // public storefront: /p/<slug> lookups + category filtering
      db.collection("wa_products").createIndex({ slug: 1 }),
      db.collection("wa_products").createIndex({ active: 1, createdAt: -1 }),
      // due scheduled-message sweep (Service F)
      db.collection("wa_scheduled").createIndex({ status: 1, scheduledAt: 1 }),
      // per-chat rollup drives the sidebar — sorted by recency, read every poll
      db.collection("wa_chat_rollup").createIndex({ lastAt: -1 }),
      // ...and the "new contacts in this window" KPI counts by first-seen date
      db.collection("wa_chat_rollup").createIndex({ firstAt: 1 }),
      // analytics (Service J): monthly cost rollups
      db.collection("wa_billing").createIndex({ month: 1, category: 1 }),
      // growth (Service I): short-link lookups are on the public redirect path
      db.collection("wa_links").createIndex({ code: 1 }, { unique: true }),
      // audit log (Service L #70): newest-first viewer + filters, and rows
      // self-delete at `expireAt` so the trail never grows without bound
      db.collection("wa_audit").createIndex({ createdAt: -1 }),
      db.collection("wa_audit").createIndex({ category: 1, createdAt: -1 }),
      db.collection("wa_audit").createIndex({ actor: 1, createdAt: -1 }),
      db.collection("wa_audit").createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 }),
      // chat forms (Service H): one live session per contact, newest answers first
      db.collection("wa_form_sessions").createIndex({ phone: 1 }, { unique: true }),
      db.collection("wa_form_submissions").createIndex({ createdAt: -1 }),
      db.collection("wa_form_submissions").createIndex({ formId: 1, createdAt: -1 }),
      // instant notifications: user-bound devices, per-user prefs, and 7-day health log
      db.collection("wa_push_subs").createIndex({ endpoint: 1 }, { unique: true }),
      db.collection("wa_push_subs").createIndex({ userId: 1 }),
      db.collection("wa_user_notify_prefs").createIndex({ userId: 1 }, { unique: true }),
      db.collection("wa_push_log").createIndex({ createdAt: -1 }),
      db.collection("wa_push_log").createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 }),
    ]);
  } catch {
    /* best-effort: never block or fail a request on index creation */
  }
}

export async function getDb() {
  const client = await clientPromise;
  const db = client.db(dbName);
  // Kick off index creation once per process (fire-and-forget — don't block).
  if (!global._indexesReady) global._indexesReady = ensureIndexes(db);
  return db;
}
