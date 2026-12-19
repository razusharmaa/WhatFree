import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { uploadImage } from "@/server/media/cloudinary";
import { getWaCreds } from "@/server/whatsapp/client";
import { limitOr429 } from "@/server/security/rate-limit";

// Admin sends an image: upload to Cloudinary -> WhatsApp image message (by link) -> log it.
export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await limitOr429(req, "send", 40, 60_000);
  if (limited) return limited;

  const { phone } = await ctx.params;
  if (phone.replace(/[^\d]/g, "").length < 8)
    return NextResponse.json({ error: "invalid number" }, { status: 400 });
  const form = await req.formData();
  const file = form.get("file");
  const caption = String(form.get("caption") || "");
  if (!(file instanceof File))
    return NextResponse.json({ error: "file required" }, { status: 400 });
  if (!file.type.startsWith("image/"))
    return NextResponse.json({ error: "only image files are allowed" }, { status: 400 });
  if (file.size > 5 * 1024 * 1024)
    return NextResponse.json({ error: "image too large (max 5MB)" }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const url = await uploadImage(buffer, "whatsapp-outbound");

  const { token, graphUrl } = await getWaCreds();
  const waRes = await fetch(graphUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: phone,
      type: "image",
      image: { link: url, caption: caption || undefined },
    }),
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

  const db = await getDb();
  const doc = {
    phone,
    name: "",
    direction: "out",
    by: "admin",
    type: "image",
    imageUrl: url,
    mediaId: "",
    text: caption || "📷 Photo",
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
    imageUrl: url,
    createdAt: doc.createdAt,
  });
}
