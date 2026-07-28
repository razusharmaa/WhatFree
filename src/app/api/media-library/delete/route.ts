import { NextResponse } from "next/server";
import { isAuthed, requireRole } from "@/server/auth/session";
import { cloudinary } from "@/server/media/cloudinary";
import { getDb } from "@/server/db/mongo";

// Deletes selected images from Cloudinary (and clears cached URLs in chat logs).
export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });

  const { publicIds } = (await req.json()) as { publicIds?: string[] };
  if (!Array.isArray(publicIds) || publicIds.length === 0) {
    return NextResponse.json({ error: "no images selected" }, { status: 400 });
  }
  // Cloudinary allows up to 100 ids per delete call.
  const ids = publicIds.slice(0, 100);
  const result = await cloudinary.api.delete_resources(ids);

  // Detach any deleted URLs from chat messages so the app doesn't show broken images.
  try {
    const db = await getDb();
    const urls = ids.map((id) => new RegExp(id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    await db
      .collection("wachats")
      .updateMany({ imageUrl: { $in: urls } }, { $set: { imageUrl: "" } });
  } catch {
    /* best effort */
  }

  const deleted = Object.keys(result.deleted || {}).length;
  return NextResponse.json({ ok: true, deleted });
}
