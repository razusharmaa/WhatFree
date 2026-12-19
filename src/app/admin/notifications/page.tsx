import { requireAdminPage } from "@/server/auth/admin-page";
import { ConfigForm } from "@/components/admin/config-form";
import { NotificationsStatus } from "@/components/admin/notifications-status";
import { FORMS } from "@/components/admin/sections";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  await requireAdminPage();
  return (
    <>
      <NotificationsStatus />
      <ConfigForm spec={FORMS.notifications} />
    </>
  );
}
