import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { isAuthed } from "@/server/auth/session";
import {
  getWebauthn,
  CHALLENGE_COOKIE,
  ADMIN_USER,
  saveCred,
  b64,
} from "@/server/webauthn/webauthn";

export async function POST(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const jar = await cookies();
  const expectedChallenge = jar.get(CHALLENGE_COOKIE)?.value;
  if (!expectedChallenge) return NextResponse.json({ error: "no challenge" }, { status: 400 });

  const body = await req.json();
  const wa = await getWebauthn();
  const verification = await verifyRegistrationResponse({
    response: body,
    expectedChallenge,
    expectedOrigin: wa.origin,
    expectedRPID: wa.rpID,
    requireUserVerification: true,
  });

  if (!verification.verified || !verification.registrationInfo) {
    return NextResponse.json({ error: "verification failed" }, { status: 400 });
  }

  const { credential } = verification.registrationInfo;
  await saveCred({
    credId: credential.id,
    publicKey: b64.fromBuf(credential.publicKey),
    counter: credential.counter,
    user: ADMIN_USER,
  });

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(CHALLENGE_COOKIE);
  return res;
}
