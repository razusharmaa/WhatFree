import { NextResponse } from "next/server";
import { isAuthed, requireRole } from "@/server/auth/session";
import { growthOffResponse } from "@/server/config/features";
import { getAppConfig } from "@/server/config/app-config";
import { getBaseUrl } from "@/server/config/base-url";
import { listLinks, createLink, type LinkInput } from "@/server/growth/links";
import { sourceStats } from "@/server/growth/attribution";

export const dynamic = "force-dynamic";

// Tracked links + QR codes (#51) and where leads came from (#54).
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await growthOffResponse();
  if (off) return off;

  const [links, stats, baseUrl, cfg] = await Promise.all([
    listLinks(),
    sourceStats(),
    getBaseUrl(),
    getAppConfig(),
  ]);
  return NextResponse.json({ links, stats, baseUrl, businessNumber: cfg.businessNumber });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can manage links" },
      { status: 403 },
    );
  }
  const off = await growthOffResponse();
  if (off) return off;
  const result = await createLink((await req.json().catch(() => ({}))) as LinkInput);
  if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true, link: result });
}
