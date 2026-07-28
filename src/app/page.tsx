import { redirect } from "next/navigation";
import { isAuthed } from "@/server/auth/session";
import { Inbox } from "@/components/inbox";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!(await isAuthed())) redirect("/login");
  return <Inbox />;
}
