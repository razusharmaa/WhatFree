import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DOCS, docBySlug } from "@/server/docs/docs-content";
import { DocView } from "@/components/docs/doc-view";

// Static: the docs are content, so they prerender at build time and cost
// nothing to serve. `params` is a Promise in this version of Next.
export function generateStaticParams() {
  return DOCS.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = docBySlug(slug);
  if (!page) return { title: "Not found" };
  return {
    title: page.title,
    description: page.summary,
    alternates: { canonical: `/docs/${page.slug}` },
    robots: { index: true, follow: true },
    openGraph: {
      title: page.title,
      description: page.summary,
      url: `/docs/${page.slug}`,
      type: "article",
    },
  };
}

export default async function DocPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = docBySlug(slug);
  if (!page) notFound();

  // Prev/next follow the sidebar order so "keep reading" matches the index.
  const i = DOCS.findIndex((d) => d.slug === slug);
  return <DocView page={page} prev={DOCS[i - 1]} next={DOCS[i + 1]} />;
}
