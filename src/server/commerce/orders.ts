import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { sendPlainText } from "@/server/whatsapp/client";
import {
  formatPrice,
  getProduct,
  findVariant,
  hasOptions,
  isSellable,
  priceOf,
  reserveStock,
  releaseStock,
} from "@/server/commerce/products";

// ---------------------------------------------------------------------------
// Orders (#44 + #45) — the commerce backbone.
//
// An order is born three ways:
//   1. a customer taps "Order now" on a product message (webhook button tap)
//   2. an agent creates it manually from the order dashboard / chat
//   3. a native Meta-catalog cart arrives as an `order` webhook message
//
// Status pipeline: pending → confirmed → shipped → delivered (or canceled at
// any point). Every transition is appended to an immutable timeline and — by
// default — messages the customer on WhatsApp automatically (#45), so "mark
// as shipped" IS the customer notification. All writes funnel through this
// module: one place for numbering, validation, timeline, and notifications.
// ---------------------------------------------------------------------------

export type OrderStatus = "pending" | "confirmed" | "shipped" | "delivered" | "canceled";
export const ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "canceled",
];

export type OrderItem = {
  productId: string;
  name: string;
  price: number;
  currency: string;
  qty: number;
  // Set when the product has options (Size / Colour / …) — the exact thing sold.
  variantId?: string;
  variantLabel?: string; // "M / Red"
  sku?: string;
};

export type Order = {
  id: string;
  orderNo: number;
  phone: string;
  items: OrderItem[];
  total: number;
  currency: string;
  status: OrderStatus;
  paid: boolean;
  note: string;
  source: "chat-button" | "manual" | "meta-cart";
  timeline: { status: string; at: string; by: string }[];
  createdAt: string;
  updatedAt: string;
};

function docToOrder(d: Record<string, unknown>): Order {
  return {
    id: String(d._id),
    orderNo: (d.orderNo as number) || 0,
    phone: (d.phone as string) || "",
    items: Array.isArray(d.items) ? (d.items as OrderItem[]) : [],
    total: typeof d.total === "number" ? d.total : 0,
    currency: (d.currency as string) || "Rs.",
    status: ORDER_STATUSES.includes(d.status as OrderStatus)
      ? (d.status as OrderStatus)
      : "pending",
    paid: !!d.paid,
    note: (d.note as string) || "",
    source: (d.source as Order["source"]) || "manual",
    timeline: Array.isArray(d.timeline) ? (d.timeline as Order["timeline"]) : [],
    createdAt: (d.createdAt as string) || "",
    updatedAt: (d.updatedAt as string) || "",
  };
}

/** Monotonic human-friendly order numbers (#1, #2, …) via an atomic counter. */
async function nextOrderNo(): Promise<number> {
  const db = await getDb();
  const r = await db
    .collection("wa_counters")
    .findOneAndUpdate(
      { _id: "orderNo" } as never,
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: "after" },
    );
  return (r?.seq as number) || 1;
}

/** "Cotton Tee (M / Red)" — the variant is part of the item's identity. */
export const itemLabel = (i: OrderItem) =>
  i.variantLabel ? `${i.name} (${i.variantLabel})` : i.name;

const itemsSummary = (items: OrderItem[]) =>
  items.map((i) => `${i.qty}× ${itemLabel(i)}`).join(", ");

/** Log an order event into the conversation so the chat timeline tells the story. */
async function logOrderToChat(phone: string, text: string) {
  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone,
    name: "",
    direction: "out",
    by: "bot",
    type: "note",
    author: "Orders",
    mediaId: "",
    text,
    wamid: "",
    createdAt: new Date().toISOString(),
  });
}

export type CreateOrderInput = {
  phone: string;
  items: OrderItem[];
  source: Order["source"];
  by: string; // who/what created it — goes in the timeline
  notify?: boolean; // default true: message the customer about the new order
};

/** Create an order (+ notify the customer, + log into the chat). */
export async function createOrder(input: CreateOrderInput): Promise<string | Order> {
  const phone = input.phone.replace(/[^\d]/g, "");
  if (phone.length < 8) return "Invalid phone number";
  const items = (input.items || []).filter((i) => i && i.name && i.qty > 0);
  if (items.length === 0) return "An order needs at least one item";

  // Double-tap guard: an identical pending order from the same customer within
  // the last 2 minutes is almost certainly the same tap twice — don't duplicate.
  const db = await getDb();
  const recent = await db.collection("wa_orders").findOne({
    phone,
    status: "pending",
    createdAt: { $gte: new Date(Date.now() - 2 * 60_000).toISOString() },
  });
  if (recent && itemsSummary((recent.items as OrderItem[]) || []) === itemsSummary(items)) {
    return docToOrder(recent); // hand back the existing order instead of a twin
  }

  // Reserve inventory before the order exists, so two customers can't buy the
  // last unit at once. Untracked products reserve trivially. If any line can't
  // be covered, put back whatever we already took and refuse the whole order.
  const reserved: OrderItem[] = [];
  for (const it of items) {
    if (!it.productId) continue; // Meta-cart lines aren't in our catalog
    const ok = await reserveStock(it.productId, it.variantId || null, it.qty);
    if (!ok) {
      for (const done of reserved)
        await releaseStock(done.productId, done.variantId || null, done.qty);
      return "out-of-stock";
    }
    reserved.push(it);
  }

  const total = Math.round(items.reduce((a, i) => a + i.price * i.qty, 0) * 100) / 100;
  const currency = items[0].currency || "Rs.";
  const now = new Date().toISOString();
  const orderNo = await nextOrderNo();

  const doc = {
    orderNo,
    phone,
    items,
    total,
    currency,
    status: "pending" as const,
    paid: false,
    note: "",
    source: input.source,
    timeline: [{ status: "pending", at: now, by: input.by }],
    createdAt: now,
    updatedAt: now,
  };
  const r = await db.collection("wa_orders").insertOne(doc);
  const order = docToOrder({ _id: r.insertedId, ...doc });

  await logOrderToChat(
    phone,
    `🛒 Order #${orderNo} created — ${itemsSummary(items)} · ${formatPrice(total, currency)} (${input.source})`,
  );

  if (input.notify !== false) {
    const paymentNote = await getPaymentNote();
    await sendPlainText(
      phone,
      `🛒 Order #${orderNo} received!\n${itemsSummary(items)}\nTotal: ${formatPrice(total, currency)}\n\nWe'll confirm it shortly.${paymentNote ? `\n\n💳 ${paymentNote}` : ""}`,
    ).catch(() => {});
  }
  return order;
}

/** The customer-facing message for each status change (#45). */
function statusMessage(order: Order, status: OrderStatus, paymentNote: string): string {
  const head = `Order #${order.orderNo}`;
  switch (status) {
    case "confirmed":
      return `✅ ${head} confirmed!\n${itemsSummary(order.items)}\nTotal: ${formatPrice(order.total, order.currency)}${!order.paid && paymentNote ? `\n\n💳 ${paymentNote}` : ""}`;
    case "shipped":
      return `📦 ${head} is on its way!`;
    case "delivered":
      return `🎉 ${head} has been delivered. Thank you for your order!`;
    case "canceled":
      return `❌ ${head} has been canceled. Reply here if this is unexpected.`;
    default:
      return `🛒 ${head} update: ${status}`;
  }
}

async function getPaymentNote(): Promise<string> {
  const db = await getDb();
  const c = await db.collection("wa_config").findOne({ _id: "business" as never });
  return String(c?.paymentNote || "").trim();
}

export type UpdateOrderInput = {
  status?: OrderStatus;
  paid?: boolean;
  note?: string;
  by: string;
  notify?: boolean; // default true when the status changes
};

/** Update status / paid / note. Status changes append to the timeline and message the customer. */
export async function updateOrder(id: string, input: UpdateOrderInput): Promise<string | Order> {
  if (!ObjectId.isValid(id)) return "Invalid order";
  const db = await getDb();
  const existing = await db.collection("wa_orders").findOne({ _id: new ObjectId(id) });
  if (!existing) return "Order not found";
  const order = docToOrder(existing);

  const set: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  let statusChanged = false;

  if (input.status !== undefined) {
    if (!ORDER_STATUSES.includes(input.status)) return "Invalid status";
    if (order.status === "canceled" && input.status !== "canceled")
      return "A canceled order can't be reopened — create a new one";
    if (input.status !== order.status) {
      set.status = input.status;
      statusChanged = true;
    }
  }
  if (input.paid !== undefined) set.paid = !!input.paid;
  if (input.note !== undefined) set.note = String(input.note).trim().slice(0, 500);

  await db.collection("wa_orders").updateOne({ _id: existing._id }, {
    $set: set,
    ...(statusChanged
      ? {
          $push: { timeline: { status: input.status, at: new Date().toISOString(), by: input.by } },
        }
      : {}),
  } as never);

  if (statusChanged) {
    // A canceled order puts its reserved stock back on the shelf.
    if (input.status === "canceled") {
      for (const it of order.items) {
        if (it.productId)
          await releaseStock(it.productId, it.variantId || null, it.qty).catch(() => {});
      }
    }
    await logOrderToChat(
      order.phone,
      `📋 Order #${order.orderNo} → ${input.status} (by ${input.by})`,
    );
    if (input.notify !== false) {
      const paymentNote = await getPaymentNote();
      const updated = { ...order, paid: input.paid ?? order.paid };
      await sendPlainText(order.phone, statusMessage(updated, input.status!, paymentNote)).catch(
        () => {},
      );
    }
  }

  const fresh = await db.collection("wa_orders").findOne({ _id: existing._id });
  return docToOrder(fresh!);
}

export type OrderQuery = { status?: string; q?: string; page?: number; per?: number };

/** List orders, newest first, with status filter + search (order no / phone). */
export async function listOrders(
  query: OrderQuery,
): Promise<{ orders: Order[]; total: number; counts: Record<string, number> }> {
  const db = await getDb();
  const filter: Record<string, unknown> = {};
  if (query.status && ORDER_STATUSES.includes(query.status as OrderStatus))
    filter.status = query.status;
  const q = (query.q || "").trim();
  if (q) {
    const asNo = parseInt(q.replace(/^#/, ""), 10);
    filter.$or = [
      ...(Number.isFinite(asNo) ? [{ orderNo: asNo }] : []),
      { phone: { $regex: q.replace(/[^\d]/g, "") || "^$" } },
    ];
  }

  const per = Math.min(Math.max(query.per || 30, 10), 100);
  const page = Math.max(query.page || 0, 0);

  const [rows, total, countRows] = await Promise.all([
    db
      .collection("wa_orders")
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(page * per)
      .limit(per)
      .toArray(),
    db.collection("wa_orders").countDocuments(filter),
    db
      .collection("wa_orders")
      .aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }])
      .toArray(),
  ]);
  const counts: Record<string, number> = {};
  for (const c of countRows) counts[c._id as string] = c.n as number;
  return { orders: rows.map(docToOrder), total, counts };
}

export async function getOrder(id: string): Promise<Order | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  const d = await db.collection("wa_orders").findOne({ _id: new ObjectId(id) });
  return d ? docToOrder(d) : null;
}

/**
 * Order intake from a product-message tap ("order:<productId>[:<variantId>]").
 *
 * Returns the sentinel "needs-variant" when the product has options but the tap
 * didn't name one — the webhook answers that by sending the variant picker
 * instead of guessing which size/colour the customer meant.
 */
export async function createOrderFromProductTap(
  phone: string,
  productId: string,
  variantId?: string,
): Promise<string | Order> {
  const product = await getProduct(productId);
  if (!product) return "That product is no longer available";
  if (!product.active) return "out-of-stock";

  const variant = findVariant(product, variantId);
  if (hasOptions(product) && !variant) {
    return product.variants.some((v) => v.inStock) ? "needs-variant" : "out-of-stock";
  }
  if (!isSellable(product, variant?.id)) return "out-of-stock";

  return createOrder({
    phone,
    items: [
      {
        productId: product.id,
        name: product.name,
        price: priceOf(product, variant?.id),
        currency: product.currency,
        qty: 1,
        ...(variant ? { variantId: variant.id, variantLabel: variant.label } : {}),
        ...(variant?.sku || product.sku ? { sku: variant?.sku || product.sku } : {}),
      },
    ],
    source: "chat-button",
    by: "customer",
  });
}

/** Order intake from a native Meta-catalog cart (`order` webhook message). */
export async function createOrderFromMetaCart(
  phone: string,
  cart: {
    product_items?: {
      product_retailer_id?: string;
      quantity?: number;
      item_price?: number;
      currency?: string;
    }[];
  },
): Promise<string | Order> {
  const items: OrderItem[] = (cart.product_items || [])
    .filter((i) => i && (i.quantity || 0) > 0)
    .map((i) => ({
      productId: "",
      name: i.product_retailer_id || "Catalog item",
      price: typeof i.item_price === "number" ? i.item_price : 0,
      currency: i.currency || "Rs.",
      qty: i.quantity || 1,
    }));
  if (items.length === 0) return "Empty cart";
  return createOrder({ phone, items, source: "meta-cart", by: "customer" });
}
