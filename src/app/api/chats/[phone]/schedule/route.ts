import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import {
  scheduleMessage,
  listScheduledForChat,
  cancelScheduledMessage,
} from "@/server/whatsapp/scheduled";

export const dynamic = "force-dynamic";

// Scheduled single messages (#40) — the per-chat "send later" clock button.
export async function GET(_req: Request, ctx: { params: Promise<{ phone: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  return NextResponse.json({ scheduled: await listScheduledForChat(phone) });
}

export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { phone } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { text?: string; scheduledAt?: string };
  const result = await scheduleMessage(
    phone,
    String(body.text || ""),
    String(body.scheduledAt || ""),
    user.username,
  );
  if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
  return NextResponse.json({ ok: true, id: result.id });
}

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id") || "";
  const err = await cancelScheduledMessage(id);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
