import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { toggleChatLabel } from "@/server/inbox/labels";

export const dynamic = "force-dynamic";

// Toggle one label on a conversation (on ↔ off).
export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { labelId?: string };
  const result = await toggleChatLabel(user, phone, String(body.labelId || ""));
  if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true, on: result.on });
}
