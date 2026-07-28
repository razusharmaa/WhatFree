import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { isAuthed } from "@/server/auth/session";
import { getWebauthn, ADMIN_USER, CHALLENGE_COOKIE, getCreds } from "@/server/webauthn/webauthn";

export const dynamic = "force-dynamic";

// Must be logged in (password) to enroll a fingerprint.
export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const existing = await getCreds();
  const wa = await getWebauthn();
  const options = await generateRegistrationOptions({
    rpName: wa.rpName,
    rpID: wa.rpID,
    userName: ADMIN_USER,
    userID: new TextEncoder().encode(ADMIN_USER),
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({ id: c.credId })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "required",
      authenticatorAttachment: "platform", // fingerprint / face on this device
    },
  });

  const res = NextResponse.json(options);
  res.cookies.set(CHALLENGE_COOKIE, options.challenge, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 300,
    path: "/",
  });
  return res;
}
