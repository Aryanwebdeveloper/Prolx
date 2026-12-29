import { createClient } from "../../../../supabase/server";
import { permanentRedirect } from "next/navigation";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import sanitizeHtml from "sanitize-html";
import { marked } from "marked";
import { ArrowLeft, Calendar, Clock, User } from "lucide-react";
import { JsonLd, PublicPage } from "@/components/brand-layout";
import { wordsToMinutes } from "@/lib/public-content";
import { brand, pageMeta } from "@/lib/brand";
import {
  article as lookup,
  articles,
  localPreview,
} from "@/lib/public-directory";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const { data: p } = await lookup(slug);
  return p
    ? pageMeta(
        p.canonical_path || `/blog/${slug}`,
        p.meta_title || p.title,
        p.meta_description || p.excerpt || p.title,
        p.featured_image_url || undefined,
        p.image_alt || p.title,
      )
    : { robots: { index: false } };
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const { data: p, error } = await lookup(slug);
  if (error)
    return (
      <PublicPage section="Insights" title="Article temporarily unavailable">
        <Link className="vbtn" href="/blog">
          Browse articles
        </Link>
      </PublicPage>
    );
  if (!p) {
    if (!localPreview) {
      const db = await createClient();
      const { data } = await db.rpc("replaced_article", { old_slug: slug });
      if (typeof data === "string" && /^[a-z0-9-]+$/.test(data))
        permanentRedirect("/blog/" + data);
    }
    notFound();
  }

  const url = brand.origin + (p.canonical_path || "/blog/" + slug);
  const content = sanitizeHtml(await marked.parse(p.content || ""), {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags.filter((t) => t !== "h1"),
      "img",
    ],
    transformTags: { h1: "h2" },
    allowedAttributes: {
      a: ["href", "title"],
      img: ["src", "alt", "width", "height"],
    },
    allowedSchemes: ["https", "http", "mailto"],
    allowProtocolRelative: false,
  });

  const tags = (p.tags || "")
    .split(",")
    .map((t: string) => t.trim())
    .filter(Boolean);

  return (
    <PublicPage
      title={p.title}
      section="Insights"
      intro={p.excerpt || undefined}
    >
      <article className="mx-auto max-w-3xl space-y-6">
        {localPreview && <small>Local preview · Editorial draft</small>}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DFE8E7] pb-4">
          <Link
            href="/blog"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
          >
            <ArrowLeft size={15} />
            All Insights
          </Link>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#52696B]">
            {p.author_name && (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#101B1D]">
                <User size={13} className="text-[#007068]" />
                {p.author_name}
              </span>
            )}
            {(p.published_at || p.created_at) && (
              <span className="inline-flex items-center gap-1.5">
                <Calendar size={13} className="text-[#007068]" />
                {(p.published_at || p.created_at)?.slice(0, 10)}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Clock size={13} className="text-[#007068]" />
              {wordsToMinutes(p.content)} min read
            </span>
          </div>
        </div>

        {p.featured_image_url && (
          <img
            className="article-media"
            src={p.featured_image_url}
            alt={p.image_alt || p.title}
          />
        )}

        <div
          className="prose-copy text-base leading-[1.78] text-[#101B1D]"
          dangerouslySetInnerHTML={{ __html: content }}
        />

        {tags.length > 0 && (
          <div className="border-t border-[#DFE8E7] pt-5">
            <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
              Topics
            </span>
            <div className="tag-list mt-2">
              {tags.map((t: string) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#101B1D]">
              Planning a similar project?
            </h2>
            <p className="text-xs text-[#52696B]">
              Talk with the PROLX team about your website, SaaS, or software
              goals.
            </p>
          </div>
          <Link href="/contact" className="action">
            Start a Conversation
          </Link>
        </div>
        <div className="grid gap-4">
          {p.related_service && (
            <Link className="text-link" href={"/services/" + p.related_service}>
              Related service ↗
            </Link>
          )}
          <Link
            href={
              p.related_project
                ? "/portfolio/" + p.related_project
                : "/portfolio"
            }
            className="text-link"
          >
            Explore related work ↗
          </Link>
          {(await articles()).data
            ?.filter((x) => x.slug !== slug && x.category === p.category)
            .slice(0, 2)
            .map((x) => (
              <Link key={x.slug} href={"/blog/" + x.slug}>
                {x.title} ↗
              </Link>
            ))}
        </div>
      </article>

      <JsonLd
        value={{
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: p.title,
          description: p.excerpt,
          url,
          datePublished: p.published_at || undefined,
          image: p.featured_image_url
            ? new URL(p.featured_image_url, brand.origin).href
            : undefined,
          author: p.author_name
            ? { "@type": "Person", name: p.author_name }
            : undefined,
        }}
      />
    </PublicPage>
  );
}
