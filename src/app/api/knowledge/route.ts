import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import { listKnowledge, createKnowledge } from "@/server/inbox/knowledge";

export const dynamic = "force-dynamic";

// Knowledge base entries (#33) — editors/admins manage; the direct-AI reply
// (any authed flow) reads them via retrieveKnowledgeContext, not this route.
export async function GET() {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json({ entries: await listKnowledge() });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { title?: string; content?: string };
  const result = await createKnowledge(String(body.title || ""), String(body.content || ""));
  if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true, entry: result });
}
