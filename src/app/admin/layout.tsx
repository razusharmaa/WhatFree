import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";
import { hasRole } from "@/server/auth/roles";
import { AdminShell } from "@/components/admin/admin-shell";

export const dynamic = "force-dynamic";

// Wraps every /admin/* route in the dashboard shell. Agents have no admin area;
// editors are allowed in (scoped to Manage users — enforced per config page).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await getSessionUser();
  if (!me) redirect("/login");
  if (!hasRole(me.role, "editor")) redirect("/");
  return <AdminShell role={me.role}>{children}</AdminShell>;
}
