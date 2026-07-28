import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import { getCampaignDetail, retryCampaign, rescheduleCampaign } from "@/server/campaigns/campaigns";

export const dynamic = "force-dynamic";

// Delivery report (#22): failed recipients + reasons for one campaign.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const { id } = await ctx.params;
  const detail = await getCampaignDetail(id);
  if (!detail) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(detail);
}

// Reschedule a scheduled campaign — or fire it now (#19).
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { scheduledAt?: string };
  try {
    const result = await rescheduleCampaign(
      id,
      String(body.scheduledAt || ""),
      new URL(req.url).origin,
    );
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

// Retry failed sends / resume a paused campaign (#22, #23).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const { id } = await ctx.params;
  try {
    const r = await retryCampaign(id, new URL(req.url).origin);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
