// Shared UI types for the inbox. These mirror the shapes returned by the
// `/api/*` routes and are the contract between the inbox shell, its panels,
// hooks, and dialogs.

/** Conversation workflow status (Service A). */
export type ChatStatus = "open" | "pending" | "resolved";

/** A conversation row in the sidebar list. */
export type Chat = {
  phone: string;
  name: string;
  lastText: string;
  lastAt: string;
  lastBy: string;
  count: number;
  unread: number;
  muted: boolean;
  assignedTo: string; // username of the owning agent, "" = unassigned
  status: ChatStatus;
  snoozeUntil: string; // ISO; "" = not snoozed
  labels: string[]; // label ids applied to this conversation
  lastInboundAt?: string; // ISO timestamp of the customer's latest message (24h window)
  adEntryAt?: string; // ISO timestamp of Click-to-WhatsApp ad entry (72h free window)
};

/** A custom filter label. Public = shared with the whole team; private = only its owner sees it. */
export type Label = {
  id: string;
  name: string;
  color: string;
  scope: "public" | "private";
  owner: string;
};

/** A teammate that chats can be assigned to. */
export type Teammate = { username: string; name: string; role: string };

/** Another agent currently viewing/typing in the open conversation. */
export type Viewer = { username: string; name: string; typing: boolean };

/** Sidebar filter tabs: built-in workflow tabs, or "label:<id>" for a label chip. */
export type ChatFilter =
  "all" | "unread" | "mine" | "unassigned" | "pending" | "resolved" | "snoozed" | `label:${string}`;

/** Business-hours / auto-message settings (greeting + away + commerce). */
export type Biz = {
  greetingOn: boolean;
  greetingText: string;
  greetingButtons: string[]; // up to 3 quick-reply buttons on the greeting
  awayOn: boolean;
  awayText: string;
  awayStart: string;
  awayEnd: string;
  timezone: string;
  paymentNote: string; // appended to unpaid order confirmations (#46)
};

/** AI auto-reply integration config, as shown in the AI dialog. */
export type AiCfg = {
  mode: "off" | "n8n" | "webhook" | "direct";
  url: string;
  authHeader: string;
  fallback: string;
  sendFallbackOnError: boolean;
  timeoutMs: number;
};

/** Aggregate metrics for the stats dialog. */
export type Stats = {
  conversations: number;
  received: number;
  botSent: number;
  adminSent: number;
  perDay: { day: string; messages: number }[];
};

/** Media + links extracted from a single conversation. `id` = source message (for jump-to-chat). */
export type MediaData = {
  images: { id: string; src: string; caption: string; createdAt: string }[];
  links: { id: string; url: string; createdAt: string }[];
};

/** An approved Meta message template (for broadcasts). */
export type MetaTpl = {
  name: string;
  language: string;
  category: string;
  body: string;
  varCount: number;
};

/** A broadcast campaign with live per-status counts. */
export type Campaign = {
  id: string;
  name: string;
  template: string;
  total: number;
  status: string;
  createdAt: string;
  scheduledAt: string; // ISO when scheduled, else ""
  pending: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
};

/** A single chat message (inbound, outbound, or an internal note). */
export type Msg = {
  id: string;
  direction: "in" | "out";
  by: "customer" | "bot" | "admin";
  type: "text" | "image" | "document" | "audio" | "video" | "sticker" | "note" | "other";
  author: string; // who wrote a private note ("" for normal messages)
  filename: string; // original file name for documents ("" otherwise)
  fileSize: number; // bytes, when known (0 otherwise)
  buttons: string[]; // quick-reply buttons this outbound message carried
  text: string;
  mediaId: string;
  imageUrl: string;
  createdAt: string;
  wamid: string;
  replyPreview: string;
  forwarded: boolean;
  status: string;
  statusError: string;
  reaction: string;
};

/** A saved quick-reply template. */
export type Tpl = {
  id: string;
  shortcut: string;
  title: string;
  type: "text" | "image";
  text: string;
  imageUrl: string;
  enabled: boolean; // disabled templates never appear in the "/" popup while chatting
};

/** A search hit (global sidebar search and in-chat search). */
export type Hit = {
  id: string; // message id — in-chat search jumps to it
  phone: string;
  name: string;
  text: string;
  createdAt: string;
  by: string;
};

/** Gesture actions available on a message bubble. */
export type MsgAction = "menu" | "reply" | "forward";
