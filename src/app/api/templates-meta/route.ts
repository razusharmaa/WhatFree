import { NextResponse } from "next/server";
import { isAuthed } from "@/server/auth/session";
import { requireRole } from "@/server/auth/session";
import {
  listAllMetaTemplates,
  listApprovedMetaTemplates,
  createMetaTemplate,
  deleteMetaTemplate,
  type NewMetaTemplate,
} from "@/server/whatsapp/meta-templates";

// Approved Meta message templates power broadcasts (the only messages allowed
// outside the 24h window) — kept open to any authed user, same as before.
// `?all=1` additionally returns pending/rejected/etc. for the admin template
// manager (#38) and needs editor+, same bar as creating/deleting templates.
export async function GET(req: Request) {
  const all = new URL(req.url).searchParams.get("all") === "1";
  if (all) {
    if (!(await requireRole("editor")))
      return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
    // Always bypass the cache here — this listing exists to track approval
    // status, and its Refresh button must actually refresh. (The cache still
    // shields the much hotter approved-only path below.)
    const { items, error } = await listAllMetaTemplates(true);
    if (error) return NextResponse.json({ error, items: [] });
    return NextResponse.json({ items });
  }
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { items, error } = await listApprovedMetaTemplates();
  if (error) return NextResponse.json({ error, items: [] });
  return NextResponse.json({ items });
}

// Create + submit a new template for Meta's review (#38).
export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as Partial<NewMetaTemplate>;
  if (!body.name || !body.language || !body.category || !body.body) {
    return NextResponse.json(
      { error: "Name, language, category and body are all required" },
      { status: 400 },
    );
  }
  const result = await createMetaTemplate(body as NewMetaTemplate);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}

// Delete/withdraw a template.
export async function DELETE(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const name = new URL(req.url).searchParams.get("name") || "";
  if (!name) return NextResponse.json({ error: "Template name required" }, { status: 400 });
  const result = await deleteMetaTemplate(name);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
