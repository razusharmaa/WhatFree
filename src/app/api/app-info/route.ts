import { NextResponse } from "next/server";
import { getAppConfig } from "@/server/config/app-config";
import { countUsers } from "@/server/users/users";
import { isAuthed } from "@/server/auth/session";
import { getBooking } from "@/server/booking/booking";
import { getDb } from "@/server/db/mongo";

export const dynamic = "force-dynamic";

// Short-lived cache for monthly service-message quota checks so /api/app-info stays fast.
let serviceQuotaCache: { at: number; month: string; count: number; billableSeen: boolean } | null =
  null;

async function monthlyServiceUsage(): Promise<{ count: number; billableSeen: boolean }> {
  const month = new Date().toISOString().slice(0, 7); // YYYY-MM
  if (
    serviceQuotaCache &&
    serviceQuotaCache.month === month &&
    Date.now() - serviceQuotaCache.at < 60_000
  ) {
    return { count: serviceQuotaCache.count, billableSeen: serviceQuotaCache.billableSeen };
  }
  try {
    const db = await getDb();
    const monthStart = `${month}-01T00:00:00.000Z`;
    const [count, billableDoc] = await Promise.all([
      db.collection("wachats").countDocuments({
        direction: "out",
        type: { $ne: "note" },
        createdAt: { $gte: monthStart },
      }),
      db
        .collection("wa_billing")
        .findOne({ month, category: "service", billable: true }, { projection: { _id: 1 } }),
    ]);
    serviceQuotaCache = { at: Date.now(), month, count, billableSeen: !!billableDoc };
    return { count, billableSeen: !!billableDoc };
  } catch {
    return { count: 0, billableSeen: false };
  }
}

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
  const usage = authed ? await monthlyServiceUsage() : null;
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
          // WhatsApp Cloud API charge warning guard (Admin → Overview / Features).
          chargeGuardOn: cfg.chargeGuardOn !== "false",
          monthlyServiceCount: usage?.count ?? 0,
          billableServiceSeenThisMonth: usage?.billableSeen ?? false,
          // Module switch (Admin → Features): hides products/orders across the UI.
          commerceOn: cfg.commerceOn !== "false",
          // Only true when booking could actually work — the composer hides the
          // "Send booking" action otherwise rather than offering a dead end.
          bookingOn: cfg.formsOn !== "false" && (await bookingReady()),
        }
      : {}),
  });
}
