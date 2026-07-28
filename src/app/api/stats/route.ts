import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// "Last 7 days performance" — like the WhatsApp Business Tools screen.
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();

  // Private team notes (type "note") are internal — never counted as messages.
  const [byDir, activeChats, perDay] = await Promise.all([
    db
      .collection("wachats")
      .aggregate([
        { $match: { createdAt: { $gte: since }, type: { $ne: "note" } } },
        { $group: { _id: { direction: "$direction", by: "$by" }, n: { $sum: 1 } } },
      ])
      .toArray(),
    // Count of distinct chatters — as an aggregation, not distinct(). distinct()
    // builds an array of every phone and fails outright once that array passes
    // the 16MB BSON limit; we only ever needed the number.
    db
      .collection("wachats")
      .aggregate([
        { $match: { createdAt: { $gte: since }, direction: "in" } },
        { $group: { _id: "$phone" } },
        { $count: "n" },
      ])
      .toArray(),
    db
      .collection("wachats")
      .aggregate([
        { $match: { createdAt: { $gte: since }, type: { $ne: "note" } } },
        { $group: { _id: { $substr: ["$createdAt", 0, 10] }, n: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
  ]);

  let received = 0,
    botSent = 0,
    adminSent = 0;
  for (const g of byDir) {
    if (g._id.direction === "in") received += g.n;
    else if (g._id.by === "admin") adminSent += g.n;
    else botSent += g.n;
  }

  return NextResponse.json({
    days: 7,
    conversations: (activeChats[0]?.n as number) || 0,
    received,
    botSent,
    adminSent,
    perDay: perDay.map((d) => ({ day: d._id, messages: d.n })),
  });
}
