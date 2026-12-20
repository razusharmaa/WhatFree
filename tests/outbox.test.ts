import { describe, it, expect } from "vitest";
import {
  bumpChatPreview,
  createOptimisticMsg,
  mergeWithOutbox,
  pruneReconciledOutbox,
  type OutboxItem,
} from "@/lib/outbox";
import type { Chat, Msg } from "@/components/inbox/types";

const makeServerMsg = (id: string, text: string, createdAt: string, wamid = ""): Msg => ({
  id,
  direction: "out",
  by: "admin",
  type: "text",
  author: "",
  filename: "",
  fileSize: 0,
  buttons: [],
  text,
  mediaId: "",
  imageUrl: "",
  createdAt,
  wamid,
  replyPreview: "",
  forwarded: false,
  status: "sent",
  statusError: "",
  reaction: "",
});

describe("optimistic outbox reconciliation", () => {
  it("creates sending text bubbles and sent private notes immediately", () => {
    const textMsg = createOptimisticMsg({ text: "On my way!" }, "local-1");
    expect(textMsg.id).toBe("local-1");
    expect(textMsg.status).toBe("sending");
    expect(textMsg.direction).toBe("out");

    const noteMsg = createOptimisticMsg({ type: "note", text: "VIP customer" }, "local-2");
    expect(noteMsg.type).toBe("note");
    expect(noteMsg.status).toBe("sent");
  });

  it("merges pending/failed outbox items in chronological order without duplicating reconciled rows", () => {
    const server = [
      makeServerMsg("srv-1", "Earlier", "2026-12-19T10:00:00.000Z", "wamid-1"),
      makeServerMsg("srv-2", "Already synced", "2026-12-19T10:01:00.000Z", "wamid-2"),
    ];
    const items: OutboxItem[] = [
      {
        clientId: "local-1",
        phone: "9779800000000",
        serverId: "srv-2",
        msg: createOptimisticMsg(
          { text: "Already synced", createdAt: "2026-12-19T10:01:00.000Z" },
          "local-1",
        ),
      },
      {
        clientId: "local-2",
        phone: "9779800000000",
        msg: createOptimisticMsg(
          { text: "Still sending", createdAt: "2026-12-19T10:02:00.000Z" },
          "local-2",
        ),
      },
    ];

    const merged = mergeWithOutbox(server, items);
    expect(merged.map((m) => m.id)).toEqual(["srv-1", "srv-2", "local-2"]);
  });

  it("prunes outbox entries once matched by serverId or wamid", () => {
    const server = [makeServerMsg("srv-9", "Hi", "2026-12-19T10:05:00.000Z", "wamid-9")];
    const items: OutboxItem[] = [
      {
        clientId: "local-a",
        phone: "9779800000000",
        serverId: "srv-9",
        msg: createOptimisticMsg({ text: "Hi" }, "local-a"),
      },
      {
        clientId: "local-b",
        phone: "9779800000000",
        msg: createOptimisticMsg({ text: "Second msg" }, "local-b"),
      },
    ];

    const { remaining, pruned } = pruneReconciledOutbox(items, server);
    expect(pruned.map((p) => p.clientId)).toEqual(["local-a"]);
    expect(remaining.map((r) => r.clientId)).toEqual(["local-b"]);
  });

  it("deduplicates an in-flight sending item against a server row from an overlapping poll (1-to-1)", () => {
    const server = [makeServerMsg("srv-50", "ok", "2026-12-19T10:10:01.000Z", "wamid-50")];
    const items: OutboxItem[] = [
      {
        clientId: "local-50",
        phone: "9779800000000",
        // serverId not yet received because POST /send response hasn't returned yet
        msg: createOptimisticMsg({ text: "ok", createdAt: "2026-12-19T10:10:00.000Z" }, "local-50"),
      },
      {
        clientId: "local-51",
        phone: "9779800000000",
        // A second intentional identical "ok" should NOT be hidden by the same server row
        msg: createOptimisticMsg({ text: "ok", createdAt: "2026-12-19T10:10:02.000Z" }, "local-51"),
      },
    ];

    const merged = mergeWithOutbox(server, items);
    expect(merged.map((m) => m.id)).toEqual(["srv-50", "local-51"]);
  });

  it("bumps the replied chat to the top of the sidebar immediately", () => {
    const mkChat = (phone: string, lastText: string): Chat => ({
      phone,
      name: phone,
      lastText,
      lastAt: "2026-12-19T09:00:00.000Z",
      lastBy: "customer",
      count: 3,
      unread: 2,
      muted: false,
      assignedTo: "",
      status: "open",
      snoozeUntil: "",
      labels: [],
    });

    const next = bumpChatPreview([mkChat("111", "First"), mkChat("222", "Second")], "222", {
      lastText: "Replying now",
      lastAt: "2026-12-19T10:00:00.000Z",
    });
    expect(next.map((c) => c.phone)).toEqual(["222", "111"]);
    expect(next[0].lastText).toBe("Replying now");
    expect(next[0].lastBy).toBe("admin");
    expect(next[0].unread).toBe(0);
    expect(next[0].count).toBe(4);
  });
});
