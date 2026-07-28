import { requireAdminPage } from "@/server/auth/admin-page";
import { AiProviderManager } from "@/components/admin/ai-provider-manager";

export const dynamic = "force-dynamic";

// Service E — AI provider key + per-feature toggles + knowledge base. Admin
// only: this page holds a real, cost-affecting API key.
export default async function AiProviderPage() {
  await requireAdminPage();
  return <AiProviderManager />;
}
