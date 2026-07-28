import { UsersManager } from "@/components/admin/users-manager";

export const dynamic = "force-dynamic";

// Team management — accessible to editors and admins (the layout already gates
// the /admin area to editor+; the API scopes what each role can see/do).
export default function UsersPage() {
  return <UsersManager embedded />;
}
