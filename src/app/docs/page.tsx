import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { docsByGroup } from "@/server/docs/docs-content";

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "WhatFree";

export const metadata: Metadata = {
  title: "Documentation",
  description: `Setup and configuration guides for every ${APP_NAME} admin screen — WhatsApp Cloud API credentials, webhooks, team roles, automation, booking, broadcasts and analytics.`,
  alternates: { canonical: "/docs" },
  // Public, unlike the app itself.
  robots: { index: true, follow: true },
};

export default function DocsIndex() {
  const groups = docsByGroup();

  return (
    <div className="min-w-0">
      <h1 className="text-[28px] font-semibold tracking-tight sm:text-[32px]">Documentation</h1>
      <p className="mt-2 max-w-2xl text-[16px] leading-relaxed text-muted-foreground">
        Every configuration screen in {APP_NAME}, explained — what each field wants, why something
        is greyed out, and what to check when nothing happens. New here? Start with{" "}
        <Link
          href="/docs/getting-started"
          className="font-medium text-[#008069] underline underline-offset-2 dark:text-[#25d366]"
        >
          Getting started
        </Link>
        .
      </p>

      {groups.map((g) => (
        <section key={g.group} className="mt-9">
          <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
            {g.group}
          </h2>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {g.pages.map((p) => (
              <li key={p.slug}>
                <Link
                  href={`/docs/${p.slug}`}
                  className="group flex h-full flex-col rounded-xl border border-black/6 p-4 transition hover:border-[#00a884]/45 hover:bg-[#00a884]/4 dark:border-[#222d34]"
                >
                  <span className="flex items-center gap-1.5 text-[15px] font-medium">
                    {p.title}
                    <ArrowRight className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-60" />
                  </span>
                  <span className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">
                    {p.summary}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
