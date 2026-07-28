import { redirect } from "next/navigation";
import { isAuthed } from "@/server/auth/session";
import { MediaLibrary } from "@/components/media/media-library";

export const dynamic = "force-dynamic";

export default async function MediaPage() {
  if (!(await isAuthed())) redirect("/login");
  return <MediaLibrary />;
}
