import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/mongo";
import { requireRole } from "@/server/auth/session";
import {
  getAiConfig,
  sanitizeAiConfig,
  callAiWebhook,
  askDirectAi,
} from "@/server/config/ai-config";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const db = await getDb();
  return NextResponse.json({ config: await getAiConfig(db) });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const cfg = sanitizeAiConfig(body);

  // "Test" — call the resolved backend with a sample message and show the reply.
  if (body.test) {
    if (cfg.mode === "off") return NextResponse.json({ ok: false, error: "AI is turned off" });
    const sample = {
      from: "9770000000000",
      name: "Test",
      text: "Hello, this is a test message.",
      wamid: "test",
    };
    if (cfg.mode === "direct") {
      const result = await askDirectAi(sample);
      if (result.templateId) {
        const db = await getDb();
        const tpl = await db
          .collection("wa_templates")
          .findOne({ _id: new ObjectId(result.templateId) });
        return NextResponse.json({
          ok: true,
          reply: `✨ Would send the template "/${tpl?.shortcut || "?"}" instead of a text reply.`,
        });
      }
      return result.text
        ? NextResponse.json({ ok: true, reply: result.text })
        : NextResponse.json({
            ok: false,
            error: "No reply — set your API key in Admin → AI provider first.",
          });
    }
    if (!cfg.url) return NextResponse.json({ ok: false, error: "Enter a webhook URL first" });
    const result = await callAiWebhook(cfg, sample);
    return result.ok
      ? NextResponse.json({ ok: true, reply: result.reply })
      : NextResponse.json({
          ok: false,
          error:
            result.error ||
            "No reply — check the URL, auth, and that it returns { output } (or reply/text/message).",
        });
  }

  const db = await getDb();
  await db
    .collection("wa_config")
    .updateOne({ _id: "ai" as never }, { $set: cfg }, { upsert: true });
  return NextResponse.json({ ok: true, config: cfg });
}
