import webpush from "web-push";
import { getDb } from "@/server/db/mongo";
import { getAppConfig } from "@/server/config/app-config";
import { overview } from "@/server/analytics/analytics";

// Weekly summary (#59). Delivered as a push digest rather than email: this app
// already owns push subscriptions and VAPID keys, so there's no SMTP provider
// to configure, no deliverability to babysit, and it lands on the phone of the
// person who actually runs the inbox.

const WEEK_MS = 7 * 86_400_000;

type ReportState = { lastSentAt?: string; enabled?: boolean };

async function getState(): Promise<ReportState> {
  const db = await getDb();
  return ((await db.collection("wa_config").findOne({ _id: "weeklyReport" as never })) ||
    {}) as ReportState;
}

export async function setWeeklyReport(enabled: boolean): Promise<void> {
  const db = await getDb();
  await db
    .collection("wa_config")
    .updateOne({ _id: "weeklyReport" as never }, { $set: { enabled } }, { upsert: true });
}

export async function getWeeklyReport(): Promise<{ enabled: boolean; lastSentAt: string }> {
  const s = await getState();
  return { enabled: s.enabled === true, lastSentAt: s.lastSentAt || "" };
}

/**
 * Send the digest if a week has passed. Claims the slot BEFORE sending so two
 * server instances ticking at once can't both deliver it.
 */
export async function sendWeeklyReportIfDue(now = Date.now()): Promise<boolean> {
  const db = await getDb();
  const state = await getState();
  if (state.enabled !== true) return false;

  const last = state.lastSentAt ? new Date(state.lastSentAt).getTime() : 0;
  if (last && now - last < WEEK_MS) return false;

  const claim = await db.collection("wa_config").updateOne(
    {
      _id: "weeklyReport" as never,
      enabled: true,
      $or: [{ lastSentAt: { $exists: false } }, { lastSentAt: state.lastSentAt || "" }],
    },
    { $set: { lastSentAt: new Date(now).toISOString() } },
  );
  if (claim.modifiedCount === 0) return false; // another instance got there first

  const cfg = await getAppConfig();
  if (!cfg.vapidPublicKey || !cfg.vapidPrivateKey) return false;

  const { kpis } = await overview(7);
  const reply = kpis.medianFirstResponseMin;
  const replyText =
    reply === null ? "—" : reply < 60 ? `${Math.round(reply)}m` : `${(reply / 60).toFixed(1)}h`;
  const body =
    `${kpis.conversations} conversations · ${kpis.received} in / ${kpis.sent} out · ` +
    `median first reply ${replyText} · ${kpis.newContacts} new contacts`;

  const rawContact = (cfg.webpushContact || "").trim();
  const contact = !rawContact
    ? "mailto:admin@example.com"
    : rawContact.startsWith("mailto:")
      ? rawContact
      : `mailto:${rawContact}`;
  webpush.setVapidDetails(contact, cfg.vapidPublicKey, cfg.vapidPrivateKey);

  const subs = await db.collection("wa_push_subs").find({}).limit(200).toArray();
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: s.keys } as never,
          JSON.stringify({
            title: "Your week on WhatsApp",
            body,
            tag: "wa-weekly",
            url: "/admin/analytics",
          }),
        );
      } catch {
        /* a dead subscription must not stop the rest */
      }
    }),
  );
  return true;
}

/** Throttled tick, piggybacked on the chats poll like the other schedulers. */
let lastTick = 0;
export function tickWeeklyReport(): void {
  if (Date.now() - lastTick < 60 * 60_000) return; // hourly is plenty for a weekly job
  lastTick = Date.now();
  sendWeeklyReportIfDue().catch(() => {});
}
