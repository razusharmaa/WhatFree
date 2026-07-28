import {
  formatPrice,
  displayPrice,
  hasOptions,
  productPath,
  type Product,
  type ProductVariant,
} from "@/server/commerce/products";

// The interactive messages that sell a product inside a chat (#43).
//
// Three shapes, all pure so they can be unit-verified:
//   buildProductMessage  — the card: image header, price, share link, buttons
//   buildVariantMessage  — the size/colour picker (WhatsApp list message)
//   buildConfirmMessage  — "confirm this exact variant" after a deep-link tap
//
// Button/row ids carry the routing: "order:<productId>[:<variantId>]" and
// "info:<productId>" — the webhook parses them to drive the order flow.

// WhatsApp's hard limits on interactive messages.
const BODY_MAX = 1024;
const ROW_TITLE_MAX = 24;
const ROW_DESC_MAX = 72;
const SECTION_TITLE_MAX = 24;
const MAX_ROWS = 10;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Absolute public link to the product page, or "" when no origin is known. */
export const productUrl = (baseUrl: string, p: Product) =>
  baseUrl ? `${baseUrl.replace(/\/+$/, "")}${productPath(p)}` : "";

/** Body copy shared by the card and the confirmation message. */
function cardBody(p: Product, baseUrl: string, variant?: ProductVariant | null): string {
  const priceLine = variant ? formatPrice(variant.price, p.currency) : displayPrice(p);
  const discounted =
    !variant && p.compareAtPrice > p.price
      ? `  ~${formatPrice(p.compareAtPrice, p.currency)}~`
      : "";
  const stockWarning = variant
    ? variant.inStock
      ? ""
      : "  ·  ⚠️ out of stock"
    : p.inStock
      ? ""
      : "  ·  ⚠️ out of stock";

  const lines = [
    `*${p.name}*${variant ? `\n_${variant.label}_` : ""}`,
    p.description,
    "",
    `💰 ${priceLine}${discounted}${stockWarning}`,
  ];

  // Options are listed so the customer knows a choice is coming before tapping.
  if (!variant && hasOptions(p)) {
    lines.push(p.options.map((o) => `${o.name}: ${o.values.join(", ")}`).join("\n"));
  }

  const link = productUrl(baseUrl, p);
  if (link) lines.push("", `🔗 ${link}`);

  return lines
    .filter((l, i) => l !== "" || i > 1)
    .join("\n")
    .slice(0, BODY_MAX);
}

/** The product card: image header + details + "Order now" / "More info". */
export function buildProductMessage(phone: string, p: Product, baseUrl = "") {
  return {
    messaging_product: "whatsapp",
    to: phone,
    type: "interactive",
    interactive: {
      type: "button",
      ...(p.imageUrl ? { header: { type: "image", image: { link: p.imageUrl } } } : {}),
      body: { text: cardBody(p, baseUrl) },
      action: {
        buttons: [
          // For a product WITH options this opens the variant picker; for a
          // simple product it creates the order straight away.
          {
            type: "reply",
            reply: {
              id: `order:${p.id}`,
              title: hasOptions(p) ? "🛒 Choose & order" : "🛒 Order now",
            },
          },
          { type: "reply", reply: { id: `info:${p.id}`, title: "More info" } },
        ],
      },
    },
  };
}

/**
 * The variant picker — a WhatsApp list message, one row per sellable variant.
 * Only 10 rows are allowed, so bigger catalogs point at the public page where
 * every combination is selectable.
 */
export function buildVariantMessage(phone: string, p: Product, baseUrl = "") {
  const sellable = p.variants.filter((v) => v.inStock).slice(0, MAX_ROWS);
  const link = productUrl(baseUrl, p);
  const overflow = p.variants.filter((v) => v.inStock).length > MAX_ROWS;

  return {
    messaging_product: "whatsapp",
    to: phone,
    type: "interactive",
    interactive: {
      type: "list",
      header: { type: "text", text: clip(p.name, 60) },
      body: {
        text: [
          `Choose your ${p.options.map((o) => o.name.toLowerCase()).join(" & ")}:`,
          overflow && link ? `\nMore combinations: ${link}` : "",
        ]
          .filter(Boolean)
          .join("\n")
          .slice(0, BODY_MAX),
      },
      action: {
        button: "Select",
        sections: [
          {
            title: clip(p.options.map((o) => o.name).join(" / ") || "Options", SECTION_TITLE_MAX),
            rows: sellable.map((v) => ({
              id: `order:${p.id}:${v.id}`,
              title: clip(v.label, ROW_TITLE_MAX),
              description: clip(formatPrice(v.price, p.currency), ROW_DESC_MAX),
            })),
          },
        ],
      },
    },
  };
}

/**
 * Confirmation for a customer who arrived from a public product link: they
 * already picked everything on the web page, so one tap turns it into an order.
 */
export function buildConfirmMessage(
  phone: string,
  p: Product,
  variant: ProductVariant | null,
  baseUrl = "",
) {
  return {
    messaging_product: "whatsapp",
    to: phone,
    type: "interactive",
    interactive: {
      type: "button",
      ...(p.imageUrl ? { header: { type: "image", image: { link: p.imageUrl } } } : {}),
      body: { text: cardBody(p, baseUrl, variant) },
      action: {
        buttons: [
          {
            type: "reply",
            reply: {
              id: `order:${p.id}${variant ? `:${variant.id}` : ""}`,
              title: "✅ Confirm order",
            },
          },
          { type: "reply", reply: { id: `info:${p.id}`, title: "More info" } },
        ],
      },
    },
  };
}
