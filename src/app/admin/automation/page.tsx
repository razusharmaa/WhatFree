import { AutomationManager } from "@/components/admin/automation-manager";

export const dynamic = "force-dynamic";

// Automation (Service D): keyword auto-replies + human handoff.
// Editors and admins (the /admin layout gates the area; the API enforces role).
export default function AutomationPage() {
  return <AutomationManager />;
}
