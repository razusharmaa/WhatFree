import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/session";
import { importContacts, type ImportRow } from "@/server/contacts/contacts";
import { logAudit } from "@/server/audit/audit";
import { parseBody } from "@/server/validation/http";
import { ImportContactsBody } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

// CSV import (#13): bulk upsert contacts. Editors and admins only —
// mass-writing the CRM is not an agent capability.
export async function POST(req: Request) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can import contacts" },
      { status: 403 },
    );
  }
  const parsed = await parseBody(req, ImportContactsBody);
  if (!parsed.ok) return parsed.response;
  const result = await importContacts(
    parsed.data.rows as ImportRow[],
    parsed.data.labelId || undefined,
  );
  await logAudit("contacts.import", {
    target: `${result.imported + result.updated} contacts`,
    detail: `${result.imported} new, ${result.updated} updated, ${result.invalid} skipped`,
  });
  return NextResponse.json({ ok: true, ...result });
}
