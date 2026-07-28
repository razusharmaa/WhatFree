import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/session";
import { requireGrowthPage } from "@/server/config/features";
import { WidgetManager } from "@/components/admin/widget-manager";

export const dynamic = "force-dynamic";

// Service I #52 — the embeddable website chat widget.
export default async function WidgetPage() {
  await requireGrowthPage();
  if (!(await requireRole("editor"))) redirect("/");
  return <WidgetManager />;
}
