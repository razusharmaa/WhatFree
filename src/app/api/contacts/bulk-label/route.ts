import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/mongo";
import { normPhone } from "@/server/contacts/contacts";

export const dynamic = "force-dynamic";

// Bulk-tag (#11): apply or remove one label on many contacts at once.
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    phones?: string[];
    labelId?: string;
    on?: boolean;
  };
  const labelId = String(body.labelId || "");
  const phones = (Array.isArray(body.phones) ? body.phones : [])
    .map(normPhone)
    .filter(Boolean)
    .slice(0, 500);
  if (!ObjectId.isValid(labelId) || phones.length === 0) {
    return NextResponse.json({ error: "Pick contacts and a label" }, { status: 400 });
  }

  const db = await getDb();
  const label = await db.collection("wa_labels").findOne({ _id: new ObjectId(labelId) });
  if (!label) return NextResponse.json({ error: "Label not found" }, { status: 404 });
  if (label.scope === "private" && label.owner !== user.username) {
    return NextResponse.json({ error: "That label is private" }, { status: 403 });
  }

  if (body.on !== false) {
    await db.collection("wa_settings").bulkWrite(
      phones.map((phone) => ({
        updateOne: {
          filter: { phone },
          update: { $set: { phone }, $addToSet: { labels: labelId } },
          upsert: true,
        },
      })) as never,
      { ordered: false },
    );
  } else {
    await db
      .collection("wa_settings")
      .updateMany({ phone: { $in: phones } }, { $pull: { labels: labelId } } as never);
  }
  return NextResponse.json({ ok: true, count: phones.length });
}
