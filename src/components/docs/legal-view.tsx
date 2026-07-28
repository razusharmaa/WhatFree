import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { LegalDoc } from "@/server/docs/legal-content";

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "WhatFree";
const SOURCE_URL = process.env.NEXT_PUBLIC_SOURCE_URL || "https://github.com/";

/**
 * Renders a legal document. Server component — plain prose, no JS.
 * `showTemplateNotice` warns the operator (not their customers) that the
 * placeholders still need filling in; it disappears once they have been.
 */
export function LegalView({
  doc,
  showTemplateNotice,
}: {
  doc: LegalDoc;
  showTemplateNotice: boolean;
}) {
  return (
    <div className="min-h-full bg-white dark:bg-[#0b141a]">
      <header className="border-b border-black/6 bg-[#008069] text-white dark:border-[#222d34] dark:bg-[#202c33]">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-4 px-4">
          <Link href="/" className="font-semibold tracking-tight">
            {APP_NAME}
          </Link>
          <div className="flex-1" />
          <Link href="/terms" className="text-[13.5px] hover:underline">
            Terms
          </Link>
          <Link href="/privacy" className="text-[13.5px] hover:underline">
            Privacy
          </Link>
          <Link href="/docs" className="text-[13.5px] hover:underline">
            Docs
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 pb-20">
        <h1 className="text-[28px] font-semibold tracking-tight sm:text-[32px]">{doc.title}</h1>
        <p className="mt-1.5 text-[15.5px] text-muted-foreground">{doc.summary}</p>
        <p className="mt-1 text-[13px] text-muted-foreground">
          Last updated{" "}
          <time dateTime={doc.updated}>
            {new Date(doc.updated).toLocaleDateString(undefined, {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </time>
        </p>

        {showTemplateNotice && (
          <div className="mt-6 flex gap-2.5 rounded-xl border border-[#dc6803]/25 bg-[#dc6803]/8 p-4 text-[14px] leading-relaxed text-[#93370d] dark:text-[#fdb022]">
            <AlertTriangle className="mt-px h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">Operator: this is still a template.</strong> Replace
              the bracketed placeholders with your business details, add your refund and delivery
              terms, and have it reviewed for your jurisdiction before you rely on it. It is a
              sensible starting point, not legal advice.
            </span>
          </div>
        )}

        {doc.intro.map((p, i) => (
          <p key={i} className="mt-4 text-[15.5px] leading-relaxed text-foreground/80">
            {p}
          </p>
        ))}

        {doc.sections.map((s) => (
          <section key={s.heading} className="mt-8">
            <h2 className="text-[17px] font-semibold tracking-tight">{s.heading}</h2>
            {s.paragraphs.map((p, i) => (
              <p key={i} className="mt-2.5 text-[15.5px] leading-relaxed text-foreground/80">
                {p}
              </p>
            ))}
            {s.list && (
              <ul className="mt-3 space-y-1.5">
                {s.list.map((li, i) => (
                  <li
                    key={i}
                    className="flex gap-2.5 text-[15px] leading-relaxed text-foreground/80"
                  >
                    <span
                      className="mt-2 size-1.5 shrink-0 rounded-full bg-[#00a884]"
                      aria-hidden
                    />
                    {li}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}

        <footer className="mt-14 border-t border-black/6 pt-6 text-[13px] text-muted-foreground dark:border-[#222d34]">
          <p>
            Powered by {APP_NAME}, self-hosted open-source software licensed under the GNU AGPL-3.0.{" "}
            {/* AGPL §13: network users must be able to obtain the source. */}
            <a
              href={SOURCE_URL}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Get the source code
            </a>
            .
          </p>
        </footer>
      </main>
    </div>
  );
}
