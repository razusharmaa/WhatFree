import { notFound } from "next/navigation";
import { NextResponse } from "next/server";
import { getAppConfig } from "@/server/config/app-config";

// Module switches (Admin → Features). The inbox is the core product; bigger
// bolt-on modules can be switched off so the app stays focused — and so an
// install that only does chat never renders, routes, or serves them at all.
//
// Anything other than the literal "false" counts as ON, which keeps existing
// installs working unchanged when a new switch is introduced.

export async function isAiAutoReplyOn(): Promise<boolean> {
  return (await getAppConfig()).aiAutoReplyOn !== "false";
}

export async function isChargeGuardOn(): Promise<boolean> {
  return (await getAppConfig()).chargeGuardOn !== "false";
}

export async function isCommerceOn(): Promise<boolean> {
  return (await getAppConfig()).commerceOn !== "false";
}

/** Chat forms (#49) + appointment booking (#50). */
export async function isFormsOn(): Promise<boolean> {
  return (await getAppConfig()).formsOn !== "false";
}

/** Page guard for the forms/booking admin screens. */
export async function requireFormsPage(): Promise<void> {
  if (!(await isFormsOn())) notFound();
}

/** Tracked links, QR codes, the website widget and ad attribution (#51–#54). */
export async function isGrowthOn(): Promise<boolean> {
  return (await getAppConfig()).growthOn !== "false";
}

export async function requireGrowthPage(): Promise<void> {
  if (!(await isGrowthOn())) notFound();
}

export async function growthOffResponse(): Promise<NextResponse | null> {
  if (await isGrowthOn()) return null;
  return NextResponse.json({ error: "not found" }, { status: 404 });
}

/** API guard mirroring commerceOffResponse. */
export async function formsOffResponse(): Promise<NextResponse | null> {
  if (await isFormsOn()) return null;
  return NextResponse.json({ error: "not found" }, { status: 404 });
}

/** Page guard: 404 the route when the module is off. */
export async function requireCommercePage(): Promise<void> {
  if (!(await isCommerceOn())) notFound();
}

/**
 * API guard: returns a 404 response when the module is off, otherwise null.
 * 404 (not 403) so a disabled module is indistinguishable from one that was
 * never built — nothing to probe.
 */
export async function commerceOffResponse(): Promise<NextResponse | null> {
  if (await isCommerceOn()) return null;
  return NextResponse.json({ error: "not found" }, { status: 404 });
}
