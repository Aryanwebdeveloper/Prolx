import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, Calendar, Clock } from "lucide-react";
import { wordsToMinutes } from "@/lib/public-content";

interface BlogPostRow {
  id: string;
  slug: string;
  title: string;
  category?: string | null;
  excerpt?: string | null;
  content?: string | null;
  read_minutes?: number | null;
  author_name?: string | null;
  featured_image_url?: string | null;
  published_at?: string | null;
  created_at?: string | null;
}

const NEXT_IMAGE_HOSTS = new Set([
  "images.unsplash.com",
  "res.cloudinary.com",
  "kwovoytawechpatjfevi.supabase.co",
  "api.dicebear.com",
]);

function isOptimizableSrc(src?: string | null): boolean {
  if (!src) return false;
  if (src.startsWith("/")) return true;
  try {
    return NEXT_IMAGE_HOSTS.has(new URL(src).hostname);
  } catch {
    return false;
  }
}

function PostMedia({
  src,
  alt,
  sizes,
  iconSize,
}: {
  src?: string | null;
  alt: string;
  sizes: string;
  iconSize: number;
}) {
  if (!src) {
    return (
      <div className="flex h-full w-full items-center justify-center text-[#007068]">
        <BookOpen size={iconSize} strokeWidth={1.3} />
      </div>
    );
  }

  if (isOptimizableSrc(src)) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        loading="lazy"
        sizes={sizes}
        className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
    />
  );
}

export default function InsightsSection({ posts }: { posts: BlogPostRow[] }) {
  if (!posts || posts.length === 0) return null;

  const isSingle = posts.length === 1;
  const lead = posts[0];

  return (
    <section className="border-b border-[#DFE8E7] bg-white py-8 sm:py-12 lg:py-16">
      <div className="wrap">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <span className="kicker">Insights &amp; Editorial</span>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.04em] text-[#101B1D] sm:text-5xl">
              Insights for a{" "}
              <span className="text-[#007068]">technology-driven world.</span>
            </h2>
          </div>
          <Link
            href="/blog"
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
          >
            View All Insights
            <ArrowRight size={15} />
          </Link>
        </div>

        {/* Single-Article Featured Editorial Layout */}
        {isSingle ? (
          <article className="group mt-7 grid grid-cols-1 overflow-hidden rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] shadow-sm lg:grid-cols-12">
            <Link
              href={`/blog/${lead.slug}`}
              className="relative block min-h-[220px] sm:min-h-[280px] overflow-hidden bg-[#EAF5F3] lg:col-span-5"
            >
              <PostMedia
                src={lead.featured_image_url}
                alt={lead.title}
                sizes="(max-width: 1024px) 95vw, 520px"
                iconSize={48}
              />
            </Link>

            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded-full bg-[#EAF5F3] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                    Featured · {lead.category || "Insights"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-[#52696B]">
                    <Clock size={12} />
                    {lead.read_minutes ?? wordsToMinutes(lead.content || "")} min read
                  </span>
                </div>

                <h3 className="mt-3 text-2xl font-semibold leading-tight tracking-[-0.03em] text-[#101B1D] sm:text-3xl">
                  <Link href={`/blog/${lead.slug}`} className="hover:text-[#007068] transition-colors">
                    {lead.title}
                  </Link>
                </h3>

                {lead.excerpt && (
                  <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-[#52696B] sm:text-base">
                    {lead.excerpt}
                  </p>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#DFE8E7] pt-4">
                <div className="flex items-center gap-3 text-xs text-[#52696B]">
                  {lead.author_name && (
                    <span className="font-semibold text-[#101B1D]">{lead.author_name}</span>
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
        ) : (
          <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {posts.slice(0, 3).map((post) => (
              <article
                key={post.id}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#DFE8E7] bg-white shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#007068] hover:shadow-lg"
              >
                <div>
                  <Link
                    href={`/blog/${post.slug}`}
                    className="relative block aspect-[16/10] overflow-hidden bg-[#F5F8F8]"
                  >
                    <PostMedia
                      src={post.featured_image_url}
                      alt={post.title}
                      sizes="(max-width: 768px) 95vw, 390px"
                      iconSize={36}
                    />
                  </Link>
                  <div className="p-5">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                      {post.category || "Insights"}
                    </span>
                    <h3 className="mt-1.5 text-lg font-semibold leading-snug tracking-[-0.025em] text-[#101B1D] group-hover:text-[#007068]">
                      <Link href={`/blog/${post.slug}`}>{post.title}</Link>
                    </h3>
                    {post.excerpt && (
                      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#52696B]">
                        {post.excerpt}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-[#DFE8E7] px-5 py-3.5 text-xs text-[#52696B]">
                  <span>
                    {[
                      post.author_name,
                      (post.published_at || post.created_at)?.slice(0, 10),
                      `${post.read_minutes ?? wordsToMinutes(post.content || "")} min`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <Link
                    href={`/blog/${post.slug}`}
                    className="inline-flex items-center gap-1 font-semibold text-[#007068] hover:underline"
                  >
                    Read <ArrowRight size={13} />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
