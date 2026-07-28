import { NextResponse } from "next/server";
import { isAuthed } from "@/server/auth/session";
import { listContacts } from "@/server/contacts/contacts";

export const dynamic = "force-dynamic";

// Contact list (#12): search / label filter / sort / pagination.
export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const { contacts, total } = await listContacts({
    q: sp.get("q") || "",
    label: sp.get("label") || "",
    sort: (sp.get("sort") as "recent" | "name" | "messages") || "recent",
    page: parseInt(sp.get("page") || "0", 10) || 0,
    per: parseInt(sp.get("per") || "50", 10) || 50,
  });
  return NextResponse.json({ contacts, total });
}
