import { redirect } from "next/navigation";
import { isAuthed } from "@/server/auth/session";
import { ContactsPage } from "@/components/contacts/contacts-page";

export const dynamic = "force-dynamic";

// CRM home (#12) — the full contact list. Any signed-in team member.
export default async function Contacts() {
  if (!(await isAuthed())) redirect("/login");
  return <ContactsPage />;
}
