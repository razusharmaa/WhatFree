import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { sendPlainText } from "@/server/whatsapp/client";

// ---------------------------------------------------------------------------
// Scheduled single messages (#40) — the per-chat "send later" clock button.
// Mirrors the scheduled-campaign pattern from Service C (a due-tick piggybacked
// on a hot request path, atomic claim so nothing double-sends) but simpler:
// one message per due row, sent inline — no batching/chaining worker needed.
// ---------------------------------------------------------------------------

export type ScheduledMessage = {
  id: string;
  phone: string;
  text: string;
  scheduledAt: string;
  status: "pending" | "sent" | "failed" | "canceled";
  createdBy: string;
  createdAt: string;
  error?: string;
};

const MAX_PENDING_PER_CHAT = 20; // guard against runaway scheduling

/** Schedule a plain-text message for a future time. Returns an error string or the new row's id. */
export async function scheduleMessage(
  phone: string,
  text: string,
  scheduledAt: string,
  createdBy: string,
): Promise<string | { id: string }> {
  const body = text.trim().slice(0, 4000);
  if (!body) return "Message text is required";
  const t = Date.parse(scheduledAt);
  if (Number.isNaN(t)) return "Invalid time";
  if (t <= Date.now() + 30_000) return "Pick a time at least a minute in the future";

  const db = await getDb();
  const pending = await db.collection("wa_scheduled").countDocuments({ phone, status: "pending" });
  if (pending >= MAX_PENDING_PER_CHAT)
    return `This chat already has ${MAX_PENDING_PER_CHAT} scheduled messages waiting — cancel one first`;

  const doc = {
    phone,
    text: body,
    scheduledAt: new Date(t).toISOString(),
    status: "pending" as const,
    createdBy,
    createdAt: new Date().toISOString(),
  };
  const r = await db.collection("wa_scheduled").insertOne(doc);
  return { id: String(r.insertedId) };
}

/** Upcoming (pending) scheduled messages for one chat, soonest first. */
export async function listScheduledForChat(phone: string): Promise<ScheduledMessage[]> {
  const db = await getDb();
  const rows = await db
    .collection("wa_scheduled")
    .find({ phone, status: "pending" })
    .sort({ scheduledAt: 1 })
    .limit(MAX_PENDING_PER_CHAT)
    .toArray();
  return rows.map((r) => ({
    id: String(r._id),
    phone: r.phone,
    text: r.text,
    scheduledAt: r.scheduledAt,
    status: r.status,
    createdBy: r.createdBy,
    createdAt: r.createdAt,
  }));
}

/** Cancel a pending scheduled message. Already-sent ones can't be canceled. */
export async function cancelScheduledMessage(id: string): Promise<string | null> {
  if (!id || !ObjectId.isValid(id)) return "Invalid id";
  const db = await getDb();
  const r = await db
    .collection("wa_scheduled")
    .updateOne({ _id: new ObjectId(id), status: "pending" }, { $set: { status: "canceled" } });
  if (r.matchedCount === 0) return "Already sent or canceled";
  return null;
}

/** Send every due scheduled message (atomic claim per row — safe under concurrent ticks). */
export async function sendDueScheduledMessages(): Promise<number> {
  const db = await getDb();

  // Crash recovery: a row claimed as "sending" whose process died mid-send
  // would otherwise be stuck invisible forever (the pending list won't show
  // it, and no tick will retry it). Surface such orphans as failed.
  await db
    .collection("wa_scheduled")
    .updateMany(
      { status: "sending", claimedAt: { $lt: new Date(Date.now() - 10 * 60_000).toISOString() } },
      { $set: { status: "failed", error: "interrupted — the server stopped mid-send" } },
    )
    .catch(() => {});

  const due = await db
    .collection("wa_scheduled")
    .find({ status: "pending", scheduledAt: { $lte: new Date().toISOString() } })
    .limit(20)
    .toArray();

  let sent = 0;
  for (const row of due) {
    const claim = await db
      .collection("wa_scheduled")
      .updateOne(
        { _id: row._id, status: "pending" },
        { $set: { status: "sending", claimedAt: new Date().toISOString() } },
      );
    if (claim.modifiedCount === 0) continue; // another tick already grabbed it

    // The contact may have been blocked between scheduling and firing —
    // honour that instead of messaging someone the team explicitly blocked.
    const settings = await db
      .collection("wa_settings")
      .findOne({ phone: row.phone }, { projection: { blocked: 1 } });
    if (settings?.blocked) {
      await db
        .collection("wa_scheduled")
        .updateOne(
          { _id: row._id },
          { $set: { status: "failed", error: "not sent — contact is blocked" } },
        );
      sent++;
      continue;
    }

    const r = await sendPlainText(row.phone, row.text);
    await db.collection("wa_scheduled").updateOne(
      { _id: row._id },
      {
        $set: {
          status: r.ok ? "sent" : "failed",
          ...(r.ok ? {} : { error: r.error.slice(0, 300) }),
        },
      },
    );
    if (r.ok) {
      await db.collection("wachats").insertOne({
        phone: row.phone,
        name: "",
        direction: "out",
        by: "admin",
        type: "text",
        mediaId: "",
        text: row.text,
        wamid: r.wamid,
        status: "sent",
        statusRank: 1,
        createdAt: new Date().toISOString(),
      });
    }
    sent++;
  }
  return sent;
}

/** Cheap fire-and-forget due-check, at most once per 30s per server process — mirrors campaigns' tick. */
let lastTick = 0;
export function tickDueScheduledMessages(): void {
  if (Date.now() - lastTick < 30_000) return;
  lastTick = Date.now();
  sendDueScheduledMessages().catch(() => {});
}
