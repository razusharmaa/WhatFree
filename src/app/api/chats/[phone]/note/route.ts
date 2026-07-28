import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// Private team notes (#4): internal comments that live in the conversation
// timeline but are NEVER sent to WhatsApp. They are plain `wachats` rows with
// `type: "note"` — every send path targets Meta explicitly, so a note can't
// leak; the chat-list aggregation and AI pipeline exclude the type.
export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { phone } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { text?: string };
  const text = String(body.text || "")
    .trim()
    .slice(0, 2000);
  if (!text) return NextResponse.json({ error: "Note is empty" }, { status: 400 });

  const db = await getDb();
  const doc = {
    phone,
    name: "",
    direction: "out" as const,
    by: "admin" as const,
    type: "note" as const,
    author: user.name || user.username, // shown on the yellow note bubble
    mediaId: "",
    text,
    wamid: "",
    createdAt: new Date().toISOString(),
  };
  const r = await db.collection("wachats").insertOne(doc);
  return NextResponse.json({ ok: true, id: String(r.insertedId), createdAt: doc.createdAt });
}
