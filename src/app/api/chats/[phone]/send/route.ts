import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";
import { getWaCreds } from "@/server/whatsapp/client";
import { limitOr429 } from "@/server/security/rate-limit";

// Manual reply from the inbox: sends via WhatsApp Cloud API and logs it.
// Optional replyToWamid quotes an earlier message (real WhatsApp reply);
// replyPreview is the short quoted snippet shown in the inbox bubble.
export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limited = await limitOr429(req, "send", 40, 60_000); // 40 sends / minute / IP
  if (limited) return limited;

  const { phone: rawPhone } = await ctx.params;
  const phone = rawPhone.replace(/[^\d]/g, "");
  if (phone.length < 8) return NextResponse.json({ error: "invalid number" }, { status: 400 });
  const { text, replyToWamid, replyPreview } = (await req.json().catch(() => ({}))) as {
    text?: string;
    replyToWamid?: string;
    replyPreview?: string;
  };
  if (!text?.trim()) return NextResponse.json({ error: "text required" }, { status: 400 });

  // Real WhatsApp reply needs the quoted message's id. For messages logged before
  // ids were captured, fall back to WhatsApp's "> " quote formatting in the body.
  const outBody =
    !replyToWamid && replyPreview ? `> ${replyPreview.replace(/\n/g, " ")}\n${text}` : text;
  const payload: Record<string, unknown> = {
    messaging_product: "whatsapp",
    to: phone,
    type: "text",
    text: { preview_url: true, body: outBody.slice(0, 4000) },
  };
  if (replyToWamid) payload.context = { message_id: replyToWamid };

  const { token, graphUrl } = await getWaCreds();
  let res: Response;
  try {
    res = await fetch(graphUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return NextResponse.json(
      { error: "Could not reach WhatsApp Cloud API — please retry." },
      { status: 502 },
    );
  }
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const code = data?.error?.code;
    const friendly =
      code === 131047
        ? "Cannot send: WhatsApp's 24-hour window closed (the customer must message first)."
        : data?.error?.message || "Send failed";
    return NextResponse.json({ error: friendly }, { status: 502 });
  }

  const db = await getDb();
  const doc = {
    phone,
    name: "",
    direction: "out",
    by: "admin",
    text: text.slice(0, 4000),
    wamid: data?.messages?.[0]?.id || "",
    replyPreview: (replyPreview || "").slice(0, 160),
    status: "sent",
    statusRank: 1,
    createdAt: new Date().toISOString(),
  };
  const ins = await db.collection("wachats").insertOne(doc);

  return NextResponse.json({
    ok: true,
    id: String(ins.insertedId),
    wamid: doc.wamid,
    createdAt: doc.createdAt,
  });
}
