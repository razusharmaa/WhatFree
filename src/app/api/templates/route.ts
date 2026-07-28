import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { isAuthed, requireRole } from "@/server/auth/session";
import { uploadImage } from "@/server/media/cloudinary";

export const dynamic = "force-dynamic";

// Templates = named canned replies. Type "text" or "image" (e.g. a rate list card or QR).
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  const items = await db
    .collection("wa_templates")
    .find({})
    .sort({ shortcut: 1 })
    .limit(100)
    .toArray();
  return NextResponse.json({
    items: items.map((t) => ({
      id: String(t._id),
      shortcut: t.shortcut,
      title: t.title,
      type: t.type,
      text: t.text || "",
      imageUrl: t.imageUrl || "",
      enabled: t.enabled !== false, // default on for older docs without the field
    })),
  });
}

// multipart: shortcut, title, text, optional image file (=> type image).
export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const form = await req.formData();
  const shortcut = String(form.get("shortcut") || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
  const title = String(form.get("title") || "").trim();
  const text = String(form.get("text") || "").trim();
  const file = form.get("file");
  if (!shortcut) return NextResponse.json({ error: "shortcut required" }, { status: 400 });

  let imageUrl = "";
  let type = "text";
  if (file instanceof File && file.size > 0) {
    if (!file.type.startsWith("image/"))
      return NextResponse.json({ error: "only image files are allowed" }, { status: 400 });
    if (file.size > 5 * 1024 * 1024)
      return NextResponse.json({ error: "image too large (max 5MB)" }, { status: 400 });
    imageUrl = await uploadImage(Buffer.from(await file.arrayBuffer()), "whatsapp-templates");
    type = "image";
  }
  if (type === "text" && !text)
    return NextResponse.json({ error: "add text or an image" }, { status: 400 });

  const db = await getDb();
  const r = await db.collection("wa_templates").insertOne({
    shortcut,
    title: title || shortcut,
    type,
    text,
    imageUrl,
    enabled: true,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true, id: String(r.insertedId) });
}

// Edit an existing template, or just toggle enabled. Multipart: id + any of
// shortcut/title/text/enabled + an OPTIONAL new image. When no new file is sent,
// the existing image link is kept — nothing is re-uploaded to Cloudinary.
export async function PATCH(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const form = await req.formData();
  const id = String(form.get("id") || "");
  if (!ObjectId.isValid(id))
    return NextResponse.json({ error: "invalid template" }, { status: 400 });

  const set: Record<string, unknown> = {};
  if (form.has("shortcut")) {
    const shortcut = String(form.get("shortcut") || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "");
    if (!shortcut) return NextResponse.json({ error: "shortcut required" }, { status: 400 });
    set.shortcut = shortcut;
  }
  if (form.has("title")) set.title = String(form.get("title") || "").trim();
  if (form.has("text")) set.text = String(form.get("text") || "").trim();
  if (form.has("enabled")) set.enabled = String(form.get("enabled")) === "true";

  const file = form.get("file");
  if (file instanceof File && file.size > 0) {
    if (!file.type.startsWith("image/"))
      return NextResponse.json({ error: "only image files are allowed" }, { status: 400 });
    if (file.size > 5 * 1024 * 1024)
      return NextResponse.json({ error: "image too large (max 5MB)" }, { status: 400 });
    set.imageUrl = await uploadImage(Buffer.from(await file.arrayBuffer()), "whatsapp-templates");
    set.type = "image";
  }
  if (typeof set.title === "string" && !set.title && typeof set.shortcut === "string")
    set.title = set.shortcut;

  if (Object.keys(set).length === 0) return NextResponse.json({ ok: true });
  const db = await getDb();
  await db.collection("wa_templates").updateOne({ _id: new ObjectId(id) }, { $set: set });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const db = await getDb();
  await db.collection("wa_templates").deleteOne({ _id: new ObjectId(id) });
  return NextResponse.json({ ok: true });
}
