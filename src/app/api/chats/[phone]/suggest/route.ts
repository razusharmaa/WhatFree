import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/mongo";
import { getAiProviderConfig, callDirectLlm } from "@/server/config/ai-provider";
import { retrieveKnowledgeContext } from "@/server/inbox/knowledge";
import { getAppConfig } from "@/server/config/app-config";

export const dynamic = "force-dynamic";

const HISTORY_LINES = 12;

// Copilot (#34): drafts a reply for the AGENT to review — never sent
// automatically. Reuses the same shared AI key as direct auto-reply/KB, gated
// by its own toggle so an admin can turn this on without also turning on
// customer-facing auto-replies (and vice versa).
export async function POST(_req: Request, ctx: { params: Promise<{ phone: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const provider = await getAiProviderConfig();
  if (!provider.copilotOn)
    return NextResponse.json(
      { error: "Copilot is disabled — enable it in Admin → AI provider" },
      { status: 400 },
    );
  if (!provider.apiKey)
    return NextResponse.json(
      { error: "No AI API key configured (Admin → AI provider)" },
      { status: 400 },
    );

  const { phone } = await ctx.params;
  const db = await getDb();
  const docs = await db
    .collection("wachats")
    .find({ phone, type: { $ne: "note" } })
    .sort({ createdAt: -1 })
    .limit(HISTORY_LINES)
    .project({ direction: 1, by: 1, text: 1, type: 1 })
    .toArray();
  if (docs.length === 0)
    return NextResponse.json({ error: "No conversation yet to suggest from" }, { status: 400 });

  const transcript = docs
    .reverse()
    .map(
      (m) =>
        `${m.direction === "in" ? "Customer" : m.by === "admin" ? "Agent" : "Bot"}: ${String(m.text || "").slice(0, 300)}`,
    )
    .join("\n");

  const lastCustomerMsg = [...docs].reverse().find((m) => m.direction === "in")?.text || "";
  const context = provider.knowledgeBaseOn
    ? await retrieveKnowledgeContext(String(lastCustomerMsg))
    : "";
  const appCfg = await getAppConfig();
  const rules = appCfg.aiAgentRules.trim();

  const system =
    `You draft WhatsApp replies for a human agent at ${appCfg.appName || "this business"} — you never talk to the customer directly.\n` +
    `Read the conversation and write ONE short, natural reply the agent could send as-is or edit. No quotes, no "Agent:" prefix, no explanation — just the message text.` +
    (rules ? `\n\nRules you must always follow:\n${rules}` : "") +
    (context ? `\n\nRelevant knowledge (use only if it helps):\n${context}` : "");

  const r = await callDirectLlm(provider, system, transcript);
  if (!r.ok)
    return NextResponse.json(
      { error: r.error || "Could not generate a suggestion" },
      { status: 502 },
    );
  return NextResponse.json({ suggestion: r.text });
}
