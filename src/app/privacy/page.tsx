import type { Metadata } from "next";
import { PRIVACY, LEGAL_PLACEHOLDER } from "@/server/docs/legal-content";
import { LegalView } from "@/components/docs/legal-view";
import { getAppConfig } from "@/server/config/app-config";

// Reads the operator's business name from the database, so it must not be
// frozen at build time — a legal page naming the wrong company is worse than
// the small cost of rendering it per request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "What personal data this WhatsApp messaging service holds, why, and your rights over it.",
  alternates: { canonical: "/privacy" },
  robots: { index: true, follow: true },
};

export default async function PrivacyPage() {
  const cfg = await getAppConfig().catch(() => null);
  const business = (cfg?.appName || "").trim();
  const named = !!business && business !== "WhatFree";

  const doc = named
    ? {
        ...PRIVACY,
        intro: PRIVACY.intro.map((p) => p.split(LEGAL_PLACEHOLDER).join(business)),
        sections: PRIVACY.sections.map((s) => ({
          ...s,
          paragraphs: s.paragraphs.map((p) => p.split(LEGAL_PLACEHOLDER).join(business)),
        })),
      }
    : PRIVACY;

  return <LegalView doc={doc} showTemplateNotice={!named} />;
}
