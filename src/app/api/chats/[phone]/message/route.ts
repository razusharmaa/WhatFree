import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { publicIdFromUrl, destroyImage } from "@/server/media/cloudinary";
import { rebuildChat } from "@/server/inbox/chat-rollup";

// Deletes one or more messages from the inbox log (?id=a or ?id=a,b,c).
// WhatsApp itself has no delete API — the customer keeps their copy.
// Cloudinary-hosted images are also removed, unless they're a shared template
// asset or still referenced by another message that isn't being deleted.
export async function DELETE(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const ids = (new URL(req.url).searchParams.get("id") || "")
    .split(",")
    .filter((x) => ObjectId.isValid(x));
  if (ids.length === 0) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const db = await getDb();
  const chats = db.collection("wachats");
  const objectIds = ids.map((x) => new ObjectId(x));

  // Grab the docs first so we know which Cloudinary assets to clean up.
  const docs = await chats
    .find({ _id: { $in: objectIds }, phone })
    .project({ imageUrl: 1 })
    .toArray();

  const r = await chats.deleteMany({ _id: { $in: objectIds }, phone });
  if (r.deletedCount === 0) return NextResponse.json({ error: "not found" }, { status: 404 });

  // Refresh the per-chat rollup so the sidebar immediately reflects the new latest message/count.
  await rebuildChat(phone).catch(() => {});

  // Best-effort Cloudinary cleanup (after the DB delete, never blocks it).
  const urls = [
    ...new Set(
      docs
        .map((d) => d.imageUrl)
        .filter((u): u is string => !!u && u.includes("res.cloudinary.com")),
    ),
  ];
  for (const url of urls) {
    const publicId = publicIdFromUrl(url);
    if (!publicId || publicId.startsWith("whatsapp-templates/")) continue; // never delete shared template/QR assets
    // don't destroy if another (surviving) message still uses the same image
    const stillUsed = await chats.findOne({ imageUrl: url }, { projection: { _id: 1 } });
    if (!stillUsed) await destroyImage(publicId);
  }

  return NextResponse.json({ ok: true, deleted: r.deletedCount });
}
