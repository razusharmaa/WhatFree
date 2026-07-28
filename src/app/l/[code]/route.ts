import { NextResponse } from "next/server";
import { getAppConfig } from "@/server/config/app-config";
import { isGrowthOn } from "@/server/config/features";
import { getLinkByCode, recordClick, waUrl } from "@/server/growth/links";

export const dynamic = "force-dynamic";

/**
 * PUBLIC click-to-chat redirect (#51): /l/<code> → wa.me.
 *
 * The hop exists purely so the click can be counted — WhatsApp gives the
 * business no referrer, so a bare wa.me link is unmeasurable. The redirect is
 * never delayed by the write: analytics must not slow down a customer.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;

  if (!(await isGrowthOn())) return NextResponse.json({ error: "not found" }, { status: 404 });

  const link = await getLinkByCode(code);
  if (!link || !link.active) {
    return NextResponse.json({ error: "This link is no longer active." }, { status: 404 });
  }

  const cfg = await getAppConfig();
  if (!cfg.businessNumber) {
    return NextResponse.json({ error: "No business number configured." }, { status: 503 });
  }

  recordClick(link.code).catch(() => {}); // fire-and-forget

  return NextResponse.redirect(waUrl(cfg.businessNumber, link), {
    status: 302, // temporary: the destination changes when the message is edited
    headers: { "Cache-Control": "no-store" }, // never cache a counted click
  });
}
