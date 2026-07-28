"use client";

// Docs sidebar. Client-only because it highlights the active page and collapses
// into a details/summary on phones — the content itself is server-rendered.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";

type Group = { group: string; pages: { slug: string; title: string }[] };

function List({ groups, pathname }: { groups: Group[]; pathname: string }) {
  return (
    <>
      {groups.map((g) => (
        <div key={g.group} className="mb-5">
          <p className="mb-1.5 px-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
            {g.group}
          </p>
          <ul className="space-y-0.5">
            {g.pages.map((p) => {
              const active = pathname === `/docs/${p.slug}`;
              return (
                <li key={p.slug}>
                  <Link
                    href={`/docs/${p.slug}`}
                    aria-current={active ? "page" : undefined}
                    className={`block rounded-lg px-2.5 py-1.5 text-[14px] transition ${
                      active
                        ? "bg-[#00a884]/12 font-medium text-[#008069] dark:text-[#25d366]"
                        : "text-foreground/70 hover:bg-black/4 hover:text-foreground dark:hover:bg-white/5"
                    }`}
                  >
                    {p.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

export function DocsNav({ groups }: { groups: Group[] }) {
  const pathname = usePathname();

  return (
    <>
      {/* Phones: a disclosure above the content rather than a hidden drawer. */}
      <details className="mb-2 w-full rounded-xl border border-black/6 lg:hidden dark:border-[#222d34]">
        <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-[14px] font-medium">
          <Menu className="h-4 w-4" /> All pages
        </summary>
        <nav className="border-t border-black/6 p-2 dark:border-[#222d34]">
          <List groups={groups} pathname={pathname} />
        </nav>
      </details>

      <nav className="sticky top-20 hidden h-fit w-56 shrink-0 lg:block">
        <List groups={groups} pathname={pathname} />
      </nav>
    </>
  );
}
