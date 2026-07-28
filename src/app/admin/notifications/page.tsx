import { requireAdminPage } from "@/server/auth/admin-page";
import { ConfigForm } from "@/components/admin/config-form";
import { FORMS } from "@/components/admin/sections";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  await requireAdminPage();
  return <ConfigForm spec={FORMS.notifications} />;
}
