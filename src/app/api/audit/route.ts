import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import { listAudit, auditActors, AUDIT_ACTIONS, AUDIT_RETENTION_DAYS } from "@/server/audit/audit";

export const dynamic = "force-dynamic";

// Service L #70 — read-only. Admin-only: the trail records who did what, so
// an editor being able to read (or an agent to discover) it is its own leak.
// There is deliberately no write endpoint — entries are only ever created
// server-side by the action being audited, and never edited or deleted.
export async function GET(req: Request) {
  if (!(await requireRole("admin"))) {
    return NextResponse.json({ error: "Only admins can view the audit log" }, { status: 403 });
  }
  const sp = new URL(req.url).searchParams;
  const [{ entries, total }, actors] = await Promise.all([
    listAudit({
      category: sp.get("category") || "all",
      actor: sp.get("actor") || "all",
      q: sp.get("q") || "",
      page: Number(sp.get("page")) || 0,
      per: Number(sp.get("per")) || 50,
    }),
    auditActors(),
  ]);

  return NextResponse.json({
    entries,
    total,
    actors,
    retentionDays: AUDIT_RETENTION_DAYS,
    categories: [...new Set(Object.values(AUDIT_ACTIONS).map((a) => a.category))].sort(),
  });
}
