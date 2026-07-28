import { NextResponse } from "next/server";

// Fingerprint/passkey unlock is temporarily unavailable while auth runs through
// NextAuth (JWT sessions). Sign in with username/password or Google instead.
export async function POST() {
  return NextResponse.json(
    { error: "Fingerprint unlock is currently unavailable — use username/password or Google." },
    { status: 501 },
  );
}
