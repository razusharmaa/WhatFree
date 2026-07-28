import { NextResponse } from "next/server";
import { isAuthed } from "@/server/auth/session";
import { getContact, updateContact } from "@/server/contacts/contacts";
import { parseBody } from "@/server/validation/http";
import { UpdateContactBody } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

// One contact's merged CRM profile (#9).
export async function GET(_req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const contact = await getContact(phone);
  if (!contact) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ contact });
}

// Update name / attributes (#10). Any team member can enrich the CRM.
export async function PATCH(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const parsed = await parseBody(req, UpdateContactBody);
  if (!parsed.ok) return parsed.response;
  const err = await updateContact(phone, parsed.data);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
