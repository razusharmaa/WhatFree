import { NextResponse } from "next/server";
import { isAuthed, requireRole } from "@/server/auth/session";
import {
  getProduct,
  updateProduct,
  deleteProduct,
  type ProductInput,
} from "@/server/commerce/products";
import { getBaseUrl } from "@/server/config/base-url";
import { commerceOffResponse } from "@/server/config/features";

export const dynamic = "force-dynamic";

// Single product — powers the full-page editor.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await commerceOffResponse();
  if (off) return off;
  const { id } = await ctx.params;
  const product = await getProduct(id);
  if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  return NextResponse.json({ product, baseUrl: await getBaseUrl() });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireRole("editor")))
    return NextResponse.json(
      { error: "Only editors and admins can manage products" },
      { status: 403 },
    );
  const off = await commerceOffResponse();
  if (off) return off;
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as ProductInput;
  const err = await updateProduct(id, body);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireRole("editor")))
    return NextResponse.json(
      { error: "Only editors and admins can manage products" },
      { status: 403 },
    );
  const off = await commerceOffResponse();
  if (off) return off;
  const { id } = await ctx.params;
  const err = await deleteProduct(id);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
