import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// GET block state.
export async function GET(_req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const db = await getDb();
  const s = await db.collection("wa_settings").findOne({ phone });
  return NextResponse.json({ blocked: s?.blocked === true });
}

// POST { blocked } to block/unblock a number (bot ignores blocked numbers).
export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const { blocked } = (await req.json()) as { blocked?: boolean };
  const db = await getDb();
  await db
    .collection("wa_settings")
    .updateOne(
      { phone },
      { $set: { phone, blocked: !!blocked, updatedAt: new Date().toISOString() } },
      { upsert: true },
    );
  return NextResponse.json({ ok: true, blocked: !!blocked });
}
