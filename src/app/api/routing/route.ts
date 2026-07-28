import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import { getRoutingConfig, saveRoutingConfig } from "@/server/inbox/conversation";

export const dynamic = "force-dynamic";

// Auto-routing rules (#5): how new unassigned conversations pick an owner.
// Team configuration — editors and admins only.
export async function GET() {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json(await getRoutingConfig());
}

export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { mode?: string; rules?: unknown };
  const saved = await saveRoutingConfig(body);
  return NextResponse.json({ ok: true, ...saved });
}
