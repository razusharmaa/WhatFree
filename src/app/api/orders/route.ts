import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { listOrders, createOrder, type OrderItem } from "@/server/commerce/orders";
import { commerceOffResponse } from "@/server/config/features";

export const dynamic = "force-dynamic";

// Orders (#44): the whole team works orders — list/create for any signed-in user.
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await commerceOffResponse();
  if (off) return off;
  const sp = new URL(req.url).searchParams;
  const result = await listOrders({
    status: sp.get("status") || "",
    q: sp.get("q") || "",
    page: parseInt(sp.get("page") || "0", 10) || 0,
    per: parseInt(sp.get("per") || "30", 10) || 30,
  });
  return NextResponse.json(result);
}

// Manual order creation (agent picks products for a customer).
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await commerceOffResponse();
  if (off) return off;
  const body = (await req.json().catch(() => ({}))) as {
    phone?: string;
    items?: OrderItem[];
    notify?: boolean;
  };
  const result = await createOrder({
    phone: String(body.phone || ""),
    items: Array.isArray(body.items) ? body.items : [],
    source: "manual",
    by: user.username,
    notify: body.notify !== false,
  });
  if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true, order: result });
}
