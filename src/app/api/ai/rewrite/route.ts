import { NextResponse } from "next/server";
import { isAuthed } from "@/server/auth/session";
import { getAiProviderConfig, callDirectLlm } from "@/server/config/ai-provider";
import { getAppConfig } from "@/server/config/app-config";
import { parseBody } from "@/server/validation/http";
import { RewriteBody } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

const ACTIONS = {
  translate_en: "Translate the text to English. Reply with ONLY the translation.",
  // NOTE: the second translate target is NOT listed here. It is built at
  // request time from `aiTranslateLanguage`, so the operator picks their own
  // local language instead of the product shipping with one baked in.
  formal:
    "Rewrite the text in a more formal, professional tone. Reply with ONLY the rewritten text.",
  casual: "Rewrite the text in a friendlier, more casual tone. Reply with ONLY the rewritten text.",
  fix: "Fix the grammar and spelling, keep the same meaning and tone. Reply with ONLY the corrected text.",
} as const;

export type RewriteAction = keyof typeof ACTIONS | "translate_local";

/** Letters and spaces only — this value is interpolated into a prompt. */
function safeLanguage(raw: string): string {
  return String(raw || "")
    .replace(/[^\p{L}\s()-]/gu, "")
    .trim()
    .slice(0, 40);
}

// Composer "✨ Rewrite" (#36): translate or adjust the tone of the draft
// before sending. On-demand, agent-triggered — never runs automatically.
export async function POST(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const provider = await getAiProviderConfig();
  if (!provider.translateOn)
    return NextResponse.json(
      { error: "Rewrite/translate is disabled — enable it in Admin → AI provider" },
      { status: 400 },
    );
  if (!provider.apiKey)
    return NextResponse.json(
      { error: "No AI API key configured (Admin → AI provider)" },
      { status: 400 },
    );

  const parsed = await parseBody(req, RewriteBody);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const text = body.text;

  let instruction = "";
  if (body.action === "translate_local") {
    const lang = safeLanguage((await getAppConfig()).aiTranslateLanguage);
    if (!lang) {
      return NextResponse.json(
        { error: "No second language set — add one in Admin → AI provider." },
        { status: 400 },
      );
    }
    instruction = `Translate the text to ${lang}. Reply with ONLY the translation.`;
  } else if (body.action && body.action in ACTIONS) {
    instruction = ACTIONS[body.action as keyof typeof ACTIONS];
  }

  if (!text || !instruction)
    return NextResponse.json({ error: "Nothing to rewrite" }, { status: 400 });

  const r = await callDirectLlm(
    provider,
    `You rewrite short WhatsApp messages. ${instruction}`,
    text,
  );
  if (!r.ok) return NextResponse.json({ error: r.error || "Rewrite failed" }, { status: 502 });
  return NextResponse.json({ text: r.text });
}
