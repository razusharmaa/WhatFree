import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import { getAutomation, saveAutomation } from "@/server/inbox/automation";

export const dynamic = "force-dynamic";

// Automation config (#25 keyword replies + #30 human handoff). Editors/admins.
export async function GET() {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json(await getAutomation());
}

export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { rules?: unknown; handoff?: unknown };
  const saved = await saveAutomation(body);
  return NextResponse.json({ ok: true, ...saved });
}
