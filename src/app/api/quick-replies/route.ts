import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { isAuthed, requireRole } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  const items = await db
    .collection("wa_quickreplies")
    .find({})
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();
  return NextResponse.json({ items: items.map((i) => ({ id: String(i._id), text: i.text })) });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const { text } = (await req.json()) as { text?: string };
  if (!text?.trim()) return NextResponse.json({ error: "text required" }, { status: 400 });
  const db = await getDb();
  const r = await db
    .collection("wa_quickreplies")
    .insertOne({ text: text.trim().slice(0, 1000), createdAt: new Date().toISOString() });
  return NextResponse.json({ ok: true, id: String(r.insertedId) });
}

export async function DELETE(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const db = await getDb();
  await db.collection("wa_quickreplies").deleteOne({ _id: new ObjectId(id) });
  return NextResponse.json({ ok: true });
}
