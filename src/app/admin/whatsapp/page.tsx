import { requireAdminPage } from "@/server/auth/admin-page";
import { ConfigForm } from "@/components/admin/config-form";
import { FORMS } from "@/components/admin/sections";

export const dynamic = "force-dynamic";

// All Meta/WhatsApp credentials on one page, as three independently-saved forms:
// the core connection, optional webhook security, and optional broadcasts.
export default async function WhatsAppPage() {
  await requireAdminPage();
  // Masonry: the three forms stack on small screens and flow into two columns on
  // wide screens (each card keeps single-column fields since the columns are narrow).
  return (
    <div className="gap-5 xl:columns-2 [&>section]:mb-5 [&>section]:break-inside-avoid">
      <ConfigForm spec={FORMS.whatsappCore} />
      <ConfigForm spec={FORMS.webhookSecurity} />
      <ConfigForm spec={FORMS.broadcasts} />
    </div>
  );
}
