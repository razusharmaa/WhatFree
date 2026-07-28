import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import { uploadImage } from "@/server/media/cloudinary";
import { commerceOffResponse } from "@/server/config/features";

export const dynamic = "force-dynamic";

// Product image upload → Cloudinary (its own folder, so the media library's
// chat/template groupings stay untouched). Returns the hosted URL.
export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json(
      { error: "Only editors and admins can manage products" },
      { status: 403 },
    );
  const off = await commerceOffResponse();
  if (off) return off;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File))
    return NextResponse.json({ error: "file required" }, { status: 400 });
  if (!file.type.startsWith("image/"))
    return NextResponse.json({ error: "Only image files are allowed" }, { status: 400 });
  if (file.size > 5 * 1024 * 1024)
    return NextResponse.json({ error: "Image too large (max 5MB)" }, { status: 400 });
  try {
    // dedupe: the same photo reused across products stores exactly once.
    const url = await uploadImage(Buffer.from(await file.arrayBuffer()), "whatsapp-products", {
      dedupe: true,
    });
    return NextResponse.json({ ok: true, url });
  } catch {
    return NextResponse.json(
      { error: "Upload failed — check the Cloudinary settings" },
      { status: 502 },
    );
  }
}
