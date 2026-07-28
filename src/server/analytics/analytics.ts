import { getDb } from "@/server/db/mongo";
import { getAppConfig } from "@/server/config/app-config";
import { localParts } from "@/server/booking/time";

// ---------------------------------------------------------------------------
// Analytics (#55 + #57).
//
// Everything here is derived from `wachats`, which already carries direction,
// author and timestamp — no separate event stream to keep in sync (and nothing
// to backfill). Private notes are excluded everywhere: they're internal, so
// counting them would inflate "messages sent" and poison response times.
//
// Response times are computed by WALKING the messages rather than in an
// aggregation pipeline: "first reply to a customer" is a sequence question
// (inbound → next human outbound), which Mongo can express only awkwardly. The
// window is capped so this stays predictable on a big database.
// ---------------------------------------------------------------------------

/**
 * Only the response-time walk pulls real documents; every count is grouped
 * server-side. A median is stable long before 40k samples, and the transfer was
 * the dominant cost of this endpoint — so the scan is deliberately modest and,
 * critically, BOUNDED: the dashboard cannot get slower as the archive grows.
 */
const MAX_SCAN = 12_000;
const NOT_NOTE = { type: { $ne: "note" } };

export type Kpis = {
  conversations: number; // distinct customers who wrote in
  newContacts: number; // first ever inbound in the window
  received: number;
  sent: number;
  botSent: number;
  humanSent: number;
  medianFirstResponseMin: number | null;
  replyRate: number; // % of inbound conversations that got a human reply
};

export type DayPoint = { day: string; received: number; sent: number };
export type HourPoint = { hour: number; messages: number };
export type AgentRow = {
  agent: string;
  replies: number;
  conversations: number;
  medianFirstResponseMin: number | null;
  resolved: number;
};

type Msg = { phone: string; direction: string; by?: string; author?: string; createdAt: string };

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round(((s[mid - 1] + s[mid]) / 2) * 10) / 10;
};

/** Pull the window once; every downstream metric reuses it. */
async function loadWindow(days: number): Promise<Msg[]> {
  const db = await getDb();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  // Sort on {phone:1, createdAt:-1} — the EXISTING index. Asking for
  // {phone:1, createdAt:1} matches no index, so Mongo sorts in memory and can
  // blow the 32MB sort limit on a big window. Reversing afterwards gives
  // ascending time within each phone, which is all the walk needs (it resets
  // its state whenever the phone changes, so phone order is irrelevant).
  const rows = await db
    .collection("wachats")
    .find(
      { createdAt: { $gte: since }, ...NOT_NOTE },
      { projection: { phone: 1, direction: 1, by: 1, author: 1, createdAt: 1, _id: 0 } },
    )
    .sort({ phone: 1, createdAt: -1 })
    .limit(MAX_SCAN)
    .toArray();
  return (rows as unknown as Msg[]).reverse();
}

/** A reply written by a person, not the bot/automation. */
const isHuman = (m: Msg) => m.direction === "out" && m.by === "admin";

/**
 * First-response gaps per conversation: for each inbound that arrives with no
 * pending question, the wait until a human answers. Returns minutes.
 */
function firstResponseGaps(msgs: Msg[]): { gaps: number[]; byAgent: Map<string, number[]> } {
  const gaps: number[] = [];
  const byAgent = new Map<string, number[]>();
  let phone = "";
  let waitingSince = 0;

  for (const m of msgs) {
    if (m.phone !== phone) {
      phone = m.phone;
      waitingSince = 0;
    }
    const t = new Date(m.createdAt).getTime();
    if (!Number.isFinite(t)) continue;

    if (m.direction === "in") {
      if (!waitingSince) waitingSince = t; // start the clock on the first unanswered message
    } else if (isHuman(m) && waitingSince) {
      const mins = Math.round(((t - waitingSince) / 60_000) * 10) / 10;
      if (mins >= 0 && mins <= 60 * 24 * 7) {
        // ignore absurd gaps (imports, backfills)
        gaps.push(mins);
        const who = m.author || "unassigned";
        if (!byAgent.has(who)) byAgent.set(who, []);
        byAgent.get(who)!.push(mins);
      }
      waitingSince = 0;
    }
  }
  return { gaps, byAgent };
}

export async function overview(days: number): Promise<{
  kpis: Kpis;
  daily: DayPoint[];
  hourly: HourPoint[];
  truncated: boolean;
}> {
  const db = await getDb();
  const tz = (await getAppConfig()).timezone || "UTC";
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const match = { createdAt: { $gte: since }, ...NOT_NOTE };

  // Counts, the daily series and the hourly histogram are all pure grouping —
  // done INSIDE Mongo. Pulling tens of thousands of documents over the wire
  // just to tally them was the bulk of this endpoint's cost (4.9s at 100k).
  // Only the response-time walk needs real documents.
  // $facet so all three roll-ups share ONE pass over the window. Run as three
  // separate aggregations this scanned the same documents three times.
  const [faceted, msgs] = await Promise.all([
    db
      .collection("wachats")
      .aggregate(
        [
          { $match: match },
          {
            $facet: {
              // Bucket on the raw ISO string, NOT $toDate/$dateToString: createdAt
              // is stored as a string, so those force a parse per document and
              // measured 3.7s vs 0.57s for the substring at 100k. The UTC buckets
              // are shifted into the business timezone in JS below — at most
              // days×24 conversions, which is nothing.
              buckets: [
                {
                  $group: {
                    _id: {
                      d: { $substrBytes: ["$createdAt", 0, 10] },
                      h: { $substrBytes: ["$createdAt", 11, 2] },
                      direction: "$direction",
                      by: "$by",
                    },
                    n: { $sum: 1 },
                  },
                },
              ],
              inPhones: [
                { $match: { direction: "in" } },
                { $group: { _id: "$phone" } },
                { $count: "n" },
              ],
              replyPhones: [
                { $match: { direction: "out", by: "admin" } },
                { $group: { _id: "$phone" } },
                { $count: "n" },
              ],
            },
          },
        ],
        { allowDiskUse: true },
      )
      .toArray(),
    loadWindow(days),
  ]);

  const facet = (faceted[0] || {}) as {
    buckets?: { _id: { d: string; h: string; direction: string; by?: string }; n: number }[];
    inPhones?: { n: number }[];
    replyPhones?: { n: number }[];
  };
  const buckets = facet.buckets || [];
  const inPhones = facet.inPhones || [];
  const replyPhones = facet.replyPhones || [];

  let received = 0,
    botSent = 0,
    humanSent = 0;
  const dayMap = new Map<string, DayPoint>();
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, messages: 0 }));

  // Convert each UTC (day, hour) bucket into the business timezone once.
  const localOf = new Map<string, { day: string; hour: number }>();
  for (const b of buckets) {
    const id = b._id;
    const key = `${id.d}T${id.h}`;
    if (!localOf.has(key)) {
      const p = localParts(Date.parse(`${id.d}T${id.h}:00:00Z`), tz);
      localOf.set(key, {
        day: `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`,
        hour: p.hour,
      });
    }
    const local = localOf.get(key)!;
    const n = b.n;
    const point = dayMap.get(local.day) || { day: local.day, received: 0, sent: 0 };
    if (id.direction === "in") {
      received += n;
      point.received += n;
      hours[local.hour].messages += n; // when customers actually write — staffing signal
    } else {
      point.sent += n;
      if (id.by === "admin") humanSent += n;
      else botSent += n;
    }
    dayMap.set(local.day, point);
  }

  const inboundCount = (inPhones[0]?.n as number) || 0;
  const repliedCount = (replyPhones[0]?.n as number) || 0;

  // "New" = first ever message falls inside the window. Read from the per-chat
  // rollup: a distinct() over the whole message collection is a full scan and
  // returns one giant array bounded by the 16MB BSON limit.
  const newContacts = await db
    .collection("wa_chat_rollup")
    .countDocuments({ firstAt: { $gte: since } });

  const { gaps } = firstResponseGaps(msgs);

  // Fill gaps so the chart has a continuous axis, not just days with traffic.
  const daily: DayPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const p = localParts(Date.now() - i * 86_400_000, tz);
    const key = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    daily.push(dayMap.get(key) || { day: key, received: 0, sent: 0 });
  }

  return {
    kpis: {
      conversations: inboundCount,
      newContacts,
      received,
      sent: botSent + humanSent,
      botSent,
      humanSent,
      medianFirstResponseMin: median(gaps),
      // Capped at 100: a customer can be replied to without having written in
      // this exact window, which would otherwise read as >100%.
      replyRate: inboundCount ? Math.min(100, Math.round((repliedCount / inboundCount) * 100)) : 0,
    },
    daily,
    hourly: hours,
    truncated: msgs.length >= MAX_SCAN,
  };
}

/** Per-agent workload and responsiveness (#57). */
export async function agentPerformance(days: number): Promise<AgentRow[]> {
  const db = await getDb();
  const msgs = await loadWindow(days);
  const { byAgent } = firstResponseGaps(msgs);

  const replies = new Map<string, number>();
  const convos = new Map<string, Set<string>>();
  for (const m of msgs) {
    if (!isHuman(m)) continue;
    const who = m.author || "unassigned";
    replies.set(who, (replies.get(who) || 0) + 1);
    if (!convos.has(who)) convos.set(who, new Set());
    convos.get(who)!.add(m.phone);
  }

  // Resolutions are tracked on the conversation record, not the message stream.
  const resolvedRows = await db
    .collection("wa_settings")
    .aggregate([
      { $match: { status: "resolved", assignedTo: { $nin: ["", null] } } },
      { $group: { _id: "$assignedTo", n: { $sum: 1 } } },
    ])
    .toArray();
  const resolved = new Map(resolvedRows.map((r) => [String(r._id), r.n as number]));

  const agents = new Set([...replies.keys(), ...resolved.keys()]);
  return [...agents]
    .map((agent) => ({
      agent,
      replies: replies.get(agent) || 0,
      conversations: convos.get(agent)?.size || 0,
      medianFirstResponseMin: median(byAgent.get(agent) || []),
      resolved: resolved.get(agent) || 0,
    }))
    .sort((a, b) => b.replies - a.replies)
    .slice(0, 25);
}

export type CampaignRow = {
  id: string;
  name: string;
  createdAt: string;
  total: number;
  delivered: number;
  read: number;
  failed: number;
  deliveredPct: number;
  readPct: number;
};

/** Delivery performance of recent broadcasts (#56). */
export async function campaignAnalytics(limit = 8): Promise<CampaignRow[]> {
  const db = await getDb();
  const camps = await db
    .collection("wa_campaigns")
    .find({}, { projection: { name: 1, createdAt: 1 } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
  if (camps.length === 0) return [];

  const ids = camps.map((c) => String(c._id));
  const counts = await db
    .collection("wa_campaign_msgs")
    .aggregate([
      { $match: { campaignId: { $in: ids } } },
      { $group: { _id: { campaignId: "$campaignId", status: "$status" }, n: { $sum: 1 } } },
    ])
    .toArray();

  const per = new Map<string, Record<string, number>>();
  for (const c of counts) {
    const id = (c._id as { campaignId: string }).campaignId;
    const status = (c._id as { status: string }).status || "pending";
    const entry = per.get(id) || {};
    entry[status] = (entry[status] || 0) + (c.n as number);
    per.set(id, entry);
  }

  return camps.map((c) => {
    const s = per.get(String(c._id)) || {};
    const delivered = (s.delivered || 0) + (s.read || 0); // read implies delivered
    const total = Object.values(s).reduce((a, b) => a + b, 0);
    return {
      id: String(c._id),
      name: (c.name as string) || "Untitled",
      createdAt: (c.createdAt as string) || "",
      total,
      delivered,
      read: s.read || 0,
      failed: s.failed || 0,
      deliveredPct: total ? Math.round((delivered / total) * 100) : 0,
      readPct: total ? Math.round(((s.read || 0) / total) * 100) : 0,
    };
  });
}
