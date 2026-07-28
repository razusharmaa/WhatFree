import { NextResponse } from "next/server";
import { getCreds } from "@/server/webauthn/webauthn";
import { getDb } from "@/server/db/mongo";
import { isAuthed } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// Public: lets the login page know whether a fingerprint is already registered.
export async function GET() {
  try {
    const creds = await getCreds();
    return NextResponse.json({ hasCredential: creds.length > 0 });
  } catch {
    return NextResponse.json({ hasCredential: false });
  }
}

// Disable fingerprint unlock (removes all registered credentials).
export async function DELETE() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  await db.collection("webauthn_creds").deleteMany({});
  return NextResponse.json({ ok: true });
}
