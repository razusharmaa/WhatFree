import { getDb } from "@/server/db/mongo";
import { getWaCreds } from "@/server/whatsapp/client";

// Shared "send a saved template" logic — used by both the manual /shortcut
// picker (send-template route) and the AI's template-sending feature, so a
// template looks and behaves identically no matter who triggered it.

export type SavedTemplate = {
  _id: unknown;
  shortcut: string;
  title: string;
  type: "text" | "image";
  text: string;
  imageUrl: string;
  enabled?: boolean;
};

/** Enabled templates only, compact — used to tell the AI what it may send. */
export async function listEnabledTemplates(): Promise<SavedTemplate[]> {
  const db = await getDb();
  const rows = await db
    .collection("wa_templates")
    .find({ enabled: { $ne: false } })
    .sort({ shortcut: 1 })
    .limit(100)
    .toArray();
  return rows as unknown as SavedTemplate[];
}

/** Look up one enabled template by its /shortcut (case-insensitive). */
export async function findEnabledTemplateByShortcut(
  shortcut: string,
): Promise<SavedTemplate | null> {
  const db = await getDb();
  const doc = await db.collection("wa_templates").findOne({
    shortcut: shortcut.trim().toLowerCase(),
    enabled: { $ne: false },
  });
  return doc as unknown as SavedTemplate | null;
}

/** Send a saved template to a number via the Graph API. Never throws. */
export async function sendTemplateMessage(
  phone: string,
  tpl: SavedTemplate,
): Promise<{ ok: boolean; wamid: string; error: string }> {
  const body =
    tpl.type === "image" && tpl.imageUrl
      ? {
          messaging_product: "whatsapp",
          to: phone,
          type: "image",
          image: { link: tpl.imageUrl, caption: tpl.text || undefined },
        }
      : {
          messaging_product: "whatsapp",
          to: phone,
          type: "text",
          text: { body: String(tpl.text).slice(0, 4000) },
        };

  const { token, graphUrl } = await getWaCreds();
  try {
    const res = await fetch(graphUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = data?.error?.code;
      const friendly =
        code === 131047
          ? "Cannot send: WhatsApp's 24-hour window closed (the customer must message first)."
          : data?.error?.message || "Send failed";
      return { ok: false, wamid: "", error: friendly };
    }
    return { ok: true, wamid: data?.messages?.[0]?.id || "", error: "" };
  } catch (e) {
    return { ok: false, wamid: "", error: (e as Error).message || "Send failed" };
  }
}

/** Log a sent template into the conversation, matching how a manual send is logged. */
export async function logTemplateSend(
  phone: string,
  tpl: SavedTemplate,
  wamid: string,
  ok: boolean,
  by: "admin" | "bot" = "admin",
) {
  const db = await getDb();
  const createdAt = new Date().toISOString();
  const ins = await db.collection("wachats").insertOne({
    phone,
    name: "",
    direction: "out",
    by,
    type: tpl.type === "image" ? "image" : "text",
    imageUrl: tpl.type === "image" ? tpl.imageUrl : "",
    mediaId: "",
    text: tpl.text || (tpl.type === "image" ? "📷 " + tpl.title : ""),
    wamid,
    status: ok ? "sent" : "failed",
    statusRank: ok ? 1 : 4,
    createdAt,
  });
  return { id: String(ins.insertedId), createdAt };
}
