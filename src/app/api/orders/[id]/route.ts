import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { getOrder, updateOrder, type OrderStatus } from "@/server/commerce/orders";
import { commerceOffResponse } from "@/server/config/features";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await commerceOffResponse();
  if (off) return off;
  const { id } = await ctx.params;
  const order = await getOrder(id);
  if (!order) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ order });
}

// Status / paid / note updates. Status changes message the customer (#45)
// unless notify:false is passed.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await commerceOffResponse();
  if (off) return off;
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as {
    status?: OrderStatus;
    paid?: boolean;
    note?: string;
    notify?: boolean;
  };
  const result = await updateOrder(id, { ...body, by: user.username });
  if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true, order: result });
}
