import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Layers3, Sparkles } from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import { CollectionNotice } from "@/components/public-content";
import {
  publicProjects,
  SPECTRUM_ASSETS,
  type Project,
} from "@/lib/public-content";
import { externalUrl, pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/portfolio",
  "Our Work & Case Studies",
  "Explore delivered software platforms, SaaS applications, e-commerce systems, and UI/UX product concepts built by PROLX.",
);

function isConcept(p: Project) {
  const c = (p.client || "").toLowerCase();
  const cat = (p.category || "").toLowerCase();
  const s = (p.summary || "").toLowerCase();
  return (
    c.includes("concept") || cat === "ui/ux design" || s.includes("concept")
  );
}

export default async function Portfolio({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; view?: string }>;
}) {
  const { q = "", category = "", view = "work" } = await searchParams;
  const { data, error } = await publicProjects();
  const projects = [...(data || [])].sort(
    (a, b) => Number(isConcept(a)) - Number(isConcept(b)),
  );
  const categories = Array.from(
    new Set(projects.map((p) => p.category).filter(Boolean)),
  );
  const selected = projects.filter(
    (p) =>
      (!category || p.category === category) &&
      (q || category || isConcept(p) === (view === "concepts")) &&
      [p.name, p.category, p.summary, p.industry]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );

  return (
    <PublicPage
      section="Our Work"
      title="Selected work"
      intro="Explore delivered client software platforms alongside UI/UX product concepts designed by the PROLX team."
    >
      <div className="space-y-8">
        <div className="vlinks">
          <Link href="/portfolio">Client work and products</Link>
          <Link href="/portfolio?view=concepts">Design concepts ↗</Link>
        </div>
        <form className="filters">
          <label>
            Search projects
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Project, industry, or stack"
            />
          </label>
          <label>
            Category
            <select name="category" defaultValue={category}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c!} value={c!}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="action">
            Filter Projects
          </button>
          {(q || category) && (
            <Link href="/portfolio" className="text-link">
              Clear filters
            </Link>
          )}
        </form>
        {view === "concepts" && !q && !category && (
          <a className="text-link" href="#design">
            View design showcase ↓
          </a>
        )}

        {selected.length > 0 ? (
          <div className="space-y-6">
            {selected.map((p, idx) => {
              const concept = isConcept(p);
              const live = externalUrl(p.live_url);
              const techs = (p.tech_stack || "")
                .split(",")
                .map((t: string) => t.trim())
                .filter(Boolean);

              return (
                <article
                  key={p.id}
                  className={`grid grid-cols-1 overflow-hidden rounded-3xl border shadow-sm lg:grid-cols-12 ${
                    idx === 0
                      ? "border-[#007068]/30 bg-gradient-to-br from-[#004C48] to-[#101B1D] text-white"
                      : "border-[#DFE8E7] bg-white text-[#101B1D]"
                  }`}
                >
                  <Link
                    href={`/portfolio/${p.slug}`}
                    className="block overflow-hidden bg-[#EAF5F3] lg:col-span-6"
                  >
                    {p.slug === "mitms" ? (
                      <img
                        src="/work/mitms-drive.webp"
                        width="1286"
                        height="470"
                        className="h-full object-contain"
                        alt="MITMS driver application presentation"
                      />
                    ) : p.slug.includes("spectrum") ? (
                      <picture>
                        <source
                          media="(max-width:600px)"
                          srcSet={SPECTRUM_ASSETS.homepageMobile.replaceAll(
                            " ",
                            "%20",
                          )}
                        />
                        <img
                          className="w-full object-cover object-top max-h-[400px]"
                          width="896"
                          height="626"
                          loading="lazy"
                          src={SPECTRUM_ASSETS.homepageDesktop}
                          alt="Spectrum Marketers storefront"
                        />
                      </picture>
                    ) : p.featured_image_url ? (
                      <div className="relative aspect-[16/10] h-full w-full">
                        <Image
                          src={p.featured_image_url}
                          alt={p.name}
                          fill
                          loading="lazy"
                          sizes="(max-width: 1024px) 95vw, 560px"
                          className="object-cover transition-transform duration-500 hover:scale-[1.03]"
                        />
                      </div>
                    ) : (
                      <div className="flex aspect-[16/10] h-full items-center justify-center text-[#007068]">
                        <Layers3 size={48} strokeWidth={1.3} />
                      </div>
                    )}
                  </Link>

                  <div className="flex flex-col justify-between p-6 sm:p-9 lg:col-span-6">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                            concept
                              ? idx === 0
                                ? "bg-[#FA6B3C]/20 text-[#FFB39A]"
                                : "bg-[#FFF4EF] text-[#C84419]"
                              : idx === 0
                                ? "bg-white/10 text-[#7FD3C9]"
                                : "bg-[#EAF5F3] text-[#007068]"
                          }`}
                        >
                          {concept ? (
                            <>
                              <Sparkles size={11} />
                              UI/UX Concept
                            </>
                          ) : p.client?.toLowerCase().includes("prolx") ? (
                            "Prolx product"
                          ) : p.client ||
                            [
                              "mitms",
                              "bake-bazaar-mart",
                              "spectrum-marketers",
                            ].includes(p.slug) ? (
                            "Client delivery"
                          ) : (
                            "Portfolio project"
                          )}
                        </span>
                        {p.category && (
                          <span
                            className={`text-xs ${
                              idx === 0 ? "text-[#B6C8CA]" : "text-[#52696B]"
                            }`}
                          >
                            {p.category}
                          </span>
                        )}
                      </div>

                      <h2 className="mt-3 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
                        <Link
                          href={`/portfolio/${p.slug}`}
                          className="hover:underline"
                        >
                          {p.name}
                        </Link>
                      </h2>

                      <p
                        className={`mt-3 text-sm leading-relaxed ${
                          idx === 0 ? "text-[#C6D5D7]" : "text-[#52696B]"
                        }`}
                      >
                        {p.summary?.split(/\s+/).slice(0, 25).join(" ")}
                      </p>

                      {techs.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {techs.slice(0, 3).map((t: string) => (
                            <span
                              key={t}
                              className={`rounded-md border px-2.5 py-0.5 font-mono text-[11px] ${
                                idx === 0
                                  ? "border-white/15 bg-white/5 text-[#E4EFEF]"
                                  : "border-[#DFE8E7] bg-[#F5F8F8] text-[#52696B]"
                              }`}
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-4 pt-4 border-t border-current/10">
                      <Link
                        href={`/portfolio/${p.slug}`}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold ${
                          idx === 0
                            ? "bg-white text-[#101B1D] hover:bg-[#EAF5F3]"
                            : "bg-[#007068] text-white hover:bg-[#004C48]"
                        }`}
                      >
                        Explore Case Study
                        <ArrowRight size={15} />
                      </Link>
                      {live && (
                        <a
                          href={live}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 text-sm font-semibold hover:underline ${
                            idx === 0 ? "text-[#7FD3C9]" : "text-[#007068]"
                          }`}
                        >
                          Visit Live Product
                          <ArrowUpRight size={14} />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : view === "concepts" && !q && !category ? null : (
          <CollectionNotice
            href="/portfolio"
            error={!!error}
            empty={
              projects.length
                ? "No projects match those filters."
                : "Published projects will appear here."
            }
          />
        )}
      </div>
      {view === "concepts" && !q && !category && (
        <Link
          id="design"
          href="/portfolio/bake-bazaar-mart"
          className="text-link"
        >
          Bake Bazaar Mart is now in delivered work ↗
        </Link>
      )}
    </PublicPage>
  );
}
