import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { updateLabel, deleteLabel } from "@/server/inbox/labels";

export const dynamic = "force-dynamic";

// Rename/recolor or delete one label. Owners manage their private labels;
// editors/admins manage public ones (enforced in the server module).
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { name?: string; color?: string };
  const err = await updateLabel(user, id, body);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const err = await deleteLabel(user, id);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
