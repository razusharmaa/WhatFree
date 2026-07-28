import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import { formsOffResponse } from "@/server/config/features";
import { updateForm, deleteForm, type FormInput } from "@/server/forms/forms";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can manage forms" },
      { status: 403 },
    );
  }
  const off = await formsOffResponse();
  if (off) return off;
  const { id } = await ctx.params;
  const err = await updateForm(id, (await req.json().catch(() => ({}))) as FormInput);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can manage forms" },
      { status: 403 },
    );
  }
  const off = await formsOffResponse();
  if (off) return off;
  const { id } = await ctx.params;
  const err = await deleteForm(id);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
