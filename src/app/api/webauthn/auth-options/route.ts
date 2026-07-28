import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { getWebauthn, CHALLENGE_COOKIE, getCreds } from "@/server/webauthn/webauthn";

export const dynamic = "force-dynamic";

// Public: begin fingerprint unlock.
export async function GET() {
  const creds = await getCreds();
  if (creds.length === 0) return NextResponse.json({ error: "no credential" }, { status: 404 });

  const wa = await getWebauthn();
  const options = await generateAuthenticationOptions({
    rpID: wa.rpID,
    allowCredentials: creds.map((c) => ({ id: c.credId })),
    userVerification: "required",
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
