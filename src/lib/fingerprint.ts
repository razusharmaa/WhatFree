"use client";

import { startRegistration, startAuthentication } from "@simplewebauthn/browser";

/** Enroll this device's fingerprint/face (must already be password-authed). */
export async function enrollFingerprint(): Promise<{ ok: boolean; error?: string }> {
  try {
    const optRes = await fetch("/api/webauthn/register-options");
    if (!optRes.ok) return { ok: false, error: "Log in with password first" };
    const options = await optRes.json();
    const attResp = await startRegistration({ optionsJSON: options });
    const verRes = await fetch("/api/webauthn/register-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(attResp),
    });
    if (!verRes.ok) return { ok: false, error: "Enrollment failed" };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Cancelled" };
  }
}

/** Unlock with fingerprint/face. On success the auth cookie is set. */
export async function unlockWithFingerprint(): Promise<{ ok: boolean; error?: string }> {
  try {
    const optRes = await fetch("/api/webauthn/auth-options");
    if (!optRes.ok) return { ok: false, error: "No fingerprint registered yet" };
    const options = await optRes.json();
    const asseResp = await startAuthentication({ optionsJSON: options });
    const verRes = await fetch("/api/webauthn/auth-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(asseResp),
    });
    if (!verRes.ok) return { ok: false, error: "Unlock failed" };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Cancelled" };
  }
}
