import { RoutingManager } from "@/components/admin/routing-manager";

export const dynamic = "force-dynamic";

// Auto-routing rules (#5): how new conversations pick an owning agent.
// Editors and admins (the /admin layout gates the area; the API enforces role).
export default function RoutingPage() {
  return <RoutingManager />;
}
