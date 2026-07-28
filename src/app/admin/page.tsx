import { requireAdminPage } from "@/server/auth/admin-page";
import { Overview } from "@/components/admin/overview";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireAdminPage();
  return <Overview />;
}
