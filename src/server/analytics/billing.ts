import { getDb } from "@/server/db/mongo";

// ---------------------------------------------------------------------------
// Conversation-cost tracking (#58).
//
// Meta bills per 24-hour CONVERSATION, not per message, and each conversation
// has a category (marketing / utility / authentication / service). One doc per
// conversation id — a conversation produces many status events, so the write is
// an upsert keyed on that id, otherwise a chatty thread would look like dozens
// of billable conversations.
//
// Rates are NOT hardcoded: Meta's per-conversation price varies by country and
// changes over time. The shop enters its own rates; we do the counting.
// ---------------------------------------------------------------------------

export type BillingCategory = "marketing" | "utility" | "authentication" | "service";
export const BILLING_CATEGORIES: BillingCategory[] = [
  "marketing",
  "utility",
  "authentication",
  "service",
];

export type CategoryRates = Record<BillingCategory, number>;
export type BillingSettings = { currency: string; rates: CategoryRates };

export const DEFAULT_RATES: BillingSettings = {
  currency: "USD",
  rates: { marketing: 0, utility: 0, authentication: 0, service: 0 },
};

type StatusLike = {
  timestamp?: string;
  conversation?: { id?: string; origin?: { type?: string } };
  pricing?: { billable?: boolean; category?: string };
};

const asCategory = (v: unknown): BillingCategory =>
  BILLING_CATEGORIES.includes(String(v) as BillingCategory)
    ? (String(v) as BillingCategory)
    : "service";

/**
 * Record (once) that a billable conversation opened. Called for every status
 * event; the upsert makes repeats free.
 */
export async function recordBillableConversation(s: StatusLike): Promise<void> {
  const id = s.conversation?.id;
  if (!id || !s.pricing) return;

  const category = asCategory(s.pricing.category || s.conversation?.origin?.type);
  // Meta's timestamp is unix seconds; fall back to now when absent.
  const ts = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
  const at = Number.isFinite(ts.getTime()) ? ts : new Date();

  const db = await getDb();
  await db.collection("wa_billing").updateOne(
    { _id: id as never },
    {
      $setOnInsert: {
        category,
        billable: s.pricing.billable !== false,
        startedAt: at.toISOString(),
        month: at.toISOString().slice(0, 7), // YYYY-MM, for cheap grouping
      },
    },
    { upsert: true },
  );
}

export async function getBillingSettings(): Promise<BillingSettings> {
  const db = await getDb();
  const d = await db.collection("wa_config").findOne({ _id: "billing" as never });
  if (!d) return { ...DEFAULT_RATES, rates: { ...DEFAULT_RATES.rates } };
  const rates = { ...DEFAULT_RATES.rates };
  for (const c of BILLING_CATEGORIES) {
    const v = Number((d.rates as Record<string, unknown>)?.[c]);
    rates[c] = Number.isFinite(v) && v >= 0 ? v : 0;
  }
  return { currency: String(d.currency || "USD").slice(0, 8), rates };
}

export async function saveBillingSettings(
  input: Partial<BillingSettings>,
): Promise<BillingSettings> {
  const current = await getBillingSettings();
  const rates = { ...current.rates };
  for (const c of BILLING_CATEGORIES) {
    const v = Number(input.rates?.[c]);
    if (Number.isFinite(v) && v >= 0) rates[c] = Math.round(v * 10000) / 10000;
  }
  const merged: BillingSettings = {
    currency: String(input.currency ?? current.currency).slice(0, 8) || "USD",
    rates,
  };
  const db = await getDb();
  await db
    .collection("wa_config")
    .updateOne(
      { _id: "billing" as never },
      { $set: { ...merged, updatedAt: new Date().toISOString() } },
      { upsert: true },
    );
  return merged;
}

export type MonthCost = {
  month: string;
  byCategory: Record<BillingCategory, number>;
  total: number;
  estimated: number;
};

/** Billable conversations per month per category, plus estimated spend. */
export async function conversationCosts(
  months = 6,
): Promise<{ settings: BillingSettings; months: MonthCost[] }> {
  const db = await getDb();
  const settings = await getBillingSettings();

  const from = new Date();
  from.setUTCMonth(from.getUTCMonth() - (months - 1), 1);
  const rows = await db
    .collection("wa_billing")
    .aggregate([
      { $match: { billable: { $ne: false }, month: { $gte: from.toISOString().slice(0, 7) } } },
      { $group: { _id: { month: "$month", category: "$category" }, n: { $sum: 1 } } },
    ])
    .toArray();

  const byMonth = new Map<string, MonthCost>();
  for (const r of rows) {
    const id = r._id as { month: string; category: string };
    const entry = byMonth.get(id.month) || {
      month: id.month,
      byCategory: { marketing: 0, utility: 0, authentication: 0, service: 0 },
      total: 0,
      estimated: 0,
    };
    const cat = asCategory(id.category);
    entry.byCategory[cat] += r.n as number;
    entry.total += r.n as number;
    byMonth.set(id.month, entry);
  }

  for (const m of byMonth.values()) {
    m.estimated =
      Math.round(
        BILLING_CATEGORIES.reduce((sum, c) => sum + m.byCategory[c] * settings.rates[c], 0) * 100,
      ) / 100;
  }

  return {
    settings,
    months: [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month)),
  };
}
