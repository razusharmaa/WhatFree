import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { tickDueCampaigns } from "@/server/campaigns/campaigns";
import { tickDueScheduledMessages } from "@/server/whatsapp/scheduled";
import { tickDueReminders } from "@/server/booking/booking-engine";
import { tickWeeklyReport } from "@/server/analytics/weekly-report";
import { refreshChatRollup, listChatRollups } from "@/server/inbox/chat-rollup";
import { newestIso } from "@/lib/wa-pricing";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Piggyback the scheduled-campaign AND scheduled-single-message due-checks on
  // this hot poll (each throttled to once per 30s in-process) — schedules fire
  // while anyone has the app open.
  tickDueCampaigns(new URL(req.url).origin);
  tickDueScheduledMessages();
  tickDueReminders(); // appointment reminders (Service H #50)
  tickWeeklyReport(); // weekly analytics digest (Service J #59)

  const db = await getDb();

  // Keep the per-chat rollup current, then read from it. This used to aggregate
  // the ENTIRE message collection on every poll — O(messages) on the hottest
  // endpoint in the app (3s at 100k messages). Now it's O(conversations).
  await refreshChatRollup().catch(() => {});

  const [chats, reads, metas] = await Promise.all([
    listChatRollups(200),
    db
      .collection("wa_reads")
      .find({}, { projection: { phone: 1, lastReadAt: 1 } })
      .toArray(),
    db
      .collection("wa_settings")
      .find({
        $or: [
          { customName: { $exists: true, $ne: "" } },
          { muted: true },
          { assignedTo: { $exists: true, $ne: "" } },
          { status: { $in: ["pending", "resolved"] } },
          { snoozeUntil: { $gt: "" } },
          { "labels.0": { $exists: true } },
          { "source.type": "ad" },
        ],
      })
      .toArray(),
  ]);

  const readMap = new Map(reads.map((r) => [r.phone, r.lastReadAt as string]));
  const metaMap = new Map(metas.map((m) => [m.phone, m]));

  return NextResponse.json({
    chats: chats.map((c) => {
      const lastRead = readMap.get(c._id) || "";
      const unread = (c.inTimes || []).filter((t) => t && t > lastRead).length;
      const meta = metaMap.get(c._id);
      // a custom name set in the inbox always wins over the WhatsApp profile name
      const name = meta?.customName || c.name || "";
      return {
        phone: c._id,
        name,
        lastText: c.lastText,
        lastAt: c.lastAt,
        lastBy: c.lastBy,
        count: c.count,
        unread,
        muted: !!meta?.muted,
        // team workflow (Service A): assignment, status, snooze
        assignedTo: (meta?.assignedTo as string) || "",
        status: meta?.status === "pending" || meta?.status === "resolved" ? meta.status : "open",
        snoozeUntil: (meta?.snoozeUntil as string) || "",
        labels: Array.isArray(meta?.labels) ? (meta.labels as string[]) : [],
        // Used by the Cloud API charge-guard modal (24h customer window & 72h CTWA ad window).
        lastInboundAt: newestIso(c.inTimes),
        adEntryAt:
          (meta?.source as { type?: string; at?: string } | undefined)?.type === "ad"
            ? String((meta?.source as { at?: string }).at || "")
            : "",
      };
    }),
  });
}
