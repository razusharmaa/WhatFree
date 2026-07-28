import { getAppConfig } from "@/server/config/app-config";
import { isGrowthOn } from "@/server/config/features";
import { getWidget, widgetScript } from "@/server/growth/widget";
import { getLinkByCode } from "@/server/growth/links";

export const dynamic = "force-dynamic";

/**
 * PUBLIC embeddable widget script (#52): <script src="…/widget.js" defer></script>
 *
 * Served rather than bundled so a shop can restyle the button from this admin
 * without touching (or redeploying) their website. Cached briefly at the edge:
 * long enough to be cheap, short enough that a colour change shows up quickly.
 */
export async function GET() {
  const off = new Response("/* widget disabled */", {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
  if (!(await isGrowthOn())) return off;

  const [cfg, widget] = await Promise.all([getAppConfig(), getWidget()]);
  if (!widget.active || !cfg.businessNumber) return off;

  // Widget chats carry the tracked link's token so they show up in attribution
  // alongside QR codes and ads instead of looking organic.
  const link = widget.linkCode ? await getLinkByCode(widget.linkCode) : null;
  const token = link?.active ? `[#${link.code}]` : "";

  return new Response(widgetScript(widget, cfg.businessNumber, token), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=300",
      "Access-Control-Allow-Origin": "*", // embedded on other people's sites
    },
  });
}
