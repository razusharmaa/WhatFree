import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import { growthOffResponse } from "@/server/config/features";
import { updateLink, deleteLink, type LinkInput } from "@/server/growth/links";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can manage links" },
      { status: 403 },
    );
  }
  const off = await growthOffResponse();
  if (off) return off;
  const { id } = await ctx.params;
  const err = await updateLink(id, (await req.json().catch(() => ({}))) as LinkInput);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can manage links" },
      { status: 403 },
    );
  }
  const off = await growthOffResponse();
  if (off) return off;
  const { id } = await ctx.params;
  const err = await deleteLink(id);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
