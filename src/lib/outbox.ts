// Per-chat optimistic outbox helpers (pure — safe on client and unit-tested).
//
// Lets an agent hit Send and immediately see the bubble pop in with a sending
// spinner, then switch to another customer (or press Back) while the previous
// message finishes delivering in the background. When the server responds with
// the real Mongo `_id`, the bubble swaps in place (spinner → ✓ tick) with zero
// flicker or duplicate rows on the next poll.
import type { Chat, Msg } from "@/components/inbox/types";

export type OutboxItem = {
  clientId: string;
  phone: string;
  msg: Msg;
  /** Set once the server confirms the send, so polls deduplicate by real DB id. */
  serverId?: string;
  /** Temporary blob: object URL to revoke once reconciled or discarded. */
  localBlobUrl?: string;
  retry?: () => void;
};

let seq = 0;

export function nextClientId(): string {
  seq += 1;
  return `local-${Date.now()}-${seq}`;
}

/** Build a client-only optimistic message bubble ready for immediate render. */
export function createOptimisticMsg(
  partial: Partial<Msg> & { text: string; type?: Msg["type"] },
  clientId = nextClientId(),
): Msg {
  return {
    id: clientId,
    direction: "out",
    by: "admin",
    type: partial.type || "text",
    author: partial.author || "",
    filename: partial.filename || "",
    fileSize: partial.fileSize || 0,
    buttons: partial.buttons || [],
    text: partial.text,
    mediaId: partial.mediaId || "",
    imageUrl: partial.imageUrl || "",
    createdAt: partial.createdAt || new Date().toISOString(),
    wamid: "",
    replyPreview: partial.replyPreview || "",
    forwarded: !!partial.forwarded,
    status: partial.type === "note" ? "sent" : "sending",
    statusError: "",
    reaction: "",
  };
}

const FUZZY_MATCH_WINDOW_MS = 15_000;

/**
 * 1-to-1 match an in-flight optimistic outbox item against a server message that
 * landed during an overlapping poll before POST /send returned `serverId`/`wamid`.
 */
function findFuzzyServerMatch(
  item: OutboxItem,
  serverMsgs: readonly Msg[],
  claimedServerIds: Set<string>,
): Msg | null {
  if (item.msg.status === "failed") return null;
  const itemMs = Date.parse(item.msg.createdAt);
  if (!Number.isFinite(itemMs)) return null;
  for (const s of serverMsgs) {
    if (claimedServerIds.has(s.id)) continue;
    if (s.direction !== "out" || s.by !== "admin") continue;
    if (s.type !== item.msg.type) continue;
    if (s.text !== item.msg.text) continue;
    if (item.msg.type === "document" && s.filename !== item.msg.filename) continue;
    const sMs = Date.parse(s.createdAt);
    if (Number.isFinite(sMs) && Math.abs(sMs - itemMs) <= FUZZY_MATCH_WINDOW_MS) {
      return s;
    }
  }
  return null;
}

/**
 * Merge server-fetched messages with any still-pending / failed / recently-sent
 * optimistic outbox items for the same chat without duplicates.
 */
export function mergeWithOutbox(serverMsgs: readonly Msg[], items: readonly OutboxItem[]): Msg[] {
  if (!items || items.length === 0) return [...serverMsgs];
  const serverIds = new Set(serverMsgs.map((m) => m.id));
  const serverWamids = new Set(serverMsgs.map((m) => m.wamid).filter(Boolean));
  const claimedServerIds = new Set<string>();

  // Reserve exact matches first so fuzzy matching never steals an already-matched row.
  for (const it of items) {
    if (it.serverId && serverIds.has(it.serverId)) claimedServerIds.add(it.serverId);
    if (it.msg.wamid && serverWamids.has(it.msg.wamid)) {
      const m = serverMsgs.find((s) => s.wamid === it.msg.wamid);
      if (m) claimedServerIds.add(m.id);
    }
  }

  const extra: Msg[] = [];
  for (const it of items) {
    if (it.serverId && serverIds.has(it.serverId)) continue;
    if (it.msg.wamid && serverWamids.has(it.msg.wamid)) continue;
    if (serverIds.has(it.msg.id)) continue;
    const fuzzy = !it.serverId ? findFuzzyServerMatch(it, serverMsgs, claimedServerIds) : null;
    if (fuzzy) {
      claimedServerIds.add(fuzzy.id);
      continue;
    }
    extra.push(it.msg);
  }
  if (extra.length === 0) return [...serverMsgs];
  return [...serverMsgs, ...extra].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Remove any outbox entries that have already landed in `serverMsgs`. */
export function pruneReconciledOutbox(
  items: readonly OutboxItem[],
  serverMsgs: readonly Msg[],
): { remaining: OutboxItem[]; pruned: OutboxItem[]; matchedServerIds: string[] } {
  if (items.length === 0) return { remaining: [], pruned: [], matchedServerIds: [] };
  const serverIds = new Set(serverMsgs.map((m) => m.id));
  const serverWamids = new Set(serverMsgs.map((m) => m.wamid).filter(Boolean));
  const claimedServerIds = new Set<string>();
  const remaining: OutboxItem[] = [];
  const pruned: OutboxItem[] = [];
  const matchedServerIds: string[] = [];

  for (const it of items) {
    if (it.serverId && serverIds.has(it.serverId)) {
      claimedServerIds.add(it.serverId);
      matchedServerIds.push(it.serverId);
      pruned.push(it);
      continue;
    }
    if (it.msg.wamid && serverWamids.has(it.msg.wamid)) {
      const m = serverMsgs.find((s) => s.wamid === it.msg.wamid);
      if (m) {
        claimedServerIds.add(m.id);
        matchedServerIds.push(m.id);
      }
      pruned.push(it);
      continue;
    }
    // Only fuzzy-prune items already confirmed by serverId-less responses? No: if
    // still "sending" and matched in serverMsgs, let mergeWithOutbox hide it while
    // keeping it until the POST response confirms so failures still surface.
    remaining.push(it);
  }
  return { remaining, pruned, matchedServerIds };
}

/**
 * Optimistically bump a chat row in the sidebar as soon as the agent sends,
 * so pressing Back immediately shows their reply at the top of the chat list.
 */
export function bumpChatPreview(
  chats: readonly Chat[],
  phone: string,
  preview: { lastText: string; lastAt: string },
): Chat[] {
  const idx = chats.findIndex((c) => c.phone === phone);
  if (idx === -1) return [...chats];
  const updated: Chat = {
    ...chats[idx],
    lastText: preview.lastText,
    lastAt: preview.lastAt,
    lastBy: "admin",
    count: chats[idx].count + 1,
    unread: 0,
  };
  return [updated, ...chats.slice(0, idx), ...chats.slice(idx + 1)];
}
