import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/session";
import { requireFormsPage } from "@/server/config/features";
import { FormsManager } from "@/components/admin/forms-manager";

export const dynamic = "force-dynamic";

// Service H #49 — chat forms. Editors and admins, same as the other bot
// settings (Automation, Auto-routing): this changes what customers are asked.
export default async function FormsPage() {
  await requireFormsPage();
  if (!(await requireRole("editor"))) redirect("/");
  return <FormsManager />;
}
