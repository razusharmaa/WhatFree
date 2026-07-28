import { getDb } from "@/server/db/mongo";
import { getWaCreds } from "@/server/whatsapp/client";

// One place that builds, sends and CHAT-LOGS interactive messages.
//
// Every bot surface (commerce cards, form questions, booking pickers) needs the
// same three things: a Cloud API payload, a POST, and a mirrored row in
// `wachats` so agents see exactly what the customer saw. Doing that here keeps
// the WhatsApp size limits in one spot instead of scattered across features.

// Cloud API hard limits on interactive messages.
export const BODY_MAX = 1024;
export const BUTTON_TITLE_MAX = 20;
export const ROW_TITLE_MAX = 24;
export const ROW_DESC_MAX = 72;
export const SECTION_TITLE_MAX = 24;
export const HEADER_MAX = 60;
export const MAX_BUTTONS = 3;
export const MAX_ROWS = 10;

export const clip = (s: string, n: number) =>
  (s || "").length > n ? `${(s || "").slice(0, n - 1)}…` : s || "";

export type Choice = { id: string; title: string; description?: string };

/** Reply-button message (≤3 choices). Ids come back as interactive.button_reply.id. */
export function buttonsPayload(to: string, body: string, choices: Choice[], header = "") {
  return {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      ...(header ? { header: { type: "text", text: clip(header, HEADER_MAX) } } : {}),
      body: { text: body.slice(0, BODY_MAX) },
      action: {
        buttons: choices.slice(0, MAX_BUTTONS).map((c) => ({
          type: "reply",
          reply: { id: c.id, title: clip(c.title, BUTTON_TITLE_MAX) },
        })),
      },
    },
  };
}

/** List message (≤10 rows). Ids come back as interactive.list_reply.id. */
export function listPayload(
  to: string,
  body: string,
  choices: Choice[],
  opts: { header?: string; button?: string; sectionTitle?: string; footer?: string } = {},
) {
  return {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      ...(opts.header ? { header: { type: "text", text: clip(opts.header, HEADER_MAX) } } : {}),
      body: { text: body.slice(0, BODY_MAX) },
      ...(opts.footer ? { footer: { text: clip(opts.footer, HEADER_MAX) } } : {}),
      action: {
        button: clip(opts.button || "Choose", BUTTON_TITLE_MAX),
        sections: [
          {
            title: clip(opts.sectionTitle || "Options", SECTION_TITLE_MAX),
            rows: choices.slice(0, MAX_ROWS).map((c) => ({
              id: c.id,
              title: clip(c.title, ROW_TITLE_MAX),
              ...(c.description ? { description: clip(c.description, ROW_DESC_MAX) } : {}),
            })),
          },
        ],
      },
    },
  };
}

/**
 * POST a prebuilt payload and mirror it into the conversation.
 * `logText` is what agents see in the chat list for this outbound message.
 */
export async function sendInteractive(
  to: string,
  payload: object,
  logText: string,
  opts: { imageUrl?: string; buttons?: string[]; author?: string } = {},
): Promise<{ ok: boolean; wamid: string }> {
  const { token, graphUrl } = await getWaCreds();
  let ok = false;
  let wamid = "";
  try {
    const res = await fetch(graphUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    ok = res.ok;
    wamid = data?.messages?.[0]?.id || "";
  } catch {
    /* logged as failed below */
  }

  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone: to,
    name: "",
    direction: "out",
    by: "bot",
    type: opts.imageUrl ? "image" : "text",
    imageUrl: opts.imageUrl || "",
    mediaId: "",
    ...(opts.buttons ? { buttons: opts.buttons } : {}),
    ...(opts.author ? { author: opts.author } : {}),
    text: logText,
    wamid,
    status: ok ? "sent" : "failed",
    statusRank: ok ? 1 : 4,
    createdAt: new Date().toISOString(),
  });
  return { ok, wamid };
}
