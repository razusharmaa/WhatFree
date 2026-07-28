import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/session";
import { requireGrowthPage } from "@/server/config/features";
import { LinksManager } from "@/components/admin/links-manager";

export const dynamic = "force-dynamic";

// Service I #51/#54 — tracked links, QR codes and lead-source attribution.
export default async function LinksPage() {
  await requireGrowthPage();
  if (!(await requireRole("editor"))) redirect("/");
  return <LinksManager />;
}
