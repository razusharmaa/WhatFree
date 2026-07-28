import { getDb } from "@/server/db/mongo";
import { getSessionUser } from "@/server/auth/session";
import { logError } from "@/server/observability/logger";

// ---------------------------------------------------------------------------
// Service L #70 — audit log.
//
// Answers "who deleted / exported / broadcast what, and when". Only actions
// that are destructive, that move customer data out of the system, that message
// customers in bulk, or that change who can do those things. Ordinary reads and
// day-to-day replies are deliberately NOT logged: an audit trail nobody can
// scan is the same as no audit trail.
//
// Two rules this module keeps:
//   1. Logging never breaks the action being logged. Every write is wrapped —
//      a failed audit insert must not roll back a successful deletion.
//   2. Never record secrets. Call sites pass a short human summary, never the
//      value that changed. `redact()` is the backstop.
// ---------------------------------------------------------------------------

const COLLECTION = "wa_audit";

/** Retention. Rows self-delete via a TTL index (see ensureIndexes). */
const RETENTION_DAYS = Math.min(Math.max(Number(process.env.AUDIT_RETENTION_DAYS) || 90, 1), 3650);

/**
 * The closed set of auditable actions. Keeping it a registry (rather than free
 * text at each call site) means the viewer's filter list, the labels and the
 * severity colours all stay in sync automatically.
 */
export const AUDIT_ACTIONS = {
  // — data leaving or being destroyed —
  "chat.delete": { label: "Deleted a conversation", category: "Data", severity: "critical" },
  "contacts.export": { label: "Exported contacts", category: "Data", severity: "critical" },
  "contacts.import": { label: "Imported contacts", category: "Data", severity: "warn" },
  "contact.update": { label: "Edited a contact", category: "Data", severity: "info" },
  "media.delete": { label: "Deleted media", category: "Data", severity: "warn" },
  // — messaging customers in bulk —
  "campaign.create": { label: "Started a broadcast", category: "Messaging", severity: "critical" },
  "campaign.cancel": { label: "Cancelled a broadcast", category: "Messaging", severity: "warn" },
  "scheduled.create": { label: "Scheduled a message", category: "Messaging", severity: "info" },
  // — who can do things —
  "user.create": { label: "Added a team member", category: "Team", severity: "critical" },
  "user.role": { label: "Changed a role", category: "Team", severity: "critical" },
  "user.disable": { label: "Disabled a team member", category: "Team", severity: "critical" },
  "user.delete": { label: "Removed a team member", category: "Team", severity: "critical" },
  "session.revoke": { label: "Revoked sessions", category: "Team", severity: "warn" },
  // — configuration —
  "settings.update": { label: "Changed settings", category: "Config", severity: "warn" },
  "feature.toggle": { label: "Turned a module on/off", category: "Config", severity: "warn" },
  // — commerce —
  "product.delete": { label: "Deleted a product", category: "Commerce", severity: "warn" },
  "order.update": { label: "Changed an order", category: "Commerce", severity: "info" },
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;
export type AuditSeverity = "info" | "warn" | "critical";

export type AuditEntry = {
  id: string;
  action: AuditAction;
  label: string;
  category: string;
  severity: AuditSeverity;
  actor: string; // username, or "system" for unattended ticks
  actorName: string;
  target: string; // what it happened to — a phone, a name, an id
  detail: string; // short human summary, never a secret
  ip: string;
  createdAt: string;
};

/** Last-resort scrub: even a mistaken call site must not persist a live secret. */
function redact(s: string): string {
  return String(s || "")
    .replace(/\b(EAA[A-Za-z0-9]{10,}|sk-[A-Za-z0-9]{10,}|Bearer\s+\S+)/gi, "[redacted]")
    .replace(/mongodb(\+srv)?:\/\/\S+/gi, "[redacted]")
    .slice(0, 300);
}

/**
 * Record one auditable action. Never throws — a logging failure must not take
 * down the operation it was describing.
 *
 * @param action one of AUDIT_ACTIONS
 * @param opts.target what was acted on (phone number, user name, campaign id…)
 * @param opts.detail short human summary ("142 rows", "agent → admin")
 * @param opts.actor override when there is no session (background workers)
 */
export async function logAudit(
  action: AuditAction,
  opts: { target?: string; detail?: string; actor?: string; ip?: string } = {},
): Promise<void> {
  try {
    const meta = AUDIT_ACTIONS[action];
    if (!meta) return;

    let actor = opts.actor || "";
    let actorName = opts.actor || "";
    if (!actor) {
      const me = await getSessionUser().catch(() => null);
      actor = me?.username || "system";
      actorName = me?.name || me?.username || "System";
    }

    const now = new Date();
    await (await getDb()).collection(COLLECTION).insertOne({
      action,
      category: meta.category,
      severity: meta.severity,
      actor,
      actorName,
      target: redact(opts.target || ""),
      detail: redact(opts.detail || ""),
      ip: String(opts.ip || "").slice(0, 45),
      createdAt: now.toISOString(),
      // TTL anchor — the index expires rows at this instant.
      expireAt: new Date(now.getTime() + RETENTION_DAYS * 86400_000),
    });
  } catch (err) {
    // Best-effort by design (rule 1) — but silence is the wrong failure mode for
    // an audit trail. If writes are failing, a missing entry looks identical to
    // "nobody did anything", so make it visible in the logs at least.
    logError("audit", "failed to record an auditable action", err, { action });
  }
}

export type AuditQuery = {
  category?: string;
  actor?: string;
  q?: string;
  page?: number;
  per?: number;
};

/** Paginated newest-first read for the viewer. */
export async function listAudit(
  query: AuditQuery = {},
): Promise<{ entries: AuditEntry[]; total: number }> {
  const db = await getDb();
  const filter: Record<string, unknown> = {};
  if (query.category && query.category !== "all") filter.category = query.category;
  if (query.actor && query.actor !== "all") filter.actor = query.actor;
  if (query.q) {
    const rx = {
      $regex: String(query.q)
        .slice(0, 60)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
    filter.$or = [{ target: rx }, { detail: rx }, { actorName: rx }];
  }

  const per = Math.min(Math.max(query.per || 50, 10), 200);
  const page = Math.max(query.page || 0, 0);
  const col = db.collection(COLLECTION);

  const [rows, total] = await Promise.all([
    col
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(page * per)
      .limit(per)
      .toArray(),
    col.countDocuments(filter),
  ]);

  return {
    total,
    entries: rows.map((r) => ({
      id: String(r._id),
      action: r.action as AuditAction,
      label: AUDIT_ACTIONS[r.action as AuditAction]?.label || String(r.action),
      category: (r.category as string) || "",
      severity: (r.severity as AuditSeverity) || "info",
      actor: (r.actor as string) || "",
      actorName: (r.actorName as string) || (r.actor as string) || "",
      target: (r.target as string) || "",
      detail: (r.detail as string) || "",
      ip: (r.ip as string) || "",
      createdAt: (r.createdAt as string) || "",
    })),
  };
}

/** Distinct actors, for the viewer's filter dropdown. Bounded by team size. */
export async function auditActors(): Promise<{ actor: string; name: string }[]> {
  const db = await getDb();
  const rows = await db
    .collection(COLLECTION)
    .aggregate([
      { $group: { _id: "$actor", name: { $last: "$actorName" } } },
      { $sort: { _id: 1 } },
      { $limit: 200 },
    ])
    .toArray();
  return rows.map((r) => ({ actor: String(r._id), name: (r.name as string) || String(r._id) }));
}

export const AUDIT_RETENTION_DAYS = RETENTION_DAYS;
