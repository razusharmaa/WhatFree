import { redirect } from "next/navigation";
import { isAuthed } from "@/server/auth/session";
import { AnalyticsManager } from "@/components/admin/analytics-manager";

export const dynamic = "force-dynamic";

// Service J #55–#58 — the analytics dashboard. Readable by the whole team:
// response times are most useful to the people answering. Editing the cost
// rates is editor-only, enforced by the API.
export default async function AnalyticsPage() {
  if (!(await isAuthed())) redirect("/login");
  return <AnalyticsManager />;
}
