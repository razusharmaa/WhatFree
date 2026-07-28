import { NextResponse } from "next/server";
import { isAuthed, requireRole } from "@/server/auth/session";
import { overview, agentPerformance, campaignAnalytics } from "@/server/analytics/analytics";
import {
  conversationCosts,
  saveBillingSettings,
  type BillingSettings,
} from "@/server/analytics/billing";
import { getWeeklyReport, setWeeklyReport } from "@/server/analytics/weekly-report";

export const dynamic = "force-dynamic";

// Analytics dashboard (#55–#58). Readable by the whole team — agents benefit
// from seeing response times too; only the cost RATES are editor-editable.
export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const raw = parseInt(new URL(req.url).searchParams.get("days") || "30", 10);
  const days = [7, 14, 30, 90].includes(raw) ? raw : 30;

  const [ov, agents, campaigns, costs, weekly] = await Promise.all([
    overview(days),
    agentPerformance(days),
    campaignAnalytics(),
    conversationCosts(6),
    getWeeklyReport(),
  ]);

  return NextResponse.json({ days, ...ov, agents, campaigns, costs, weekly });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can change cost settings" },
      { status: 403 },
    );
  }
  const body = (await req.json().catch(() => ({}))) as Partial<BillingSettings> & {
    weeklyReport?: boolean;
  };
  if (typeof body.weeklyReport === "boolean") {
    await setWeeklyReport(body.weeklyReport);
    return NextResponse.json({ ok: true, weekly: await getWeeklyReport() });
  }
  return NextResponse.json({ ok: true, settings: await saveBillingSettings(body) });
}
