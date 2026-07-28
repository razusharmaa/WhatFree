import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { getWaCreds } from "@/server/whatsapp/client";
import { getProduct, displayPrice } from "@/server/commerce/products";
import { buildProductMessage } from "@/server/commerce/product-message";
import { getBaseUrl } from "@/server/config/base-url";
import { commerceOffResponse } from "@/server/config/features";
import { limitOr429 } from "@/server/security/rate-limit";

// Send a product into a chat (#43) as an interactive card: image header,
// name/price/description body, and "🛒 Order now" + "More info" buttons whose
// ids carry the product id — tapping them drives the order flow in the webhook.
// No Meta Commerce Manager catalog needed.
export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await commerceOffResponse();
  if (off) return off;
  const limited = await limitOr429(req, "send", 40, 60_000);
  if (limited) return limited;

  const { phone } = await ctx.params;
  if (phone.replace(/[^\d]/g, "").length < 8)
    return NextResponse.json({ error: "invalid number" }, { status: 400 });
  const { productId } = (await req.json().catch(() => ({}))) as { productId?: string };
  const product = await getProduct(String(productId || ""));
  if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  if (!product.active)
    return NextResponse.json(
      { error: "That product is inactive — activate it first" },
      { status: 400 },
    );

  const { token, graphUrl } = await getWaCreds();
  const baseUrl = await getBaseUrl(); // the card carries the public product link
  const waRes = await fetch(graphUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(buildProductMessage(phone, product, baseUrl)),
  });
  const data = await waRes.json().catch(() => ({}));
  if (!waRes.ok) {
    const code = data?.error?.code;
    const friendly =
      code === 131047
        ? "Cannot send: WhatsApp's 24-hour window closed (the customer must message first)."
        : data?.error?.message || "Send failed";
    return NextResponse.json({ error: friendly }, { status: 502 });
  }

  // Log with image + buttons so the bubble renders as the customer sees it.
  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone,
    name: "",
    direction: "out",
    by: "admin",
    type: product.imageUrl ? "image" : "text",
    imageUrl: product.imageUrl,
    mediaId: "",
    buttons: [product.options.length ? "🛒 Choose & order" : "🛒 Order now", "More info"],
    text: `${product.name} — ${displayPrice(product)}`,
    wamid: data?.messages?.[0]?.id || "",
    status: "sent",
    statusRank: 1,
    createdAt: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true });
}
