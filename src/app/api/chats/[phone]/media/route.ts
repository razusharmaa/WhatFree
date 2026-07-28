import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";

const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])/g;
const PAGE = 30;

// "Media, links and docs" for one conversation — cursor-paginated per tab so
// huge chats never load everything at once. `before` (ISO) walks older;
// `total` comes only with the first page.
//   GET ?tab=media|links[&before=<iso>]
//   → { items, nextBefore, hasMore, total? }
export async function GET(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const sp = new URL(req.url).searchParams;
  const tab = sp.get("tab") === "links" ? "links" : "media";
  const before = sp.get("before") || "";
  const db = await getDb();

  if (tab === "media") {
    const filter: Record<string, unknown> = {
      phone,
      type: "image",
      ...(before ? { createdAt: { $lt: before } } : {}),
    };
    const [docs, total] = await Promise.all([
      db
        .collection("wachats")
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(PAGE)
        .project({ imageUrl: 1, mediaId: 1, text: 1, createdAt: 1 })
        .toArray(),
      before
        ? Promise.resolve(null)
        : db.collection("wachats").countDocuments({ phone, type: "image" }),
    ]);
    const items = docs
      .map((i) => ({
        id: String(i._id),
        src: i.imageUrl || (i.mediaId ? `/api/media/${i.mediaId}` : ""),
        caption: i.text || "",
        createdAt: i.createdAt as string,
      }))
      .filter((i) => i.src);
    return NextResponse.json({
      items,
      nextBefore: docs.length > 0 ? docs[docs.length - 1].createdAt : "",
      hasMore: docs.length === PAGE,
      ...(total === null ? {} : { total }),
    });
  }

  // links tab: page over link-carrying messages; one message can hold several URLs
  const filter: Record<string, unknown> = {
    phone,
    text: { $regex: "https?://" },
    type: { $ne: "note" },
    ...(before ? { createdAt: { $lt: before } } : {}),
  };
  const [msgs, total] = await Promise.all([
    db
      .collection("wachats")
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(PAGE)
      .project({ text: 1, createdAt: 1 })
      .toArray(),
    before
      ? Promise.resolve(null)
      : db
          .collection("wachats")
          .countDocuments({ phone, text: { $regex: "https?://" }, type: { $ne: "note" } }),
  ]);
  const items: { id: string; url: string; createdAt: string }[] = [];
  for (const m of msgs) {
    for (const url of String(m.text).match(URL_RE) || []) {
      items.push({ id: String(m._id), url, createdAt: m.createdAt as string });
    }
  }
  return NextResponse.json({
    items, // client dedupes across pages by URL
    nextBefore: msgs.length > 0 ? msgs[msgs.length - 1].createdAt : "",
    hasMore: msgs.length === PAGE,
    ...(total === null ? {} : { total }),
  });
}
