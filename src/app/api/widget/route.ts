import { NextResponse } from "next/server";
import { isAuthed, requireRole } from "@/server/auth/session";
import { growthOffResponse } from "@/server/config/features";
import { getBaseUrl } from "@/server/config/base-url";
import { getAppConfig } from "@/server/config/app-config";
import { getWidget, saveWidget, type WidgetConfig } from "@/server/growth/widget";

export const dynamic = "force-dynamic";

// Website chat widget config (#52).
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await growthOffResponse();
  if (off) return off;
  const [widget, baseUrl, cfg] = await Promise.all([getWidget(), getBaseUrl(), getAppConfig()]);
  return NextResponse.json({ widget, baseUrl, businessNumber: cfg.businessNumber });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can manage the widget" },
      { status: 403 },
    );
  }
  const off = await growthOffResponse();
  if (off) return off;
  const body = (await req.json().catch(() => ({}))) as Partial<WidgetConfig>;
  return NextResponse.json({ ok: true, widget: await saveWidget(body) });
}
