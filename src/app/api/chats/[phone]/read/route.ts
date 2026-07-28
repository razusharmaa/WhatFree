import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";

// Marks a conversation as read (unread badge resets).
export async function POST(_req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const db = await getDb();
  await db
    .collection("wa_reads")
    .updateOne(
      { phone },
      { $set: { phone, lastReadAt: new Date().toISOString() } },
      { upsert: true },
    );
  return NextResponse.json({ ok: true });
}
