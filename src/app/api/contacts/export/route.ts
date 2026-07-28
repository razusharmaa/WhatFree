import { NextResponse } from "next/server";
import { requireRole, getSessionUser } from "@/server/auth/session";
import { listContacts, contactsToCsv } from "@/server/contacts/contacts";
import { listLabels } from "@/server/inbox/labels";
import { logAudit } from "@/server/audit/audit";

export const dynamic = "force-dynamic";

// CSV export (#13): downloads the CURRENT filter as a spreadsheet.
// Editors and admins only — exporting the customer base is sensitive.
export async function GET(req: Request) {
  const user = await requireRole("editor");
  if (!user)
    return NextResponse.json(
      { error: "Only editors and admins can export contacts" },
      { status: 403 },
    );

  const sp = new URL(req.url).searchParams;
  const { contacts } = await listContacts({
    q: sp.get("q") || "",
    label: sp.get("label") || "",
    sort: (sp.get("sort") as "recent" | "name" | "messages") || "recent",
    page: 0,
    per: 200, // export cap per request — plenty for now, filters narrow the rest
  });

  const me = (await getSessionUser())!;
  const labels = await listLabels(me);
  const csv = contactsToCsv(contacts, new Map(labels.map((l) => [l.id, l.name])));

  // Customer data leaving the system is the single most important thing to
  // record: the filter used is part of the evidence, so keep it.
  const filter = [
    sp.get("q") && `search "${sp.get("q")}"`,
    sp.get("label") && `label ${sp.get("label")}`,
  ]
    .filter(Boolean)
    .join(", ");
  await logAudit("contacts.export", {
    target: `${contacts.length} contacts`,
    detail: filter ? `filtered by ${filter}` : "no filter (whole list)",
  });

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contacts-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
