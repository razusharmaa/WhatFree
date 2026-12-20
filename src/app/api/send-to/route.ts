import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { getWaCreds } from "@/server/whatsapp/client";
import { limitOr429 } from "@/server/security/rate-limit";
import { parseBody } from "@/server/validation/http";
import { SendToBody } from "@/server/validation/schemas";

// Sends a message to ANY WhatsApp number (new chat / forward).
// Supports text, or an image by Cloudinary URL / WhatsApp media id (forwarding).
export async function POST(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await limitOr429(req, "send", 40, 60_000);
  if (limited) return limited;

  // Previously `await req.json()` with no catch: a malformed body threw and the
  // caller got a 500. Now it is a 400 that names the offending field, and the
  // phone is normalised by the schema.
  const parsed = await parseBody(req, SendToBody);
  if (!parsed.ok) return parsed.response;
  const { to: phone, text, imageUrl, mediaId, forwarded } = parsed.data;

  const isImage = !!(imageUrl || mediaId);
  const payload: Record<string, unknown> = isImage
    ? {
        messaging_product: "whatsapp",
        to: phone,
        type: "image",
        image: {
          ...(imageUrl ? { link: imageUrl } : { id: mediaId }),
          ...(text?.trim() ? { caption: text.trim().slice(0, 1024) } : {}),
        },
      }
    : {
        messaging_product: "whatsapp",
        to: phone,
        type: "text",
        text: { preview_url: true, body: text!.trim().slice(0, 4000) },
      };

  const { token, graphUrl } = await getWaCreds();
  let res: Response;
  try {
    res = await fetch(graphUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return NextResponse.json(
      { error: "Could not reach WhatsApp Cloud API — please retry." },
      { status: 502 },
    );
  }
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const code = data?.error?.code;
    const friendly =
      code === 131047 || code === 131026
        ? "Cannot send: this number is outside WhatsApp's 24-hour window (they must message your business first, or you must use an approved template)."
        : data?.error?.message || "Send failed";
    return NextResponse.json({ error: friendly }, { status: 502 });
  }

  const db = await getDb();
  await db.collection("wachats").insertOne({
    phone,
    name: "",
    direction: "out",
    by: "admin",
    type: isImage ? "image" : "text",
    mediaId: mediaId || "",
    imageUrl: imageUrl || "",
    text: (text || (isImage ? "📷 Photo" : "")).slice(0, 4000),
    wamid: data?.messages?.[0]?.id || "",
    forwarded: !!forwarded,
    status: "sent",
    statusRank: 1,
    createdAt: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true, phone });
}
