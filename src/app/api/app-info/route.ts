import { NextResponse } from "next/server";
import { getAppConfig } from "@/server/config/app-config";
import { countUsers } from "@/server/users/users";
import { isAuthed } from "@/server/auth/session";
import { getBooking } from "@/server/booking/booking";

export const dynamic = "force-dynamic";

/** Booking is only offerable when it's on AND has something to offer. */
async function bookingReady(): Promise<boolean> {
  try {
    const b = await getBooking();
    return b.active && b.services.some((s) => s.active && s.name.trim());
  } catch {
    return false;
  }
}

// Non-secret branding for the client (login page + header), read at runtime so
// it can be changed from Settings without a rebuild. The business phone number
// is only included for authenticated callers (it shouldn't be public).
export async function GET() {
  const cfg = await getAppConfig();
  // "configured" = at least one account exists. Otherwise show first-run setup.
  const configured = (await countUsers()) > 0;
  const authed = await isAuthed();
  return NextResponse.json({
    appName: cfg.appName,
    ...(authed ? { businessNumber: cfg.businessNumber } : {}),
    configured,
    coreConfigured: !!(cfg.whatsappToken && cfg.whatsappPhoneId && cfg.cloudinaryCloudName),
    googleOn: cfg.googleAuthOn === "true" && !!cfg.googleClientId && !!cfg.googleClientSecret,
    // Service E feature flags — drive whether the composer shows the AI menu at all.
    ...(authed
      ? {
          aiCopilotOn: cfg.aiCopilotOn === "true" && !!cfg.aiApiKey,
          aiTranslateOn: cfg.aiTranslateOn === "true" && !!cfg.aiApiKey,
          // The operator's own second language for the composer's translate menu.
          // Blank = only "Translate to English" is offered.
          aiTranslateLanguage: cfg.aiTranslateLanguage || "",
          // Global AI auto-reply master switch (Admin → Overview / Features).
          aiAutoReplyOn: cfg.aiAutoReplyOn !== "false",
          // Module switch (Admin → Features): hides products/orders across the UI.
          commerceOn: cfg.commerceOn !== "false",
          // Only true when booking could actually work — the composer hides the
          // "Send booking" action otherwise rather than offering a dead end.
          bookingOn: cfg.formsOn !== "false" && (await bookingReady()),
        }
      : {}),
  });
}
