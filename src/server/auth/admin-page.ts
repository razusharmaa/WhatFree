import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";

/**
 * Server-side guard for admin-only config pages. Editors (who may reach the
 * admin area for user management) are bounced to Manage users; anyone not
 * logged in goes to the login page.
 */
export async function requireAdminPage() {
  const me = await getSessionUser();
  if (!me) redirect("/login");
  if (me.role !== "admin") redirect("/admin/users");
  return me;
}
