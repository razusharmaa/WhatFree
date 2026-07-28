import { getDb } from "@/server/db/mongo";

// ---------------------------------------------------------------------------
// Per-chat rollup — the fix for the sidebar's scaling problem.
//
// The chat list used to be built by aggregating the ENTIRE `wachats` collection
// on every poll: $sort the whole thing, $group by phone, $push every name and
// every inbound timestamp. That is O(total messages) on the hottest, most
// frequently polled endpoint in the app. Measured: 649ms at 20k messages,
// 3.06s at 100k — and it only goes one way.
//
// Now one summary doc per conversation is maintained incrementally, and the
// sidebar reads O(conversations) instead. A watermark tracks how far the
// rollup has been built; each refresh only looks at messages newer than that,
// which in steady state is a handful.
//
// Recomputation per touched chat is a full REPLACE from indexed queries, not an
// increment, so it is idempotent: concurrent refreshes, retries or a crashed
// mid-run can never leave counts drifting.
// ---------------------------------------------------------------------------

const ROLLUP = "wa_chat_rollup";
const WATERMARK_ID = "chatRollup";
/** Enough for an unread badge; anything past this displays as "50+". */
const MAX_IN_TIMES = 50;
/** Safety valve for the first build on a large existing database. */
const MAX_PHONES_PER_REFRESH = 3000;

export type ChatRollup = {
  _id: string; // phone
  lastAt: string;
  firstAt: string;
  lastText: string;
  lastBy: string;
  name: string;
  count: number;
  inTimes: string[];
};

const NOT_NOTE = { type: { $ne: "note" } };

async function getWatermark(): Promise<string> {
  const db = await getDb();
  const d = await db.collection("wa_config").findOne({ _id: WATERMARK_ID as never });
  return (d?.builtTo as string) || "";
}

/** Recompute one conversation's summary from indexed queries. Idempotent. */
export async function rebuildChat(phone: string): Promise<void> {
  const db = await getDb();
  const chats = db.collection("wachats");

  const [last, first, count, inbound] = await Promise.all([
    chats
      .find({ phone, ...NOT_NOTE }, { projection: { text: 1, createdAt: 1, by: 1 } })
      .sort({ createdAt: -1 })
      .limit(1)
      .toArray(),
    chats
      .find({ phone, ...NOT_NOTE }, { projection: { createdAt: 1 } })
      .sort({ createdAt: 1 })
      .limit(1)
      .toArray(),
    chats.countDocuments({ phone, ...NOT_NOTE }),
    chats
      .find({ phone, direction: "in", ...NOT_NOTE }, { projection: { createdAt: 1, name: 1 } })
      .sort({ createdAt: -1 })
      .limit(MAX_IN_TIMES)
      .toArray(),
  ]);

  if (!last[0]) {
    await db.collection(ROLLUP).deleteOne({ _id: phone as never });
    return;
  }

  await db.collection(ROLLUP).updateOne(
    { _id: phone as never },
    {
      $set: {
        lastAt: (last[0].createdAt as string) || "",
        firstAt: (first[0]?.createdAt as string) || (last[0].createdAt as string) || "",
        lastText: (last[0].text as string) || "",
        lastBy: (last[0].by as string) || "",
        // The customer's profile name only rides on inbound messages.
        name: (inbound.find((m) => m.name)?.name as string) || "",
        count,
        inTimes: inbound.map((m) => m.createdAt as string),
      },
    },
    { upsert: true },
  );
}

/**
 * Bring the rollup up to date. Cheap in steady state; the first call on an
 * existing database does the one-off backfill.
 */
export async function refreshChatRollup(): Promise<{ touched: number; backfill: boolean }> {
  const db = await getDb();
  const chats = db.collection("wachats");

  const watermark = await getWatermark();
  // Freeze the upper bound BEFORE scanning, so a message arriving mid-refresh
  // is picked up next time instead of being skipped.
  const newest = await chats
    .find({}, { projection: { createdAt: 1 } })
    .sort({ createdAt: -1 })
    .limit(1)
    .toArray();
  const upTo = (newest[0]?.createdAt as string) || "";
  if (!upTo || upTo === watermark) return { touched: 0, backfill: false };

  // First build on an existing database: doing 3 queries per conversation
  // would be thousands of sequential round trips (measured: 4 minutes at 2k
  // contacts). Build the whole thing in ONE server-side pass instead.
  if (!watermark) {
    await backfillAll(upTo);
    return { touched: -1, backfill: true };
  }

  const touched = await chats
    .aggregate([
      { $match: { createdAt: { $gt: watermark, $lte: upTo }, ...NOT_NOTE } },
      { $group: { _id: "$phone" } },
      { $limit: MAX_PHONES_PER_REFRESH },
    ])
    .toArray();

  // Steady state touches a handful of chats; a small pool keeps a burst from
  // turning into a long serial chain without hammering the connection.
  const POOL = 10;
  for (let i = 0; i < touched.length; i += POOL) {
    await Promise.all(touched.slice(i, i + POOL).map((t) => rebuildChat(String(t._id))));
  }

  // Only advance when the whole slice was drained — otherwise the leftovers
  // would be skipped forever.
  if (touched.length < MAX_PHONES_PER_REFRESH) {
    await db
      .collection("wa_config")
      .updateOne(
        { _id: WATERMARK_ID as never },
        { $set: { builtTo: upTo, updatedAt: new Date().toISOString() } },
        { upsert: true },
      );
  }
  return { touched: touched.length, backfill: watermark === "" };
}

/**
 * One-shot build of every conversation's summary, entirely inside MongoDB via
 * $merge — no per-chat round trips. Used only for the initial backfill;
 * `allowDiskUse` lets the group stage spill rather than fail on a big archive.
 */
async function backfillAll(upTo: string): Promise<void> {
  const db = await getDb();
  await db
    .collection("wachats")
    .aggregate(
      [
        { $match: NOT_NOTE },
        { $sort: { createdAt: 1 } },
        {
          $group: {
            _id: "$phone",
            lastText: { $last: "$text" },
            lastAt: { $last: "$createdAt" },
            firstAt: { $first: "$createdAt" },
            lastBy: { $last: "$by" },
            count: { $sum: 1 },
            names: { $push: "$name" },
            inTimes: { $push: { $cond: [{ $eq: ["$direction", "in"] }, "$createdAt", null] } },
          },
        },
        {
          $project: {
            lastText: 1,
            lastAt: 1,
            firstAt: 1,
            lastBy: 1,
            count: 1,
            // last non-empty profile name (outbound rows store an empty name)
            name: {
              $ifNull: [
                { $last: { $filter: { input: "$names", cond: { $ne: ["$$this", ""] } } } },
                "",
              ],
            },
            inTimes: {
              $slice: [
                { $filter: { input: "$inTimes", cond: { $ne: ["$$this", null] } } },
                -MAX_IN_TIMES,
              ],
            },
          },
        },
        { $merge: { into: ROLLUP, whenMatched: "replace", whenNotMatched: "insert" } },
      ],
      { allowDiskUse: true },
    )
    .toArray();

  await db
    .collection("wa_config")
    .updateOne(
      { _id: WATERMARK_ID as never },
      { $set: { builtTo: upTo, updatedAt: new Date().toISOString() } },
      { upsert: true },
    );
}

/** The sidebar's read: newest conversations first, straight off the rollup. */
export async function listChatRollups(limit = 200): Promise<ChatRollup[]> {
  const db = await getDb();
  const rows = await db.collection(ROLLUP).find({}).sort({ lastAt: -1 }).limit(limit).toArray();
  return rows as unknown as ChatRollup[];
}

/** Activity map for the contacts list — same data, no second aggregation. */
export async function rollupActivity(): Promise<
  Map<string, { lastAt: string; messages: number; name: string }>
> {
  const db = await getDb();
  const rows = await db
    .collection(ROLLUP)
    .find({}, { projection: { lastAt: 1, count: 1, name: 1 } })
    .toArray();
  return new Map(
    rows.map((r) => [
      String(r._id),
      {
        lastAt: (r.lastAt as string) || "",
        messages: (r.count as number) || 0,
        name: (r.name as string) || "",
      },
    ]),
  );
}

/**
 * Every phone that has ever sent us a message — the "all contacts" campaign
 * audience. Reads the rollup (one row per conversation) instead of
 * `wachats.distinct("phone")`, which full-scans the messages AND materialises
 * every phone into a single BSON array capped at 16MB: past roughly half a
 * million conversations that call stops working entirely.
 *
 * A chat has inbound iff `inTimes` is non-empty (outbound-only chats store []).
 */
export async function phonesWithInbound(limit: number): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .collection(ROLLUP)
    .find({ "inTimes.0": { $exists: true } }, { projection: { _id: 1 } })
    .sort({ lastAt: -1 })
    .limit(limit)
    .toArray();
  return rows.map((r) => String(r._id));
}

/** Which of these specific phones already have a conversation. Bounded by the input. */
export async function knownChatPhones(phones: string[]): Promise<Set<string>> {
  if (phones.length === 0) return new Set();
  const db = await getDb();
  const rows = await db
    .collection(ROLLUP)
    .find({ _id: { $in: phones as never[] } }, { projection: { _id: 1 } })
    .toArray();
  return new Set(rows.map((r) => String(r._id)));
}

/** Called after a chat is deleted so the sidebar doesn't keep a ghost row. */
export async function dropChatRollup(phone: string): Promise<void> {
  const db = await getDb();
  await db.collection(ROLLUP).deleteOne({ _id: phone as never });
}

/**
 * Remove a summary whose conversation no longer has any messages.
 *
 * The rollup is normally pruned by the app's own delete endpoint. If messages
 * disappear some OTHER way — a manual database edit, a maintenance script, a
 * restored backup — the summary survives and the sidebar lists a conversation
 * that opens empty, forever, because a watermarked refresh only ever looks at
 * messages NEWER than the last build and so cannot notice a deletion.
 *
 * Verifies emptiness itself rather than trusting the caller, so it is safe to
 * call from anywhere. Notes count as messages here: a chat holding only
 * internal notes is not empty, even though notes are excluded from the rollup.
 *
 * @returns true when a stale row was removed.
 */
export async function healIfEmpty(phone: string): Promise<boolean> {
  const db = await getDb();
  const any = await db.collection("wachats").countDocuments({ phone }, { limit: 1 });
  if (any > 0) return false;
  const r = await db.collection(ROLLUP).deleteOne({ _id: phone as never });
  return r.deletedCount > 0;
}
