import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/session";
import { requireFormsPage } from "@/server/config/features";
import { BookingManager } from "@/components/admin/booking-manager";

export const dynamic = "force-dynamic";

// Service H #50 — appointment booking. Editors and admins, like the other bot
// settings; the whole team can still see appointments through this page.
export default async function BookingPage() {
  await requireFormsPage();
  if (!(await requireRole("editor"))) redirect("/");
  return <BookingManager />;
}
