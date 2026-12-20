import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { limitOr429 } from "@/server/security/rate-limit";
import {
  sendTemplateMessage,
  logTemplateSend,
  type SavedTemplate,
} from "@/server/whatsapp/templates";

// Sends a saved template (text or an already-hosted image) to a number.
// The actual send + logging is shared with the AI's template-sending feature
// (server/whatsapp/templates.ts) so a template behaves identically either way.
export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await limitOr429(req, "send", 40, 60_000);
  if (limited) return limited;
  const { phone: rawPhone } = await ctx.params;
  const phone = rawPhone.replace(/[^\d]/g, "");
  if (phone.length < 8) return NextResponse.json({ error: "invalid number" }, { status: 400 });
  const { templateId, text } = (await req.json().catch(() => ({}))) as {
    templateId?: string;
    text?: string;
  };
  if (!templateId || !ObjectId.isValid(templateId))
    return NextResponse.json({ error: "invalid template" }, { status: 400 });

  const db = await getDb();
  const tpl = (await db
    .collection("wa_templates")
    .findOne({ _id: new ObjectId(templateId) })) as unknown as SavedTemplate | null;
  if (!tpl) return NextResponse.json({ error: "template not found" }, { status: 404 });

  // Allow the agent to customize the caption/text before sending (WhatsApp Business style).
  const effectiveTpl: SavedTemplate =
    typeof text === "string" ? { ...tpl, text: text.trim().slice(0, 4000) } : tpl;

  const r = await sendTemplateMessage(phone, effectiveTpl);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 502 });

  const logged = await logTemplateSend(phone, effectiveTpl, r.wamid, true, "admin");
  return NextResponse.json({
    ok: true,
    id: logged.id,
    wamid: r.wamid,
    createdAt: logged.createdAt,
  });
}
