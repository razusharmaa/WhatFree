import { requireAdminPage } from "@/server/auth/admin-page";
import { ConfigForm } from "@/components/admin/config-form";
import { UsersManager } from "@/components/admin/users-manager";
import { FORMS } from "@/components/admin/sections";

export const dynamic = "force-dynamic";

// Everything OAuth in one place: the Google credentials/toggle, then the
// approved-Gmail list. Keeping this separate from /admin/users (username +
// password) avoids confusing the two sign-in methods.
export default async function GooglePage() {
  await requireAdminPage();
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <ConfigForm spec={FORMS.google} />
      <UsersManager embedded method="google" />
    </div>
  );
}
