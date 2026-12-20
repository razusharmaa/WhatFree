import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { getWaCreds } from "@/server/whatsapp/client";
import { limitOr429 } from "@/server/security/rate-limit";

// Admin sends a document or audio file.
//
// Storage model: the file is uploaded straight to META's media servers
// (graph.facebook.com/{phoneId}/media) and sent by media id — WhatsApp hosts
// the bytes, so nothing large ever lands in Cloudinary or MongoDB. We only
// store the tiny metadata row (media id + filename + size).
const LIMITS = {
  document: 100 * 1024 * 1024, // WhatsApp's own cap
  audio: 16 * 1024 * 1024,
} as const;

export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await limitOr429(req, "send", 40, 60_000);
  if (limited) return limited;

  const { phone: rawPhone } = await ctx.params;
  const phone = rawPhone.replace(/[^\d]/g, "");
  if (phone.length < 8) return NextResponse.json({ error: "invalid number" }, { status: 400 });

  const form = await req.formData();
  const file = form.get("file");
  const kind = form.get("kind") === "audio" ? "audio" : "document";
  if (!(file instanceof File))
    return NextResponse.json({ error: "file required" }, { status: 400 });
  if (file.size > LIMITS[kind]) {
    return NextResponse.json(
      { error: `File too large (max ${LIMITS[kind] / 1024 / 1024}MB for ${kind})` },
      { status: 400 },
    );
  }
  if (kind === "audio" && !file.type.startsWith("audio/")) {
    return NextResponse.json({ error: "Pick an audio file" }, { status: 400 });
  }

  const { token, phoneId, graphUrl } = await getWaCreds();

  // 1. Upload the bytes to Meta — WhatsApp becomes the file host.
  const up = new FormData();
  up.append("messaging_product", "whatsapp");
  up.append("file", file, file.name);
  let upRes: Response;
  try {
    upRes = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: up,
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    return NextResponse.json(
      { error: "File upload to WhatsApp timed out — please retry." },
      { status: 502 },
    );
  }
  const upData = await upRes.json().catch(() => ({}));
  if (!upRes.ok || !upData?.id) {
    return NextResponse.json(
      { error: upData?.error?.message || "Upload to WhatsApp failed (check the file type)" },
      { status: 502 },
    );
  }
  const mediaId = upData.id as string;

  // 2. Send the message referencing the uploaded media.
  const payload =
    kind === "audio"
      ? { messaging_product: "whatsapp", to: phone, type: "audio", audio: { id: mediaId } }
      : {
          messaging_product: "whatsapp",
          to: phone,
          type: "document",
          document: { id: mediaId, filename: file.name },
        };
  let waRes: Response;
  try {
    waRes = await fetch(graphUrl, {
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
  const data = await waRes.json().catch(() => ({}));
  if (!waRes.ok) {
    const code = data?.error?.code;
    const friendly =
      code === 131047
        ? "Cannot send: WhatsApp's 24-hour window closed (the customer must message first)."
        : data?.error?.message || "Send failed";
    return NextResponse.json({ error: friendly }, { status: 502 });
  }

  // 3. Log the tiny metadata row (the bytes live on Meta's servers).
  const db = await getDb();
  const doc = {
    phone,
    name: "",
    direction: "out",
    by: "admin",
    type: kind,
    mediaId,
    imageUrl: "",
    filename: file.name,
    fileSize: file.size,
    text: kind === "audio" ? "🎵 Audio" : `📄 ${file.name}`,
    wamid: data?.messages?.[0]?.id || "",
    status: "sent",
    statusRank: 1,
    createdAt: new Date().toISOString(),
  };
  const ins = await db.collection("wachats").insertOne(doc);

  return NextResponse.json({
    ok: true,
    id: String(ins.insertedId),
    wamid: doc.wamid,
    mediaId,
    createdAt: doc.createdAt,
  });
}
