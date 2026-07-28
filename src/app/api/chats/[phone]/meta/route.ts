import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { metaOf, updateConversationMeta } from "@/server/inbox/conversation";

// Per-contact settings: display name + mute, and the team-workflow state
// (assignment, status, snooze) validated centrally in server/inbox/conversation.
export async function GET(_req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const db = await getDb();
  const s = await db.collection("wa_settings").findOne({ phone });
  const meta = metaOf(s);
  return NextResponse.json({
    customName: s?.customName || "",
    muted: !!s?.muted,
    assignedTo: meta.assignedTo,
    status: meta.status,
    snoozeUntil: meta.snoozeUntil,
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as {
    customName?: string;
    muted?: boolean;
    assignedTo?: string;
    status?: string;
    snoozeUntil?: string;
  };

  // Simple display fields — validated inline.
  const set: Record<string, unknown> = {};
  if (typeof body.customName === "string") set.customName = body.customName.trim().slice(0, 60);
  if (typeof body.muted === "boolean") set.muted = body.muted;

  // Workflow fields — validated by the conversation layer (user exists, valid
  // status, parseable snooze) so every caller shares the same rules.
  const hasWorkflow =
    body.assignedTo !== undefined || body.status !== undefined || body.snoozeUntil !== undefined;
  if (hasWorkflow) {
    const err = await updateConversationMeta(phone, {
      assignedTo: body.assignedTo,
      status: body.status,
      snoozeUntil: body.snoozeUntil,
    });
    if (err) return NextResponse.json({ error: err }, { status: 400 });
  }

  if (Object.keys(set).length > 0) {
    const db = await getDb();
    await db
      .collection("wa_settings")
      .updateOne({ phone }, { $set: { phone, ...set } }, { upsert: true });
  } else if (!hasWorkflow) {
    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
