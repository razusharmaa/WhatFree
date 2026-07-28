import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { uploadImage } from "@/server/media/cloudinary";
import { getAppConfig } from "@/server/config/app-config";

export const dynamic = "force-dynamic";

// Resolves a WhatsApp media id.
//   * images    → downloaded from Meta once, stored on Cloudinary, then always
//                 redirected to that URL (cached on the wachats docs).
//   * documents/audio → streamed straight through from Meta on demand. They can
//                 be large, so they are deliberately NOT copied to Cloudinary —
//                 Meta hosts the bytes and we just proxy them with the right
//                 content-type / filename.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id: mediaId } = await ctx.params;
  // ?dl=1 forces a real save-to-device (Content-Disposition: attachment),
  // matching WhatsApp's explicit Download action instead of an inline preview
  // the browser might just open and never actually save.
  const forceDownload = new URL(req.url).searchParams.get("dl") === "1";
  const db = await getDb();

  const doc = await db
    .collection("wachats")
    .findOne({ mediaId }, { projection: { type: 1, imageUrl: 1, filename: 1 } });

  // Cached image already on Cloudinary? Redirect there — with Cloudinary's
  // fl_attachment flag when a forced download was requested.
  if (doc?.imageUrl) {
    const url = doc.imageUrl as string;
    return NextResponse.redirect(
      forceDownload && url.includes("/upload/")
        ? url.replace("/upload/", "/upload/fl_attachment/")
        : url,
    );
  }

  try {
    const { whatsappToken } = await getAppConfig();
    // 1. Ask Meta for a short-lived download URL (+ mime type).
    const metaRes = await fetch(`https://graph.facebook.com/v21.0/${mediaId}`, {
      headers: { Authorization: `Bearer ${whatsappToken}` },
    });
    const meta = await metaRes.json();
    if (!meta?.url) return NextResponse.json({ error: "media not found" }, { status: 404 });

    // 2. Download the bytes (also needs the token).
    const bin = await fetch(meta.url, { headers: { Authorization: `Bearer ${whatsappToken}` } });
    if (!bin.ok || !bin.body)
      return NextResponse.json({ error: "could not load media" }, { status: 502 });

    const isImage = doc?.type === "image" || String(meta.mime_type || "").startsWith("image/");
    if (isImage) {
      // 3a. Images: store permanently on Cloudinary, cache URL on the docs.
      const buffer = Buffer.from(await bin.arrayBuffer());
      const url = await uploadImage(buffer, "whatsapp-inbound");
      await db.collection("wachats").updateMany({ mediaId }, { $set: { imageUrl: url } });
      return NextResponse.redirect(url);
    }

    // 3b. Documents / audio / video: stream through as-is. `inline` lets audio
    // and video play in their in-chat players and documents preview in a new
    // tab; `attachment` (via ?dl=1) forces an actual save-to-device.
    const filename = (doc?.filename as string) || "file";
    const disposition = forceDownload ? "attachment" : "inline";
    return new Response(bin.body, {
      headers: {
        "Content-Type": String(meta.mime_type || "application/octet-stream"),
        "Content-Disposition": `${disposition}; filename="${filename.replace(/[^\w. -]/g, "_")}"`,
        ...(meta.file_size ? { "Content-Length": String(meta.file_size) } : {}),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "could not load media" }, { status: 502 });
  }
}
