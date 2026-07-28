import Link from "next/link";
import { BookOpen, ArrowLeft, Code2 } from "lucide-react";
import { docsByGroup } from "@/server/docs/docs-content";
import { DocsNav } from "@/components/docs/docs-nav";

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "WhatFree";
const SOURCE_URL = process.env.NEXT_PUBLIC_SOURCE_URL || "https://github.com/";

// Public docs shell. Deliberately outside the authenticated app: someone
// evaluating the project — or an operator locked out of their own install —
// can still read the setup instructions.
export default function DocsLayout({ children }: { children: React.ReactNode }) {
  const groups = docsByGroup();

  return (
    <div className="min-h-full bg-white dark:bg-[#0b141a]">
      <header className="sticky top-0 z-20 border-b border-black/6 bg-[#008069] text-white dark:border-[#222d34] dark:bg-[#202c33]">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Link href="/docs" className="flex items-center gap-2 font-semibold tracking-tight">
            <BookOpen className="h-4.5 w-4.5" />
            <span>{APP_NAME} docs</span>
          </Link>
          <div className="flex-1" />
          <a
            href={SOURCE_URL}
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13.5px] transition hover:bg-white/15 sm:flex"
          >
            <Code2 className="h-4 w-4" /> Source
          </a>
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13.5px] transition hover:bg-white/15"
          >
            <ArrowLeft className="h-4 w-4" /> App
          </Link>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 lg:flex-row lg:gap-10">
        <DocsNav
          groups={groups.map((g) => ({
            group: g.group,
            pages: g.pages.map((p) => ({ slug: p.slug, title: p.title })),
          }))}
        />
        <main className="min-w-0 flex-1 pb-16">{children}</main>
      </div>

      <footer className="border-t border-black/6 dark:border-[#222d34]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-6 text-[13px] text-muted-foreground">
          <span>{APP_NAME} — self-hosted, AGPL-3.0.</span>
          <Link href="/terms" className="hover:text-foreground">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          {/* AGPL §13: a network user must be able to get the source. */}
          <a href={SOURCE_URL} target="_blank" rel="noreferrer" className="hover:text-foreground">
            Source code
          </a>
        </div>
      </footer>
    </div>
  );
}
