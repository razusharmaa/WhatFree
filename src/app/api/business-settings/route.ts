import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { requireRole } from "@/server/auth/session";

// WhatsApp-Business-style tools: greeting message (first contact) and
// away message (outside business hours, used when AI is off for a chat).
const DEFAULTS = {
  greetingOn: false,
  greetingText: "👋 Welcome! How can we help you today?",
  greetingButtons: [] as string[], // up to 3 quick-reply buttons on the greeting
  awayOn: false,
  awayText:
    "🕐 We're currently away and will reply as soon as we're back. Thanks for your patience!",
  awayStart: "21:00",
  awayEnd: "09:00",
  timezone: "", // IANA tz for away-hours; falls back to the app-config timezone
  // Commerce (#46): appended to order confirmations while an order is unpaid —
  // e.g. "Pay via eSewa 9800000000 or ask us for bank details."
  paymentNote: "",
};

export async function GET() {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const db = await getDb();
  const c = await db.collection("wa_config").findOne({ _id: "business" as never });
  return NextResponse.json({ ...DEFAULTS, ...(c || {}) });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor")))
    return NextResponse.json({ error: "forbidden — editor role needed" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Partial<typeof DEFAULTS>;
  const set: Record<string, unknown> = {};
  if (typeof b.greetingOn === "boolean") set.greetingOn = b.greetingOn;
  if (typeof b.greetingText === "string") set.greetingText = b.greetingText.slice(0, 1000);
  if (Array.isArray(b.greetingButtons)) {
    set.greetingButtons = b.greetingButtons
      .map((x) =>
        String(x || "")
          .trim()
          .slice(0, 20),
      ) // WhatsApp cap: 20 chars/button
      .filter(Boolean)
      .slice(0, 3);
  }
  if (typeof b.awayOn === "boolean") set.awayOn = b.awayOn;
  if (typeof b.awayText === "string") set.awayText = b.awayText.slice(0, 1000);
  if (typeof b.awayStart === "string" && /^\d{2}:\d{2}$/.test(b.awayStart))
    set.awayStart = b.awayStart;
  if (typeof b.awayEnd === "string" && /^\d{2}:\d{2}$/.test(b.awayEnd)) set.awayEnd = b.awayEnd;
  if (typeof b.timezone === "string" && b.timezone.trim())
    set.timezone = b.timezone.trim().slice(0, 64);
  if (typeof b.paymentNote === "string") set.paymentNote = b.paymentNote.trim().slice(0, 300);
  const db = await getDb();
  await db
    .collection("wa_config")
    .updateOne({ _id: "business" as never }, { $set: set }, { upsert: true });
  return NextResponse.json({ ok: true });
}
