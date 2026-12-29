import Link from "next/link";
import { ArrowRight, BookOpen, Calendar, Clock } from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import { CollectionNotice, More } from "@/components/public-content";
import { articles, localPreview } from "@/lib/public-directory";
import { wordsToMinutes } from "@/lib/public-content";
import { pageMeta } from "@/lib/brand";

export async function generateMetadata() {
  const { error } = await articles();
  return {
    ...pageMeta(
      "/blog",
      "Insights & Engineering Blog",
      "Perspectives from PROLX on software engineering, product design, business systems, and digital growth.",
    ),
    ...(error ? { robots: { index: false } } : {}),
  };
}

export default async function BlogPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; page?: string }>;
}) {
  const { category, q = "", page = "1" } = await searchParams;
  const { data, error } = await articles();
  const rows = data || [];
  const filtered = rows.filter(
    (p) =>
      (!category || p.category === category) &&
      [p.title, p.excerpt, p.author_name]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const list = [
    ...filtered.filter((p) => p.featured),
    ...filtered.filter((p) => !p.featured),
  ];
  const pages = Math.max(1, Math.ceil(list.length / 9));
  const current = Math.max(1, Math.min(Number.parseInt(page, 10) || 1, pages));
  const visible = list.slice((current - 1) * 9, current * 9);
  const link = (n: number) =>
    "/blog?" +
    new URLSearchParams({ q, category: category || "", page: String(n) });

  return (
    <PublicPage
      section="Insights"
      title="Insights"
      intro="Practical guides to choosing, testing and running business software."
    >
      <div className="space-y-8">
        {localPreview && (
          <small>Local preview · Drafts awaiting editorial review</small>
        )}
        {error && (
          <a className="text-link" href="/blog">
            Retry articles
          </a>
        )}
        {rows.length > 0 && (
          <form className="filters">
            <label>
              Search articles
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Title, topic, or author"
              />
            </label>
            <label>
              Topic
              <select name="category" defaultValue={category}>
                <option value="">All topics</option>
                {Array.from(
                  new Set(rows.map((p) => p.category).filter(Boolean)),
                ).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="action">
              Browse Topic
            </button>
            {(q || category) && (
              <Link href="/blog" className="text-link">
                Clear
              </Link>
            )}
          </form>
        )}

        {visible.length === 1 ? (
          (() => {
            const lead = visible[0];
            return (
              <article className="grid grid-cols-1 overflow-hidden rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] shadow-sm lg:grid-cols-12">
                <Link
                  href={`/blog/${lead.slug}`}
                  className="block overflow-hidden bg-[#EAF5F3] lg:col-span-6"
                >
                  {lead.featured_image_url ? (
                    <img
                      src={lead.featured_image_url}
                      alt={lead.image_alt || lead.title}
                      className="h-full w-full min-h-[260px] max-h-[420px] object-cover"
                    />
                  ) : (
                    <div className="flex h-full min-h-[260px] items-center justify-center text-[#007068]">
                      <BookOpen size={48} />
                    </div>
                  )}
                </Link>
                <div className="flex flex-col justify-between p-7 sm:p-10 lg:col-span-6">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="rounded-full bg-[#EAF5F3] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                        {lead.category || "Insights"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-[#52696B]">
                        <Clock size={12} />
                        {wordsToMinutes(lead.content)} min read
                      </span>
                    </div>
                    <h2 className="mt-4 text-2xl font-semibold tracking-[-0.03em] text-[#101B1D] sm:text-3xl">
                      <Link
                        href={`/blog/${lead.slug}`}
                        className="hover:text-[#007068]"
                      >
                        {lead.title}
                      </Link>
                    </h2>
                    {lead.excerpt && (
                      <p className="mt-3 text-sm leading-relaxed text-[#52696B] sm:text-base">
                        {lead.excerpt}
                      </p>
                    )}
                  </div>

                  <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-[#DFE8E7] pt-5">
                    <div className="flex items-center gap-3 text-xs text-[#52696B]">
                      {lead.author_name && (
                        <span className="font-semibold text-[#101B1D]">
                          {lead.author_name}
                        </span>
                      )}
                      {(lead.published_at || lead.created_at) && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={12} />
                          {(lead.published_at || lead.created_at)?.slice(0, 10)}
                        </span>
                      )}
                    </div>
                    <Link href={`/blog/${lead.slug}`} className="action">
                      Read Article
                      <ArrowRight size={15} />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })()
        ) : visible.length > 1 ? (
          <div className="card-grid">
            {visible.map((p) => (
              <article
                className="card flex flex-col justify-between"
                key={p.slug}
              >
                <div>
                  {p.featured_image_url && (
                    <img
                      className="mb-4 aspect-[16/10] w-full rounded-xl object-cover bg-[#F5F8F8]"
                      src={p.featured_image_url}
                      alt={p.image_alt || p.title}
                      loading="lazy"
                    />
                  )}
                  <span className="tag">
                    {p.featured ? "Featured · " : ""}
                    {p.category}
                  </span>
                  <h2>
                    <Link
                      href={`/blog/${p.slug}`}
                      className="hover:text-[#007068]"
                    >
                      {p.title}
                    </Link>
                  </h2>
                  <p className="text-sm">{p.excerpt}</p>
                </div>
                <div className="mt-5 border-t border-[#DFE8E7] pt-3.5">
                  <small className="block text-xs text-[#52696B]">
                    {[
                      p.author_name,
                      (p.published_at || p.created_at)?.slice(0, 10),
                      `${wordsToMinutes(p.content)} min read`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  <More href={`/blog/${p.slug}`}>Read article</More>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <CollectionNotice
            error={!!error}
            href="/blog"
            empty="There are no published articles for this selection."
          />
        )}

        {pages > 1 && (
          <nav className="actions mt-5" aria-label="Article pages">
            {current > 1 && <More href={link(current - 1)}>Previous page</More>}
            <span className="text-sm text-[#52696B]">
              Page {current} of {pages}
            </span>
            {current < pages && <More href={link(current + 1)}>Next page</More>}
          </nav>
        )}
      </div>
    </PublicPage>
  );
}
