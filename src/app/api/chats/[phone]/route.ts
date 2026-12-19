import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { getSessionUser, requireRole } from "@/server/auth/session";
import { touchPresence, listViewers } from "@/server/inbox/conversation";
import { dropChatRollup, healIfEmpty } from "@/server/inbox/chat-rollup";
import { logAudit } from "@/server/audit/audit";

export const dynamic = "force-dynamic";

// Deletes an entire conversation's history. Destructive — editors and admins
// only; agents can read and reply but never wipe a chat.
export async function DELETE(_req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can delete a conversation" },
      { status: 403 },
    );
  }
  const { phone } = await ctx.params;
  const db = await getDb();
  const r = await db.collection("wachats").deleteMany({ phone });
  await db.collection("wa_reads").deleteOne({ phone });
  // The sidebar reads a rollup, so drop this chat's summary too — otherwise a
  // deleted conversation would linger in the list until something rebuilt it.
  await dropChatRollup(phone).catch(() => {});
  // Irreversible: the message history is gone. Record who did it (#70).
  await logAudit("chat.delete", { target: phone, detail: `${r.deletedCount} messages erased` });
  return NextResponse.json({ ok: true, deleted: r.deletedCount });
}

const PAGE = 30;

export async function GET(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { phone } = await ctx.params;
  const sp = new URL(req.url).searchParams;
  // `before` = load older messages created before this timestamp (for scroll-up paging).
  const before = sp.get("before");
  const db = await getDb();

  // Presence piggyback (#6): the poll that fetches messages also heartbeats
  // "I'm viewing (and maybe typing)" and learns who else is here — no extra
  // requests, no websockets. Only on live polls, never on history paging.
  let viewers: { username: string; name: string; typing: boolean }[] = [];
  if (!before) {
    const typing = sp.get("typing") === "1";
    [, viewers] = await Promise.all([
      touchPresence(db, phone, user.username, user.name || user.username, typing).catch(() => {}),
      listViewers(db, phone, user.username).catch(() => []),
    ]);
  }

  const query: Record<string, unknown> = { phone };
  if (before) query.createdAt = { $lt: before };

  // Fetch newest `PAGE`, then reverse so the client renders oldest→newest.
  // On live polls (not history paging), also fetch the contact's latest inbound
  // timestamp and ad-attribution source so the 24h charge guard is always exact.
  const [docs, lastInDoc, settingDoc] = await Promise.all([
    db.collection("wachats").find(query).sort({ createdAt: -1 }).limit(PAGE).toArray(),
    !before
      ? db
          .collection("wachats")
          .findOne(
            { phone, direction: "in", type: { $ne: "note" } },
            { sort: { createdAt: -1 }, projection: { createdAt: 1 } },
          )
      : Promise.resolve(null),
    !before
      ? db.collection("wa_settings").findOne({ phone }, { projection: { source: 1 } })
      : Promise.resolve(null),
  ]);

  // Self-heal a stale sidebar entry. The rollup is only pruned by this app's
  // own delete endpoint, so if messages disappear any OTHER way — a manual
  // database edit, a maintenance script, a restored backup — the summary row
  // survives and the chat list shows a conversation that opens empty.
  // Landing here with zero messages proves the summary is wrong, and the query
  // that proves it has already run, so the correction is free.
  if (!before && docs.length === 0) {
    await healIfEmpty(phone).catch(() => {});
  }

  const messages = docs.reverse();

  const adSource = settingDoc?.source as { type?: string; at?: string } | undefined;

  return NextResponse.json({
    hasMore: docs.length === PAGE,
    oldest: messages[0]?.createdAt || null,
    viewers,
    ...(!before
      ? {
          lastInboundAt: String(lastInDoc?.createdAt || ""),
          adEntryAt: adSource?.type === "ad" ? String(adSource.at || "") : "",
        }
      : {}),
    messages: messages.map((m) => ({
      id: String(m._id),
      direction: m.direction,
      by: m.by,
      type: m.type || "text",
      author: m.author || "", // who wrote a private note
      filename: m.filename || "",
      fileSize: m.fileSize || 0,
      buttons: Array.isArray(m.buttons) ? m.buttons : [],
      text: m.text,
      mediaId: m.mediaId || "",
      imageUrl: m.imageUrl || "",
      wamid: m.wamid || "",
      replyPreview: m.replyPreview || "",
      forwarded: !!m.forwarded,
      status: m.status || "",
      statusError: m.statusError || "",
      reaction: m.reaction || "",
      createdAt: m.createdAt,
    })),
  });
}
