import { NextResponse } from "next/server";
import { isAuthed } from "@/server/auth/session";
import { getCloudinary } from "@/server/media/cloudinary";
import { getDb } from "@/server/db/mongo";

export const dynamic = "force-dynamic";

// One page of the media library. The client scrolls to request the next page
// via `cursor`, so the DOM (and each response) stays small no matter how many
// thousands of images the account holds — no more 500-image ceiling.
const PAGE_SIZE = 50;

type CldResource = {
  public_id: string;
  secure_url: string;
  bytes: number;
  created_at: string;
  width: number;
  height: number;
};

function folderOf(publicId: string) {
  return publicId.split("/")[0] === "whatsapp-templates" ? "templates" : "chat";
}

/** Cloudinary Search expression for a group (+ direction filter for chat). */
function folderExpr(group: string, type: string): string {
  if (group === "templates") return "folder:whatsapp-templates";
  if (type === "in") return "folder:whatsapp-inbound";
  if (type === "out") return "folder:whatsapp-outbound";
  return "(folder:whatsapp-inbound OR folder:whatsapp-outbound OR folder:whatsapp)";
}

/** Map Cloudinary sort choice -> Search API (field, direction). */
function sortOf(sort: string): [string, "asc" | "desc"] {
  if (sort === "old") return ["created_at", "asc"];
  if (sort === "big") return ["bytes", "desc"];
  return ["created_at", "desc"]; // "new"
}

/** Cloudinary account usage (plan credits + storage bytes), best-effort. */
async function readUsage() {
  try {
    const cld = await getCloudinary();
    const u = (await cld.api.usage()) as {
      plan?: string;
      credits?: { usage?: number; limit?: number; used_percent?: number };
      storage?: { usage?: number; limit?: number };
      objects?: { usage?: number };
    };
    return {
      plan: u.plan || "",
      creditsUsed: u.credits?.usage ?? null,
      creditsLimit: u.credits?.limit ?? null,
      creditsPercent: u.credits?.used_percent ?? null,
      storageBytes: u.storage?.usage ?? null,
      storageLimit: u.storage?.limit ?? null,
      objects: u.objects?.usage ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Look up the chat (contact + direction) for just this page's image URLs.
 * Targeted by the ~50 URLs in the page, so it never scans the whole collection.
 */
async function contactsForUrls(
  urls: string[],
): Promise<Map<string, { phone: string; name: string; direction: string }>> {
  const map = new Map<string, { phone: string; name: string; direction: string }>();
  if (!urls.length) return map;
  const db = await getDb();
  const rows = await db
    .collection("wachats")
    .find(
      { imageUrl: { $in: urls } },
      { projection: { imageUrl: 1, phone: 1, name: 1, direction: 1 } },
    )
    .toArray();
  const phones = [...new Set(rows.map((r) => r.phone).filter(Boolean))] as string[];

  const [names, custom] = await Promise.all([
    phones.length
      ? db
          .collection("wachats")
          .aggregate([
            { $match: { phone: { $in: phones }, direction: "in", name: { $ne: "" } } },
            { $group: { _id: "$phone", name: { $last: "$name" } } },
          ])
          .toArray()
      : Promise.resolve([]),
    phones.length
      ? db
          .collection("wa_settings")
          .find({ phone: { $in: phones }, customName: { $exists: true, $ne: "" } })
          .project({ phone: 1, customName: 1 })
          .toArray()
      : Promise.resolve([]),
  ]);
  const nameByPhone = new Map<string, string>(
    (names as { _id: string; name: string }[]).map((n) => [n._id, n.name]),
  );
  for (const c of custom as { phone: string; customName: string }[])
    nameByPhone.set(c.phone, c.customName);

  for (const r of rows) {
    if (!r.imageUrl || map.has(r.imageUrl)) continue;
    const phone = (r.phone as string) || "";
    map.set(r.imageUrl, {
      phone,
      name: nameByPhone.get(phone) || (r.name as string) || "",
      direction: (r.direction as string) || "",
    });
  }
  return map;
}

export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const sp = new URL(req.url).searchParams;
  const group = sp.get("group") === "templates" ? "templates" : "chat";
  const type = sp.get("type") || "all"; // all | in | out (chat only)
  const sort = sp.get("sort") || "new"; // new | old | big
  const cursor = sp.get("cursor") || "";

  const [field, dir] = sortOf(sort);

  let images: {
    publicId: string;
    url: string;
    bytes: number;
    createdAt: string;
    width: number;
    height: number;
    group: string;
    phone: string;
    name: string;
    direction: string;
  }[] = [];
  let nextCursor: string | null = null;
  let total: number | null = null;

  try {
    const cld = await getCloudinary();
    let q = cld.search
      .expression(folderExpr(group, type))
      .sort_by(field, dir)
      .max_results(PAGE_SIZE);
    if (cursor) q = q.next_cursor(cursor);
    const res = await q.execute();

    const resources = ((res.resources || []) as CldResource[]).filter(
      (r) => folderOf(r.public_id) === group,
    );
    nextCursor = (res.next_cursor as string) || null;
    total = typeof res.total_count === "number" ? res.total_count : null;

    const contacts =
      group === "chat" ? await contactsForUrls(resources.map((r) => r.secure_url)) : new Map();

    images = resources.map((r) => {
      const c = contacts.get(r.secure_url);
      return {
        publicId: r.public_id,
        url: r.secure_url,
        bytes: r.bytes,
        createdAt: r.created_at,
        width: r.width,
        height: r.height,
        group: folderOf(r.public_id),
        phone: c?.phone || "",
        name: c?.name || "",
        direction: c?.direction || "",
      };
    });
  } catch {
    return NextResponse.json({ error: "Could not list media" }, { status: 502 });
  }

  return NextResponse.json({
    images,
    nextCursor,
    total,
    // usage is only fetched on the first page (no cursor) to save an API call per scroll
    ...(cursor ? {} : { usage: await readUsage() }),
  });
}
