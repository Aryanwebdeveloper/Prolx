import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Layers3, Sparkles } from "lucide-react";
import { SPECTRUM_ASSETS, type Project } from "@/lib/public-content";
import { externalUrl } from "@/lib/brand";

function isConceptProject(p: Project): boolean {
  const client = (p.client || "").toLowerCase();
  const cat = (p.category || "").toLowerCase();
  const summary = (p.summary || "").toLowerCase();
  return (
    client.includes("concept") ||
    cat === "ui/ux design" ||
    summary.includes("concept")
  );
}

const CARD_ATMOSPHERES = [
  "bg-gradient-to-br from-[#EAF5F3] via-white to-[#F5F8F8] text-[#101B1D] border-[#bfe0da]",
  "bg-gradient-to-br from-[#F5F8F8] via-white to-[#FFF4EF] text-[#101B1D] border-[#DFE8E7]",
  "bg-gradient-to-br from-[#F5F8F8] via-white to-[#EAF5F3] text-[#101B1D] border-[#DFE8E7]",
  "bg-gradient-to-br from-[#101B1D] via-[#17282A] to-[#1E3436] text-white border-white/15",
];

export default function SelectedWork({
  projects,
  featuredOnly = false,
}: {
  projects: Project[];
  featuredOnly?: boolean;
}) {
  // Respect CMS display_order & is_featured directly: homepage featuredOnly picks Flagship Spectrum + #2 featured project (SkyJourney)
  const ordered = projects;
  const featuredCandidates = ordered.filter((p) => p.is_featured !== false);
  const pool = featuredCandidates.length >= 2 ? featuredCandidates : ordered;
  const flagship = featuredOnly
    ? pool.find((p) => p.slug.includes("spectrum")) || pool[0]
    : ordered[0];
  const secondary = featuredOnly
    ? (() => {
      if (!flagship) return [];
      const second =
        pool.find((p) => p.id !== flagship.id) ||
        ordered.find((p) => p.id !== flagship.id);
      return second ? [second] : [];
    })()
    : ordered.slice(1);

  return (
    <section className="border-b border-[#DFE8E7] bg-white py-8 sm:py-12 lg:py-16">
      <div className="wrap">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <span className="kicker">Selected Work &amp; Case Studies</span>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.04em] text-[#101B1D] sm:text-5xl">
              Complete digital systems.{" "}
              <span className="text-[#007068]">Real business impact.</span>
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#52696B] sm:text-base">
              Production commerce platforms, operations dashboards, and SaaS applications
              engineered end-to-end by PROLX.
            </p>
          </div>
          <Link
            href="/portfolio"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#007068] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#004C48]"
          >
            Explore All Projects
            <ArrowRight size={15} />
          </Link>
        </div>

        {flagship ? (
          <div className="mt-7 space-y-5">
            {/* #1 Flagship Project Showcase (Prominent Merged Digital Ecosystem Presentation) */}
            {(() => {
              const isSpectrum = flagship.slug.includes("spectrum");
              const concept = isConceptProject(flagship);
              const liveHref = externalUrl(flagship.live_url);
              const techs = (flagship.tech_stack || "")
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean);

              return (
                <article className="group grid grid-cols-1 overflow-hidden rounded-3xl border border-[#007068]/35 bg-gradient-to-br from-[#004C48] via-[#0B2E2C] to-[#101B1D] text-white shadow-xl shadow-[#004C48]/12 lg:grid-cols-12">
                  {/* Prominent Visual Composition */}
                  <Link
                    href={`/portfolio/${flagship.slug}`}
                    aria-label={`Read flagship case study for ${flagship.name}`}
                    className="relative block overflow-hidden bg-[#F7F3EF] lg:col-span-7"
                  >
                    {isSpectrum ? (
                      <div className="relative flex h-full min-h-[220px] sm:min-h-[320px] flex-col justify-between bg-gradient-to-br from-[#F7F3EF] via-[#F2EBE4] to-[#E6DDD4] p-4 sm:p-7">
                        <div className="relative flex items-center justify-center my-auto">
                          {/* Desktop / Tablet View */}
                          <div className="relative w-[84%] overflow-hidden rounded-xl border border-black/10 bg-white shadow-2xl aspect-[896/626]">
                            <Image
                              src={SPECTRUM_ASSETS.homepageDesktop}
                              alt="Spectrum Marketers redesigned desktop homepage"
                              fill
                              loading="lazy"
                              sizes="(max-width: 1024px) 84vw, 600px"
                              className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                            />
                          </div>

                          {/* Mobile View */}
                          <div className="absolute -bottom-2 right-1 sm:right-3 w-[23%] max-w-[138px] overflow-hidden rounded-2xl border-2 border-[#101B1D] bg-white shadow-2xl aspect-[330/717]">
                            <Image
                              src={SPECTRUM_ASSETS.homepageMobile}
                              alt="Spectrum Marketers redesigned mobile homepage"
                              fill
                              loading="lazy"
                              sizes="140px"
                              className="object-cover"
                            />
                          </div>

                          {/* Backend Operations Desk Inset Preview */}
                          <div className="hidden sm:block absolute -top-2 left-1 w-[29%] max-w-[190px] overflow-hidden rounded-xl border border-[#007068]/30 bg-white shadow-xl">
                            <div className="relative aspect-[16/10] w-full">
                              <Image
                                src={SPECTRUM_ASSETS.operationsDashboard}
                                alt="Spectrum Marketers Operations Desk backend dashboard"
                                fill
                                loading="lazy"
                                sizes="190px"
                                className="object-cover object-top"
                              />
                            </div>
                            <div className="bg-[#101B1D] px-2 py-1 font-mono text-[9px] font-semibold text-[#7FD3C9]">
                              Operations Desk ERP
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : flagship.featured_image_url ? (
                      <div className="relative aspect-[16/10] h-full w-full">
                        <Image
                          src={flagship.featured_image_url}
                          alt={flagship.name}
                          fill
                          loading="lazy"
                          sizes="(max-width: 1024px) 95vw, 680px"
                          className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                        />
                      </div>
                    ) : (
                      <div className="flex aspect-[16/10] h-full items-center justify-center bg-[#EAF5F3] text-[#007068]">
                        <Layers3 size={54} strokeWidth={1.25} />
                      </div>
                    )}
                  </Link>

                  {/* Copy Column */}
                  <div className="flex flex-col justify-between p-5 sm:p-8 lg:col-span-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7FD3C9]/40 bg-[#7FD3C9]/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
                          {concept ? "UI/UX Concept" : "Flagship Client System"}
                        </span>
                        {flagship.category && (
                          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-[#C6D5D7]">
                            {flagship.category}
                          </span>
                        )}
                      </div>

                      <h3 className="mt-3 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
                        <Link href={`/portfolio/${flagship.slug}`} className="hover:underline">
                          {flagship.name}
                        </Link>
                      </h3>

                      {flagship.client && !concept && (
                        <p className="mt-1 text-xs font-medium text-[#7FD3C9]">
                          Client: {flagship.client}
                          {flagship.industry ? ` · ${flagship.industry}` : ""}
                        </p>
                      )}

                      <p className="mt-3 line-clamp-4 text-sm leading-relaxed text-[#C6D5D7]">
                        {flagship.summary}
                      </p>

                      {techs.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {techs.slice(0, 6).map((t) => (
                            <span
                              key={t}
                              className="rounded-md border border-white/15 bg-white/5 px-2.5 py-0.5 font-mono text-[11px] text-[#E4EFEF]"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-white/15 pt-4">
                      <Link
                        href={`/portfolio/${flagship.slug}`}
                        className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-[#101B1D] hover:bg-[#EAF5F3] transition-colors"
                      >
                        Read Case Study
                        <ArrowRight size={15} />
                      </Link>

                      {liveHref && (
                        <a
                          href={liveHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7FD3C9] hover:underline"
                        >
                          Visit Live Product
                          <ArrowUpRight size={15} />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })()}

            {/* Homepage: Horizontal featured Project 02 card (e.g. SkyJourney Mobile Concept); Full mode: multi-card grid */}
            {featuredOnly && secondary.length === 1 && (() => {
              const project = secondary[0];
              const concept = isConceptProject(project);
              const liveHref = externalUrl(project.live_url);
              const rawTechs = (project.tech_stack || "")
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean);
              const displayTags = concept
                ? Array.from(
                  new Set([
                    "UI/UX Design",
                    "Mobile App Design",
                    "Product Design",
                    ...rawTechs,
                  ])
                )
                : rawTechs;

              return (
                <article className="group grid grid-cols-1 overflow-hidden rounded-3xl border border-[#DFE8E7] bg-white shadow-xs transition-all hover:border-[#007068] hover:shadow-md lg:grid-cols-12">
                  <Link
                    href={`/portfolio/${project.slug}`}
                    aria-label={`Read case study for ${project.name}`}
                    className={`relative flex items-center justify-center overflow-hidden lg:col-span-6 ${concept
                        ? "bg-gradient-to-br from-[#EEF6F8] via-[#EAF2F6] to-[#E6F2EF] p-5 sm:p-7"
                        : "bg-[#F5F8F8]"
                      }`}
                  >
                    {project.featured_image_url ? (
                      concept ? (
                        <div className="relative w-full overflow-hidden rounded-2xl border border-[#C9DFE5] bg-white shadow-xl aspect-[16/9]">
                          <Image
                            src={project.featured_image_url}
                            alt={`${project.name} mobile application UI/UX concept screens`}
                            fill
                            loading="lazy"
                            sizes="(max-width: 1024px) 92vw, 560px"
                            className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                          />
                        </div>
                      ) : (
                        <div className="relative aspect-[16/10] w-full">
                          <Image
                            src={project.featured_image_url}
                            alt={project.name}
                            fill
                            loading="lazy"
                            sizes="(max-width: 1024px) 95vw, 560px"
                            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                          />
                        </div>
                      )
                    ) : (
                      <div className="flex aspect-[16/10] w-full items-center justify-center bg-[#EAF5F3] text-[#007068]">
                        <Layers3 size={48} strokeWidth={1.25} />
                      </div>
                    )}
                  </Link>

                  <div className="flex flex-col justify-between p-5 sm:p-8 lg:col-span-6">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider ${concept
                              ? "border border-[#FA6B3C]/35 bg-[#FFF4EF] text-[#C84419]"
                              : "border border-[#007068]/25 bg-[#EAF5F3] text-[#007068]"
                            }`}
                        >
                          {concept ? (
                            <>
                              <Sparkles size={11} />
                              Design Concept
                            </>
                          ) : (
                            "Featured Client Delivery"
                          )}
                        </span>
                        {project.category && (
                          <span className="rounded-full border border-[#DFE8E7] bg-[#F5F8F8] px-2.5 py-1 text-[11px] font-medium text-[#52696B]">
                            {project.category}
                          </span>
                        )}
                        {project.industry && (
                          <span className="text-[11px] font-medium text-[#52696B]">
                            · {project.industry}
                          </span>
                        )}
                      </div>

                      <h3 className="mt-3 text-xl font-semibold tracking-[-0.025em] text-[#101B1D] sm:text-2xl">
                        <Link href={`/portfolio/${project.slug}`} className="hover:text-[#007068] transition-colors">
                          {project.name}
                        </Link>
                      </h3>

                      {project.client && !concept && (
                        <p className="mt-1 text-xs font-medium text-[#007068]">
                          Client: {project.client}
                        </p>
                      )}

                      <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-[#52696B]">
                        {project.summary}
                      </p>

                      {displayTags.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {displayTags.slice(0, 5).map((t) => (
                            <span
                              key={t}
                              className="rounded-md border border-[#DFE8E7] bg-[#F5F8F8] px-2.5 py-0.5 font-mono text-[11px] text-[#101B1D]"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-[#DFE8E7] pt-4">
                      <Link
                        href={`/portfolio/${project.slug}`}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
                      >
                        Read Case Study
                        <ArrowRight size={15} />
                      </Link>
                      {liveHref && (
                        <a
                          href={liveHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#52696B] hover:text-[#007068] hover:underline"
                        >
                          Visit Live Product
                          <ArrowUpRight size={14} />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })()}

            {!featuredOnly && secondary.length > 0 && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {secondary.map((project, idx) => {
                  const concept = isConceptProject(project);
                  const atmosphere = CARD_ATMOSPHERES[idx % CARD_ATMOSPHERES.length];
                  const isDark = idx % 4 === 3;
                  const liveHref = externalUrl(project.live_url);
                  const techs = (project.tech_stack || "")
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean);

                  return (
                    <article
                      key={project.id}
                      className={`group flex flex-col justify-between overflow-hidden rounded-3xl border shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg ${atmosphere}`}
                    >
                      <div>
                        <Link
                          href={`/portfolio/${project.slug}`}
                          aria-label={`Read case study for ${project.name}`}
                          className="relative block aspect-[16/10] w-full overflow-hidden bg-[#101B1D]/10"
                        >
                          {project.featured_image_url ? (
                            <Image
                              src={project.featured_image_url}
                              alt={project.name}
                              fill
                              loading="lazy"
                              sizes="(max-width: 768px) 95vw, 580px"
                              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-[#EAF5F3] text-[#007068]">
                              <Layers3 size={48} strokeWidth={1.25} />
                            </div>
                          )}
                        </Link>

                        <div className="p-6 sm:p-7">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider ${concept
                                  ? isDark
                                    ? "border border-[#FA6B3C]/40 bg-[#FA6B3C]/15 text-[#FFB39A]"
                                    : "border border-[#FA6B3C]/30 bg-[#FFF4EF] text-[#C84419]"
                                  : isDark
                                    ? "border border-[#7FD3C9]/30 bg-[#7FD3C9]/15 text-[#7FD3C9]"
                                    : "border border-[#007068]/25 bg-[#EAF5F3] text-[#007068]"
                                }`}
                            >
                              {concept ? (
                                <>
                                  <Sparkles size={11} />
                                  UI/UX Concept Study
                                </>
                              ) : (
                                "Client Delivery"
                              )}
                            </span>
                            {project.category && (
                              <span
                                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${isDark
                                    ? "bg-white/10 text-[#C6D5D7]"
                                    : "bg-black/5 text-[#52696B]"
                                  }`}
                              >
                                {project.category}
                              </span>
                            )}
                          </div>

                          <h3 className="mt-3 text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
                            <Link href={`/portfolio/${project.slug}`} className="hover:underline">
                              {project.name}
                            </Link>
                          </h3>

                          {project.client && !concept && (
                            <p
                              className={`mt-1 text-xs font-medium ${isDark ? "text-[#7FD3C9]" : "text-[#007068]"
                                }`}
                            >
                              Client: {project.client}
                            </p>
                          )}

                          <p
                            className={`mt-2.5 line-clamp-3 text-sm leading-relaxed ${isDark ? "text-[#C6D5D7]" : "text-[#52696B]"
                              }`}
                          >
                            {project.summary}
                          </p>

                          {techs.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-1.5">
                              {techs.slice(0, 5).map((t) => (
                                <span
                                  key={t}
                                  className={`rounded-md border px-2 py-0.5 font-mono text-[11px] ${isDark
                                      ? "border-white/15 bg-white/5 text-[#E4EFEF]"
                                      : "border-[#DFE8E7] bg-white text-[#52696B]"
                                    }`}
                                >
                                  {t}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-current/10 px-6 py-4 sm:px-7">
                        <Link
                          href={`/portfolio/${project.slug}`}
                          className={`inline-flex items-center gap-1.5 text-sm font-semibold hover:underline ${isDark ? "text-white" : "text-[#007068]"
                            }`}
                        >
                          Read Case Study
                          <ArrowRight size={15} />
                        </Link>
                        {liveHref && (
                          <a
                            href={liveHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${isDark ? "text-[#7FD3C9]" : "text-[#52696B]"
                              }`}
                          >
                            Visit Live Product
                            <ArrowUpRight size={14} />
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-7 rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 sm:p-10">
            <span className="kicker">Internal Credential System</span>
            <h3 className="mt-3 text-2xl font-semibold text-[#101B1D]">
              PROLX Public Certificate Verification
            </h3>
            <p className="mt-2 max-w-2xl text-sm text-[#52696B]">
              An operational credential lookup built for recipients, employers, and institutions
              to confirm issued PROLX certificates via ID or QR verification.
            </p>
            <div className="mt-5">
              <Link href="/certificates" className="action">
                Explore Certificate Verification
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
