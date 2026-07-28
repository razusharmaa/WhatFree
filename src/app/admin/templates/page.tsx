import { MetaTemplatesManager } from "@/components/admin/meta-templates-manager";

export const dynamic = "force-dynamic";

// Meta template manager (#38) — editors and admins (the /admin layout gates
// the area; the API enforces editor+ role for create/delete).
export default function TemplatesPage() {
  return <MetaTemplatesManager />;
}
