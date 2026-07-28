import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/session";
import { AuditManager } from "@/components/admin/audit-manager";

export const dynamic = "force-dynamic";

// Service L #70 — audit log. Admin-only: it records who did what, so it is
// itself sensitive. Editors reach /admin but never this page.
export default async function AuditPage() {
  if (!(await requireRole("admin"))) redirect("/admin");
  return <AuditManager />;
}
