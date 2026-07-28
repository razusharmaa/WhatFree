import { NextResponse } from "next/server";
import { isAuthed } from "@/server/auth/session";
import { formsOffResponse } from "@/server/config/features";
import { getBooking } from "@/server/booking/booking";
import { startBooking } from "@/server/booking/booking-engine";
import { limitOr429 } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";

// Start the booking flow FOR a customer (#50). The chat flow is normally
// customer-initiated by the trigger word; this lets an agent offer it directly
// — "let me send you our times" — without the customer needing to know the word.
export async function POST(req: Request, ctx: { params: Promise<{ phone: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await formsOffResponse();
  if (off) return off;
  const limited = await limitOr429(req, "send", 40, 60_000);
  if (limited) return limited;

  const { phone } = await ctx.params;
  if (phone.replace(/[^\d]/g, "").length < 8) {
    return NextResponse.json({ error: "invalid number" }, { status: 400 });
  }

  const cfg = await getBooking();
  if (!cfg.active) {
    return NextResponse.json(
      { error: "Booking is switched off — turn it on in Admin → Booking." },
      { status: 400 },
    );
  }
  if (cfg.services.filter((s) => s.active && s.name.trim()).length === 0) {
    return NextResponse.json({ error: "Add a service in Admin → Booking first." }, { status: 400 });
  }

  await startBooking(phone, cfg);
  return NextResponse.json({ ok: true });
}
