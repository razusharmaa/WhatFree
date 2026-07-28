import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// Message search over the FULL history in MongoDB (regex, case-insensitive) —
// never limited to what the client has loaded. Paginated: `page` (0-based)
// walks deeper into matches; `total` lets the client show "n of N" and know
// when to pull the next page.
export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim();
  const phone = (url.searchParams.get("phone") || "").trim(); // optional: search within one chat
  const page = Math.max(parseInt(url.searchParams.get("page") || "0", 10) || 0, 0);
  if (q.length < 2) return NextResponse.json({ hits: [], total: 0 });

  const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const db = await getDb();
  const filter = { text: { $regex: safe, $options: "i" }, ...(phone ? { phone } : {}) };
  const limit = phone ? 50 : 20;

  const [hits, total] = await Promise.all([
    db
      .collection("wachats")
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(page * limit)
      .limit(limit)
      .project({ phone: 1, name: 1, text: 1, createdAt: 1, by: 1 })
      .toArray(),
    db.collection("wachats").countDocuments(filter),
  ]);

  return NextResponse.json({
    total,
    hits: hits.map((h) => ({
      id: String(h._id), // lets in-chat search jump straight to the message
      phone: h.phone,
      name: h.name || "",
      text: h.text,
      createdAt: h.createdAt,
      by: h.by,
    })),
  });
}
