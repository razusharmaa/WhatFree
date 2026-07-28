import type { Metadata } from "next";
import { TERMS, LEGAL_PLACEHOLDER } from "@/server/docs/legal-content";
import { LegalView } from "@/components/docs/legal-view";
import { getAppConfig } from "@/server/config/app-config";

// Reads the operator's business name from the database, so it must not be
// frozen at build time — a legal page naming the wrong company is worse than
// the small cost of rendering it per request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The terms governing use of this WhatsApp messaging service.",
  alternates: { canonical: "/terms" },
  robots: { index: true, follow: true },
};

export default async function TermsPage() {
  // Swap the placeholder for the operator's real business name once they have
  // set one, and only nag about the template while it is still unset.
  const cfg = await getAppConfig().catch(() => null);
  const business = (cfg?.appName || "").trim();
  const named = !!business && business !== "WhatFree";

  const doc = named
    ? {
        ...TERMS,
        intro: TERMS.intro.map((p) => p.split(LEGAL_PLACEHOLDER).join(business)),
        sections: TERMS.sections.map((s) => ({
          ...s,
          paragraphs: s.paragraphs.map((p) => p.split(LEGAL_PLACEHOLDER).join(business)),
        })),
      }
    : TERMS;

  return <LegalView doc={doc} showTemplateNotice={!named} />;
}
