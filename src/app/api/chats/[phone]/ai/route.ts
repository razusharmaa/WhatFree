import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// GET current AI state for a number (default: on).
export async function GET(_req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const db = await getDb();
  const s = await db.collection("wa_settings").findOne({ phone });
  return NextResponse.json({ aiEnabled: s?.aiEnabled !== false });
}

// POST { aiEnabled } to turn the bot on/off for this number.
export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const { aiEnabled } = (await req.json()) as { aiEnabled?: boolean };
  const db = await getDb();
  await db
    .collection("wa_settings")
    .updateOne(
      { phone },
      { $set: { phone, aiEnabled: !!aiEnabled, updatedAt: new Date().toISOString() } },
      { upsert: true },
    );
  return NextResponse.json({ ok: true, aiEnabled: !!aiEnabled });
}
