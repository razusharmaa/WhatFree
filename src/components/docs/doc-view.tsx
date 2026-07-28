import Link from "next/link";
import { Info, AlertTriangle, ArrowRight, ExternalLink, ChevronRight } from "lucide-react";
import type { DocBlock, DocPage } from "@/server/docs/docs-content";

// Renders one documentation page from its block list. Server component — no
// interactivity is needed, so this ships zero JavaScript to the reader.

function Blocks({ blocks }: { blocks: DocBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "text":
            return (
              <p key={i} className="mt-4 text-[15.5px] leading-relaxed text-foreground/80">
                {b.body}
              </p>
            );

          case "steps":
            return (
              <section key={i} className="mt-7">
                {b.title && <h3 className="text-[15px] font-semibold tracking-tight">{b.title}</h3>}
                <ol className="mt-3 space-y-2.5">
                  {b.items.map((s, j) => (
                    <li key={j} className="flex gap-3">
                      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-[#00a884]/12 text-[12px] font-semibold text-[#008069] dark:text-[#25d366]">
                        {j + 1}
                      </span>
                      <span className="text-[15px] leading-relaxed text-foreground/80">{s}</span>
                    </li>
                  ))}
                </ol>
              </section>
            );

          case "fields":
            return (
              <section key={i} className="mt-7">
                {b.title && <h3 className="text-[15px] font-semibold tracking-tight">{b.title}</h3>}
                <dl className="mt-3 divide-y divide-black/5 overflow-hidden rounded-xl border border-black/6 dark:divide-[#222d34] dark:border-[#222d34]">
                  {b.items.map((f, j) => (
                    <div key={j} className="p-3.5 sm:flex sm:gap-4">
                      <dt className="shrink-0 text-[14px] font-medium sm:w-56">{f.name}</dt>
                      <dd className="mt-1 text-[14px] leading-relaxed text-muted-foreground sm:mt-0">
                        {f.body}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            );

          case "note": {
            const warn = b.tone === "warn";
            return (
              <p
                key={i}
                className={`mt-5 flex gap-2.5 rounded-xl border p-3.5 text-[14px] leading-relaxed ${
                  warn
                    ? "border-[#dc6803]/25 bg-[#dc6803]/8 text-[#93370d] dark:text-[#fdb022]"
                    : "border-[#00a884]/25 bg-[#00a884]/8 text-[#054f31] dark:text-[#7ee2b8]"
                }`}
              >
                {warn ? (
                  <AlertTriangle className="mt-px h-4 w-4 shrink-0" />
                ) : (
                  <Info className="mt-px h-4 w-4 shrink-0" />
                )}
                <span>{b.body}</span>
              </p>
            );
          }

          case "code":
            return (
              <figure key={i} className="mt-5">
                {b.label && (
                  <figcaption className="mb-1.5 text-[12.5px] font-medium text-muted-foreground">
                    {b.label}
                  </figcaption>
                )}
                <pre className="overflow-x-auto rounded-xl border border-black/6 bg-[#f6f8fa] p-3.5 text-[13px] leading-relaxed dark:border-[#222d34] dark:bg-[#0d1117]">
                  <code>{b.body}</code>
                </pre>
              </figure>
            );

          case "faq":
            return (
              <section key={i} className="mt-7">
                <h3 className="text-[15px] font-semibold tracking-tight">Common problems</h3>
                <div className="mt-3 space-y-3">
                  {b.items.map((f, j) => (
                    <details
                      key={j}
                      className="group rounded-xl border border-black/6 p-3.5 dark:border-[#222d34]"
                    >
                      <summary className="flex cursor-pointer list-none items-center gap-2 text-[14.5px] font-medium">
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                        {f.q}
                      </summary>
                      <p className="mt-2 pl-6 text-[14px] leading-relaxed text-muted-foreground">
                        {f.a}
                      </p>
                    </details>
                  ))}
                </div>
              </section>
            );
        }
      })}
    </>
  );
}

export function DocView({ page, prev, next }: { page: DocPage; prev?: DocPage; next?: DocPage }) {
  return (
    <article className="min-w-0">
      <p className="text-[12.5px] font-medium uppercase tracking-wide text-[#008069] dark:text-[#25d366]">
        {page.group}
      </p>
      <h1 className="mt-1 text-[26px] font-semibold tracking-tight sm:text-[30px]">{page.title}</h1>
      <p className="mt-1.5 text-[16px] leading-relaxed text-muted-foreground">{page.summary}</p>

      {page.adminHref && (
        <Link
          href={page.adminHref}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#00a884]/10 px-3 py-1.5 text-[13.5px] font-medium text-[#008069] transition hover:bg-[#00a884]/18 dark:text-[#25d366]"
        >
          Open this screen <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      )}

      <Blocks blocks={page.blocks} />

      {(prev || next) && (
        <nav className="mt-12 flex flex-col gap-2.5 border-t border-black/6 pt-6 sm:flex-row dark:border-[#222d34]">
          {prev && (
            <Link
              href={`/docs/${prev.slug}`}
              className="flex-1 rounded-xl border border-black/6 p-3.5 transition hover:border-[#00a884]/40 dark:border-[#222d34]"
            >
              <span className="text-[12.5px] text-muted-foreground">Previous</span>
              <span className="mt-0.5 block text-[14.5px] font-medium">{prev.title}</span>
            </Link>
          )}
          {next && (
            <Link
              href={`/docs/${next.slug}`}
              className="flex-1 rounded-xl border border-black/6 p-3.5 text-right transition hover:border-[#00a884]/40 dark:border-[#222d34]"
            >
              <span className="text-[12.5px] text-muted-foreground">Next</span>
              <span className="mt-0.5 flex items-center justify-end gap-1.5 text-[14.5px] font-medium">
                {next.title} <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          )}
        </nav>
      )}
    </article>
  );
}
