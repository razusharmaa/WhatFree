import { NextResponse } from "next/server";
import { isAuthed, requireRole } from "@/server/auth/session";
import { formsOffResponse } from "@/server/config/features";
import { listForms, createForm, type FormInput } from "@/server/forms/forms";

export const dynamic = "force-dynamic";

// Chat forms (#49). Any signed-in teammate can read them; only editors and
// admins can change what the bot asks customers.
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await formsOffResponse();
  if (off) return off;
  return NextResponse.json({ forms: await listForms() });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can manage forms" },
      { status: 403 },
    );
  }
  const off = await formsOffResponse();
  if (off) return off;
  const result = await createForm((await req.json().catch(() => ({}))) as FormInput);
  if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true, form: result });
}
