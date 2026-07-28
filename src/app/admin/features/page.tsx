import { requireAdminPage } from "@/server/auth/admin-page";
import { FeaturesManager } from "@/components/admin/features-manager";

export const dynamic = "force-dynamic";

// Admin → Features: switch whole modules (Commerce, …) on or off. Admin only —
// turning a module off changes what the whole workspace can see and do.
export default async function FeaturesPage() {
  await requireAdminPage();
  return <FeaturesManager />;
}
