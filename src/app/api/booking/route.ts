import { NextResponse } from "next/server";
import { isAuthed, requireRole } from "@/server/auth/session";
import { formsOffResponse } from "@/server/config/features";
import {
  getBooking,
  saveBooking,
  listAppointments,
  setAppointmentStatus,
  type BookingConfig,
} from "@/server/booking/booking";
import { previewConversation, bookManually } from "@/server/booking/booking-engine";
import { zodMessage } from "@/server/validation/http";
import { BookManuallyBody, SetAppointmentStatusBody } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

// Appointment booking (#50): config + appointment list for the team.
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const off = await formsOffResponse();
  if (off) return off;
  const [booking, appointments] = await Promise.all([
    getBooking(),
    listAppointments({ upcoming: true, status: "booked" }),
  ]);
  return NextResponse.json({ booking, appointments });
}

export async function POST(req: Request) {
  if (!(await requireRole("editor"))) {
    return NextResponse.json(
      { error: "Only editors and admins can manage booking" },
      { status: 403 },
    );
  }
  const off = await formsOffResponse();
  if (off) return off;
  const body = (await req.json().catch(() => ({}))) as Partial<BookingConfig> & {
    action?: string;
    appointmentId?: string;
    status?: string;
  };

  // Dry-run the customer conversation for the admin preview. Sends nothing —
  // it previews the UNSAVED settings so you can check before committing.
  if (body.action === "preview") {
    delete body.action;
    const merged = { ...(await getBooking()), ...body } as BookingConfig;
    return NextResponse.json({ preview: await previewConversation(merged) });
  }

  // Book on a customer's behalf (phone call, walk-in, or a custom time).
  // Validated rather than cast: an unparseable `startsAt` used to become NaN
  // and travel all the way into the slot maths before failing obscurely.
  if (body.action === "book-manually") {
    const parsed = BookManuallyBody.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }
    const b = parsed.data;
    const result = await bookManually({
      phone: b.phone,
      serviceId: b.serviceId,
      startMs: Date.parse(b.startsAt),
      notify: b.notify,
      force: b.force,
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, when: result.when });
  }

  // Cancel / complete an appointment from the dashboard.
  if (body.action === "set-status") {
    const parsed = SetAppointmentStatusBody.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }
    const result = await setAppointmentStatus(parsed.data.appointmentId, parsed.data.status);
    if (typeof result === "string") return NextResponse.json({ error: result }, { status: 400 });
    return NextResponse.json({ ok: true, appointment: result });
  }

  delete body.action;
  return NextResponse.json({ ok: true, booking: await saveBooking(body) });
}
