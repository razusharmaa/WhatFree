// Broadcast campaigns. Creating a campaign resolves the eligible audience
// (everyone who has messaged us, minus blocked / opted-out), stores one
// `wa_campaign_msgs` row per recipient, and hands off to a self-chaining send
// worker. Delivery status for each row is updated later by the webhook pipeline.
//
// The `/api/campaigns` routes are thin adapters over this module; request-bound
// concerns (auth, request origin for self-chaining) stay in the route handlers.
import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { getAppConfig } from "@/server/config/app-config";
import { refreshChatRollup, phonesWithInbound } from "@/server/inbox/chat-rollup";

// Internal key that authenticates the self-chaining send worker. Kept SEPARATE
// from the Meta webhook verify token: it's an explicit override (INTERNAL_WORKER_KEY)
// when set, otherwise a high-entropy value derived from the deploy secret — both
// sides compute the same value with no persistence/cache race.
async function getWorkerKey(): Promise<string> {
  const { workerKey } = await getAppConfig();
  if (workerKey) return workerKey;
  return crypto
    .createHash("sha256")
    .update(
      (process.env.AUTH_SECRET || process.env.MONGODB_URI || "insecure-dev") + ":campaign-worker",
    )
    .digest("hex");
}

const BATCH = 20;
const GAP_MS = 300;
const MAX_RECIPIENTS = 1000;

export type CampaignSummary = {
  id: string;
  name: string;
  template: string;
  total: number;
  status: string;
  createdAt: string;
  scheduledAt: string; // ISO when status === "scheduled", else ""
  pending: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
};

export type NewCampaign = {
  templateName?: string;
  language?: string;
  // "attribute" personalizes {{1}} from each contact's CRM attribute —
  // varText then holds the attribute key (e.g. "city").
  varMode?: "none" | "name" | "custom" | "attribute";
  varText?: string;
  // audience: everyone, pasted numbers, or every contact carrying a label
  recipients?: "all" | string[] | `label:${string}`;
  // ISO timestamp → campaign waits as "scheduled" and fires itself when due
  scheduledAt?: string;
};

/** The 10 most recent campaigns, each with live per-status counts. */
export async function listCampaigns(): Promise<CampaignSummary[]> {
  const db = await getDb();
  const [camps, counts] = await Promise.all([
    db.collection("wa_campaigns").find({}).sort({ createdAt: -1 }).limit(10).toArray(),
    db
      .collection("wa_campaign_msgs")
      .aggregate([{ $group: { _id: { c: "$campaignId", s: "$status" }, n: { $sum: 1 } } }])
      .toArray(),
  ]);
  const byCamp = new Map<string, Record<string, number>>();
  for (const c of counts) {
    const key = String(c._id.c);
    if (!byCamp.has(key)) byCamp.set(key, {});
    byCamp.get(key)![c._id.s as string] = c.n;
  }
  return camps.map((c) => {
    const s = byCamp.get(String(c._id)) || {};
    return {
      id: String(c._id),
      name: c.name,
      template: c.templateName,
      total: c.total,
      status: c.status,
      createdAt: c.createdAt,
      scheduledAt: c.status === "scheduled" ? (c.scheduledAt as string) || "" : "",
      pending: (s.pending || 0) + (s.sending || 0),
      sent: s.sent || 0,
      delivered: s.delivered || 0,
      read: s.read || 0,
      failed: s.failed || 0,
    };
  });
}

/**
 * Create a campaign and kick off the send worker.
 * @param origin request origin, used to self-invoke the worker endpoint.
 * @throws Error with a user-facing message when the template or audience is invalid.
 */
export async function createCampaign(
  b: NewCampaign,
  origin: string,
): Promise<{ id: string; total: number }> {
  if (!b.templateName || !b.language) throw new Error("template required");
  const db = await getDb();

  // Resolve recipients: everyone who has messaged, a label audience (#20),
  // or pasted numbers — always minus blocked/opted-out.
  let phones: string[] = [];
  if (b.recipients === "all" || !b.recipients) {
    // From the rollup, not wachats.distinct("phone") — that full-scans every
    // message and returns one BSON array that hard-fails at 16MB.
    // Over-fetch: blocked/opted-out are removed below, and they used to be
    // removed BEFORE the cap applied, so taking exactly MAX here would quietly
    // shrink a full-size broadcast. Newest chatters come first.
    await refreshChatRollup().catch(() => {});
    phones = await phonesWithInbound(MAX_RECIPIENTS * 4);
  } else if (typeof b.recipients === "string" && b.recipients.startsWith("label:")) {
    const labelId = b.recipients.slice(6);
    phones = (
      await db.collection("wa_settings").find({ labels: labelId }).project({ phone: 1 }).toArray()
    ).map((d) => d.phone as string);
    if (phones.length === 0) throw new Error("No contacts carry that label yet");
  } else if (Array.isArray(b.recipients)) {
    phones = [
      ...new Set(
        b.recipients.map((p) => String(p).replace(/[^\d]/g, "")).filter((p) => p.length >= 8),
      ),
    ];
  }
  const excluded = await db
    .collection("wa_settings")
    .find({ $or: [{ blocked: true }, { optedOut: true }] })
    .project({ phone: 1 })
    .toArray();
  const skip = new Set(excluded.map((e) => e.phone));
  phones = phones.filter((p) => !skip.has(p)).slice(0, MAX_RECIPIENTS);
  if (phones.length === 0)
    throw new Error("No eligible recipients (blocked/opted-out are excluded)");

  // Scheduled (#19)? Park the campaign — the due-tick fires it later.
  const schedAt =
    b.scheduledAt && !Number.isNaN(Date.parse(b.scheduledAt)) ? new Date(b.scheduledAt) : null;
  const scheduled = !!schedAt && schedAt.getTime() > Date.now() + 30_000;

  const camp = await db.collection("wa_campaigns").insertOne({
    name: `${b.templateName} · ${new Date().toLocaleDateString("en-GB")}`,
    templateName: b.templateName,
    language: b.language,
    varMode: b.varMode || "none",
    varText: (b.varText || "").slice(0, 200),
    total: phones.length,
    status: scheduled ? "scheduled" : "sending",
    ...(scheduled ? { scheduledAt: schedAt!.toISOString() } : {}),
    createdAt: new Date().toISOString(),
  });
  await db.collection("wa_campaign_msgs").insertMany(
    phones.map((phone) => ({
      campaignId: camp.insertedId,
      phone,
      status: "pending",
      createdAt: new Date().toISOString(),
    })),
  );

  if (!scheduled) await kickWorker(String(camp.insertedId), origin);
  return { id: String(camp.insertedId), total: phones.length };
}

// ---------------------------------------------------------------------------
// Scheduled campaigns (#19): fire everything whose time has come. Called from
// hot request paths (campaign list, chat polling) with an in-process throttle,
// so schedules fire while anyone has the app open — no external cron needed.
// ---------------------------------------------------------------------------
let lastDueCheck = 0;

export async function startDueCampaigns(origin: string): Promise<number> {
  const db = await getDb();
  const due = await db
    .collection("wa_campaigns")
    .find({ status: "scheduled", scheduledAt: { $lte: new Date().toISOString() } })
    .project({ _id: 1 })
    .toArray();
  for (const c of due) {
    // Claim atomically so two concurrent ticks never double-start one campaign.
    const r = await db
      .collection("wa_campaigns")
      .updateOne({ _id: c._id, status: "scheduled" }, { $set: { status: "sending" } });
    if (r.modifiedCount > 0) await kickWorker(String(c._id), origin);
  }
  return due.length;
}

/** Cheap fire-and-forget due-check, at most once per 30s per server process. */
export function tickDueCampaigns(origin: string): void {
  if (Date.now() - lastDueCheck < 30_000) return;
  lastDueCheck = Date.now();
  startDueCampaigns(origin).catch(() => {});
}

/** Cancel a campaign: mark remaining pending recipients failed and stop the worker. */
export async function cancelCampaign(id: string): Promise<void> {
  if (!id || !ObjectId.isValid(id)) throw new Error("invalid id");
  const db = await getDb();
  await db
    .collection("wa_campaign_msgs")
    .updateMany(
      { campaignId: new ObjectId(id), status: "pending" },
      { $set: { status: "failed", statusError: "canceled" } },
    );
  await db
    .collection("wa_campaigns")
    .updateOne({ _id: new ObjectId(id) }, { $set: { status: "canceled" } });
}

/**
 * Send one batch of a campaign's pending recipients, spaced out, then chain the
 * next batch (or mark the campaign done). Idempotent per row via a claim update.
 * @param origin request origin, used to self-invoke the next batch.
 */
export async function processCampaignBatch(
  campaignId: string,
  origin: string,
): Promise<{ processed: number; remaining: number; done?: boolean }> {
  if (!campaignId || !ObjectId.isValid(campaignId)) throw new Error("invalid campaign");
  const cid = new ObjectId(campaignId);
  const cfg = await getAppConfig();
  const db = await getDb();

  const camp = await db.collection("wa_campaigns").findOne({ _id: cid });
  if (!camp || ["canceled", "paused", "scheduled"].includes(camp.status)) {
    return { processed: 0, remaining: 0, done: true };
  }

  const msgs = db.collection("wa_campaign_msgs");

  // Pre-compute the per-recipient {{1}} value: display name, or a CRM
  // attribute (varText = attribute key, e.g. "city").
  let nameMap = new Map<string, string>();
  if (camp.varMode === "name") {
    const [profiles, custom] = await Promise.all([
      db
        .collection("wachats")
        .aggregate([
          { $match: { direction: "in", name: { $ne: "" } } },
          { $group: { _id: "$phone", name: { $last: "$name" } } },
        ])
        .toArray(),
      db
        .collection("wa_settings")
        .find({ customName: { $exists: true, $ne: "" } })
        .project({ phone: 1, customName: 1 })
        .toArray(),
    ]);
    nameMap = new Map(profiles.map((p) => [p._id as string, p.name as string]));
    for (const c of custom) nameMap.set(c.phone, c.customName);
  } else if (camp.varMode === "attribute" && camp.varText) {
    const key = String(camp.varText);
    const docs = await db
      .collection("wa_settings")
      .find({ [`attributes.${key}`]: { $exists: true, $ne: "" } })
      .project({ phone: 1, [`attributes.${key}`]: 1 })
      .toArray();
    nameMap = new Map(
      docs.map((d) => [
        d.phone as string,
        ((d.attributes as Record<string, string>) || {})[key] || "",
      ]),
    );
  }

  let processed = 0;
  // Quality protection (#23): a run of consecutive Meta rejections usually
  // means rate limiting or a quality flag on the number — keep blasting and
  // Meta may restrict the account. Pause the campaign instead; Retry resumes.
  let consecutiveFails = 0;
  const PAUSE_AFTER = 5;
  for (let i = 0; i < BATCH; i++) {
    const claim = await msgs.findOneAndUpdate(
      { campaignId: cid, status: "pending" },
      { $set: { status: "sending" } },
      { returnDocument: "after" },
    );
    const doc = claim && ("value" in claim ? claim.value : claim);
    if (!doc) break;
    processed++;

    const varValue =
      camp.varMode === "name" || camp.varMode === "attribute"
        ? nameMap.get(doc.phone) || "there"
        : camp.varMode === "custom"
          ? camp.varText || ""
          : "";

    const payload: Record<string, unknown> = {
      messaging_product: "whatsapp",
      to: doc.phone,
      type: "template",
      template: {
        name: camp.templateName,
        language: { code: camp.language },
        ...(camp.varMode !== "none" && varValue
          ? { components: [{ type: "body", parameters: [{ type: "text", text: varValue }] }] }
          : {}),
      },
    };

    try {
      const r = await fetch(`https://graph.facebook.com/v21.0/${cfg.whatsappPhoneId}/messages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.whatsappToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        consecutiveFails = 0;
        const wamid = d?.messages?.[0]?.id || "";
        await msgs.updateOne({ _id: doc._id }, { $set: { status: "sent", statusRank: 1, wamid } });
        await db.collection("wachats").insertOne({
          phone: doc.phone,
          name: "",
          direction: "out",
          by: "admin",
          type: "text",
          mediaId: "",
          text: `📢 ${camp.templateName}${camp.varMode === "custom" && camp.varText ? ` — ${camp.varText}` : ""}`,
          wamid,
          status: "sent",
          statusRank: 1,
          campaignId: String(cid),
          createdAt: new Date().toISOString(),
        });
      } else {
        consecutiveFails++;
        await msgs.updateOne(
          { _id: doc._id },
          {
            $set: {
              status: "failed",
              statusRank: 4,
              statusError: (d?.error?.message || "send failed").slice(0, 200),
            },
          },
        );
      }
    } catch (e) {
      consecutiveFails++;
      await msgs.updateOne(
        { _id: doc._id },
        {
          $set: {
            status: "failed",
            statusRank: 4,
            statusError: String((e as Error).message).slice(0, 200),
          },
        },
      );
    }

    if (consecutiveFails >= PAUSE_AFTER) {
      await db.collection("wa_campaigns").updateOne(
        { _id: cid, status: "sending" },
        {
          $set: {
            status: "paused",
            pausedReason: `${PAUSE_AFTER} sends failed in a row — check the errors, then Resume`,
          },
        },
      );
      return {
        processed,
        remaining: await msgs.countDocuments({ campaignId: cid, status: "pending" }),
      };
    }

    await new Promise((res) => setTimeout(res, GAP_MS));
  }

  const remaining = await msgs.countDocuments({ campaignId: cid, status: "pending" });
  if (remaining > 0 && processed > 0) {
    await kickWorker(campaignId, origin); // chain the next batch
  } else if (remaining === 0) {
    await db
      .collection("wa_campaigns")
      .updateOne({ _id: cid, status: { $ne: "canceled" } }, { $set: { status: "done" } });
  }
  return { processed, remaining };
}

/** Fire-and-forget invoke of the send-worker endpoint, self-authenticated with the internal key. */
async function kickWorker(campaignId: string, origin: string) {
  const workerKey = await getWorkerKey();
  fetch(`${origin}/api/campaigns/process`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-worker-key": workerKey },
    body: JSON.stringify({ campaignId }),
  }).catch(() => {});
}

/**
 * Reschedule a parked campaign (#19): move its fire time, or fire immediately
 * when the new time is (near) now. Only "scheduled" campaigns can be moved.
 */
export async function rescheduleCampaign(
  id: string,
  scheduledAt: string,
  origin: string,
): Promise<"rescheduled" | "sent-now"> {
  if (!id || !ObjectId.isValid(id)) throw new Error("invalid id");
  const t = Date.parse(scheduledAt);
  if (Number.isNaN(t)) throw new Error("Invalid time");

  const db = await getDb();
  const cid = new ObjectId(id);
  const camp = await db.collection("wa_campaigns").findOne({ _id: cid });
  if (!camp) throw new Error("Campaign not found");
  if (camp.status !== "scheduled") throw new Error("Only scheduled campaigns can be rescheduled");

  // New time is now (or past) → fire immediately. Atomic claim, like the due-tick.
  if (t <= Date.now() + 30_000) {
    const r = await db
      .collection("wa_campaigns")
      .updateOne(
        { _id: cid, status: "scheduled" },
        { $set: { status: "sending" }, $unset: { scheduledAt: "" } },
      );
    if (r.modifiedCount > 0) await kickWorker(id, origin);
    return "sent-now";
  }

  await db
    .collection("wa_campaigns")
    .updateOne(
      { _id: cid, status: "scheduled" },
      { $set: { scheduledAt: new Date(t).toISOString() } },
    );
  return "rescheduled";
}

/** Delivery report (#22): campaign meta + the failed recipients with reasons. */
export async function getCampaignDetail(id: string): Promise<{
  id: string;
  name: string;
  status: string;
  pausedReason: string;
  scheduledAt: string;
  failed: { phone: string; error: string }[];
} | null> {
  if (!id || !ObjectId.isValid(id)) return null;
  const db = await getDb();
  const camp = await db.collection("wa_campaigns").findOne({ _id: new ObjectId(id) });
  if (!camp) return null;
  const failed = await db
    .collection("wa_campaign_msgs")
    .find({ campaignId: camp._id, status: "failed" })
    .project({ phone: 1, statusError: 1 })
    .limit(50)
    .toArray();
  return {
    id,
    name: camp.name as string,
    status: camp.status as string,
    pausedReason: (camp.pausedReason as string) || "",
    scheduledAt: (camp.scheduledAt as string) || "",
    failed: failed.map((f) => ({
      phone: f.phone as string,
      error: (f.statusError as string) || "failed",
    })),
  };
}

/**
 * Retry / resume (#22, #23): failed rows go back to pending (canceled rows
 * stay), the campaign returns to "sending", and the worker restarts.
 */
export async function retryCampaign(id: string, origin: string): Promise<{ retried: number }> {
  if (!id || !ObjectId.isValid(id)) throw new Error("invalid id");
  const db = await getDb();
  const cid = new ObjectId(id);
  const camp = await db.collection("wa_campaigns").findOne({ _id: cid });
  if (!camp) throw new Error("Campaign not found");
  if (camp.status === "canceled") throw new Error("Canceled campaigns can't be retried");

  const r = await db
    .collection("wa_campaign_msgs")
    .updateMany(
      { campaignId: cid, status: "failed", statusError: { $ne: "canceled" } },
      { $set: { status: "pending" }, $unset: { statusError: "" } },
    );
  const pending = await db
    .collection("wa_campaign_msgs")
    .countDocuments({ campaignId: cid, status: "pending" });
  if (pending === 0) throw new Error("Nothing left to retry");

  await db
    .collection("wa_campaigns")
    .updateOne({ _id: cid }, { $set: { status: "sending" }, $unset: { pausedReason: "" } });
  await kickWorker(id, origin);
  return { retried: r.modifiedCount };
}

/** True when the caller presented the internal worker key (used for self-chaining). */
export async function isWorkerKey(key: string | null): Promise<boolean> {
  if (!key) return false;
  const workerKey = await getWorkerKey();
  // constant-time compare (both are fixed-length hex/derived strings)
  if (key.length !== workerKey.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(key), Buffer.from(workerKey));
  } catch {
    return false;
  }
}
