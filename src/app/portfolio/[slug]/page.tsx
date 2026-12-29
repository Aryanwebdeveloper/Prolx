import { Chapters } from "@/components/project-stage";
import { localPreview } from "@/lib/public-directory";
import Image from "next/image";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, Sparkles } from "lucide-react";
import { Action, PublicPage } from "@/components/brand-layout";
import { ProjectFeature } from "@/components/public-content";
import { projectDetail, SPECTRUM_ASSETS } from "@/lib/public-content";
import { externalUrl, pageMeta } from "@/lib/brand";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const { project } = await projectDetail(slug);
  return project
    ? pageMeta(
        `/portfolio/${project.slug}`,
        project.name,
        project.summary || "A PROLX project overview.",
        project.featured_image_url || undefined,
        project.name,
      )
    : {};
}

export default async function CaseStudyPage({ params }: Props) {
  const { slug } = await params;
  const result = await projectDetail(slug);
  if (localPreview && !result.project) notFound();
  if ("unavailable" in result && !result.project)
    return (
      <PublicPage section="Work" title="Project temporarily unavailable">
        <Link className="vbtn" href="/portfolio">
          Back to work
        </Link>
      </PublicPage>
    );
  const { project, study, related } = result;
  if (!project) notFound();
  if (slug !== project.slug) permanentRedirect(`/portfolio/${project.slug}`);

  if (slug === "mitms")
    return (
      <PublicPage
        section="MITMS · France"
        title="From a transport order to proof of delivery"
        intro="A dispatcher plans the route. A driver checks the vehicle. The office can see when the delivery is complete."
      >
        <div className="case">
          <p>
            These MITMS screens show separate examples from the driver and
            office tools. Select a stage to see the decision it supports.
          </p>
          <Chapters />
          <h2>What counts as proof?</h2>
          <p>
            Confirmation of receipt helps the office check a delivery before
            preparing an invoice.
          </p>
          <Link className="vbtn" href="/contact?project=mitms">
            Discuss a transport system ↗
          </Link>{" "}
          <a href="https://wa.me/923300356046" className="text-link">
            WhatsApp ↗
          </a>
        </div>
      </PublicPage>
    );
  if (slug === "bake-bazaar-mart")
    return (
      <PublicPage
        section="Delivered work · Commerce"
        title="Bake Bazaar Mart"
        intro="A bakery website built by Prolx. The UI presentation shows how shoppers choose a product and prepare an order."
      >
        <div id="design" className="case">
          <div className="vpair">
            {[
              [
                "/work/bakery-store.webp",
                "Shop from a phone",
                "Compare the product cards on a small screen before opening an item.",
              ],
              [
                "/brand/bake08.webp",
                "Find a product",
                "Browse the shop by category to narrow the choice.",
              ],
              [
                "/brand/bake04.webp",
                "Choose a cake",
                "Use the cake studio presentation to explore custom options.",
              ],
              [
                "/brand/bake02.webp",
                "Check the order",
                "Review the items and delivery details before confirming.",
              ],
            ].map(([src, title, line]) => (
              <a key={src} href={src}>
                <img
                  loading="lazy"
                  src={src}
                  width="800"
                  height="560"
                  alt={"Bake Bazaar Mart · " + title}
                />
                <h2>{title} ↗</h2>
                <p>{line}</p>
              </a>
            ))}
          </div>
          <h2>Handling custom orders</h2>
          <p>
            Before promising a pickup, the bakery needs to check capacity and
            confirm the requested options. The artwork illustrates the buyer’s
            experience. It does not document an automated kitchen workflow.
          </p>
          <Link href="/contact?project=bake-bazaar-mart" className="vbtn">
            Plan my online store ↗
          </Link>
        </div>
      </PublicPage>
    );
  const isSpectrum = project.slug.includes("spectrum");
  const isConcept =
    (project.client || "").toLowerCase().includes("concept") ||
    (project.category || "").toLowerCase() === "ui/ux design" ||
    (project.summary || "").toLowerCase().includes("concept");

  const image = study?.hero_image_url || project.featured_image_url;
  const liveHref = externalUrl(project.live_url);
  const githubHref = externalUrl(project.github_url);

  const sections = [
    ["Project Background", study?.project_background || project.summary],
    ["Business Challenge", study?.client_challenges],
    ["Product Strategy", study?.research_strategy],
    ["Design Process", study?.design_process],
    ["Development Approach", study?.development_approach],
  ];

  const techList = (study?.technologies || project.tech_stack || "")
    .split(",")
    .map((t: string) => t.trim())
    .filter(Boolean);

  return (
    <PublicPage
      section="Our Work · Case Study"
      title={study?.title || project.name}
      intro={project.summary || undefined}
    >
      <div className="space-y-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/portfolio"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
          >
            <ArrowLeft size={15} />
            All Projects
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                isConcept
                  ? "bg-[#FFF4EF] text-[#C84419]"
                  : "bg-[#EAF5F3] text-[#007068]"
              }`}
            >
              {isConcept ? (
                <>
                  <Sparkles size={11} />
                  UI/UX Concept Study
                </>
              ) : (
                "Delivered Client Project"
              )}
            </span>
            {[
              project.category,
              study?.industry || project.industry,
              study?.client_name || project.client,
            ]
              .filter(Boolean)
              .map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[#DFE8E7] bg-[#F5F8F8] px-3 py-1 text-xs font-medium text-[#52696B]"
                >
                  {tag}
                </span>
              ))}
          </div>
        </div>

        {/* Hero Presentation */}
        {isSpectrum ? (
          <div className="grid grid-cols-1 gap-5 rounded-3xl border border-[#DFE8E7] bg-gradient-to-br from-[#F7F3EF] to-[#ECE4DC] p-5 sm:p-8 lg:grid-cols-12 lg:items-center">
            <div className="relative overflow-hidden rounded-2xl border border-black/10 bg-white shadow-xl aspect-[896/626] lg:col-span-9">
              <Image
                src={SPECTRUM_ASSETS.homepageDesktop}
                alt="Spectrum Marketers redesigned homepage desktop view"
                fill
                priority
                sizes="(max-width: 1024px) 92vw, 820px"
                className="object-cover"
              />
            </div>
            <div className="mx-auto w-[190px] sm:w-[220px] lg:w-full lg:col-span-3">
              <div className="relative overflow-hidden rounded-2xl border-2 border-[#101B1D] bg-white shadow-2xl aspect-[330/717]">
                <Image
                  src={SPECTRUM_ASSETS.homepageMobile}
                  alt="Spectrum Marketers redesigned homepage mobile view"
                  fill
                  priority
                  sizes="220px"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        ) : image ? (
          <div className="relative overflow-hidden rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] shadow-md aspect-[16/9]">
            <Image
              src={image}
              alt={project.name}
              fill
              priority
              sizes="(max-width: 1024px) 95vw, 1200px"
              className="object-cover"
            />
          </div>
        ) : null}

        <div className="inquiry-grid">
          <div className="space-y-8">
            {sections.map(
              ([title, body]) =>
                body && (
                  <section
                    key={title}
                    className="rounded-2xl border border-[#DFE8E7] bg-white p-6 sm:p-8"
                  >
                    <h2 className="text-xl font-semibold text-[#101B1D] sm:text-2xl">
                      {title}
                    </h2>
                    <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[#52696B] sm:text-base">
                      {body}
                    </p>
                  </section>
                ),
            )}

            {/* Spectrum Marketers Storefront + Backend Operations Desk Gallery */}
            {isSpectrum ? (
              <section className="space-y-6">
                <h2 className="text-xl font-semibold text-[#101B1D]">
                  Redesigned Storefront &amp; Backend Operations Views
                </h2>

                {/* Storefront Desktop + Mobile Pair */}
                <div className="grid grid-cols-1 gap-5 rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-5 sm:p-6 lg:grid-cols-12 lg:items-center">
                  <div className="relative overflow-hidden rounded-2xl border border-black/10 bg-white shadow-md aspect-[896/626] lg:col-span-9">
                    <Image
                      src={SPECTRUM_ASSETS.storeDesktop}
                      alt="Spectrum Marketers redesigned store catalog desktop view"
                      fill
                      loading="lazy"
                      sizes="(max-width: 1024px) 92vw, 640px"
                      className="object-cover"
                    />
                  </div>
                  <div className="mx-auto w-[180px] lg:w-full lg:col-span-3">
                    <div className="relative overflow-hidden rounded-2xl border-2 border-[#101B1D] bg-white shadow-xl aspect-[330/717]">
                      <Image
                        src={SPECTRUM_ASSETS.storeMobile}
                        alt="Spectrum Marketers redesigned store catalog mobile view"
                        fill
                        loading="lazy"
                        sizes="200px"
                        className="object-cover"
                      />
                    </div>
                  </div>
                </div>

                {/* Preserved Backend Operations Desk Screenshot */}
                {process.env.PROLX_LOCAL_PREVIEW !== "1" && (
                  <figure className="overflow-hidden rounded-2xl border border-[#DFE8E7] bg-white shadow-sm">
                    <div className="relative aspect-[16/10] w-full bg-[#F5F8F8]">
                      <Image
                        src={SPECTRUM_ASSETS.operationsDashboard}
                        alt="Spectrum Marketers Operations Desk backend inventory and order management dashboard"
                        fill
                        loading="lazy"
                        sizes="(max-width: 1024px) 92vw, 800px"
                        className="object-cover object-top"
                      />
                    </div>
                    <figcaption className="border-t border-[#DFE8E7] px-4 py-3 text-xs text-[#52696B]">
                      Backend Operations Desk — order management, inventory,
                      products, payments, and regional approvals.
                    </figcaption>
                  </figure>
                )}
              </section>
            ) : (
              Array.isArray(study?.screenshots) &&
              study.screenshots.length > 0 && (
                <section className="space-y-4">
                  <h2 className="text-xl font-semibold text-[#101B1D]">
                    Product Screens &amp; Interface Views
                  </h2>
                  <div className="grid grid-cols-1 gap-4">
                    {study.screenshots.map((src: string, idx: number) => (
                      <div
                        key={src + idx}
                        className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8]"
                      >
                        <Image
                          src={src}
                          fill
                          loading="lazy"
                          sizes="(max-width: 1024px) 92vw, 800px"
                          alt={`${project.name} interface view ${idx + 1}`}
                          className="object-cover"
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )
            )}
          </div>

          {/* Sidebar */}
          <aside className="space-y-5">
            <div className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 space-y-4">
              <span className="kicker">Project Summary</span>
              <dl className="facts">
                {[
                  ["Project", project.name],
                  [
                    "Engagement",
                    isConcept ? "UI/UX Concept" : "Client Project",
                  ],
                  [
                    "Client",
                    !isConcept
                      ? study?.client_name || project.client
                      : "Internal Concept",
                  ],
                  ["Industry", study?.industry || project.industry],
                  ["Category", project.category],
                ]
                  .filter(([, v]) => Boolean(v))
                  .map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
              </dl>

              {techList.length > 0 && (
                <div>
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                    Technologies
                  </span>
                  <div className="tag-list mt-2">
                    {techList.map((t: string) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2.5 pt-2">
                {liveHref && (
                  <a
                    href={liveHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="action w-full justify-center"
                  >
                    Visit Live Product
                    <ArrowUpRight size={15} />
                  </a>
                )}
                {githubHref && (
                  <a
                    href={githubHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="action secondary w-full justify-center"
                  >
                    View Repository
                    <ArrowUpRight size={15} />
                  </a>
                )}
                <Action
                  href={
                    isSpectrum
                      ? "/contact?project=spectrum-marketers"
                      : "/contact"
                  }
                  secondary={Boolean(liveHref)}
                >
                  {isSpectrum
                    ? "Discuss a distribution system"
                    : "Discuss a Similar Project"}
                </Action>
              </div>
            </div>
          </aside>
        </div>

        {isSpectrum && (
          <div className="case">
            <h2>From catalogue to order desk</h2>
            <p>
              Buyers browse the product catalogue and choose items on their
              phones. Staff can check orders against inventory and prepare
              invoices.
            </p>
            <Link href="/contact?project=spectrum-marketers" className="vbtn">
              Discuss a distribution system ↗
            </Link>
          </div>
        )}
        {related.length > 0 && (
          <section className="space-y-5 border-t border-[#DFE8E7] pt-10">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-semibold text-[#101B1D]">
                Related Work
              </h2>
              <Link
                href="/portfolio"
                className="inline-flex items-center gap-1 text-sm font-semibold text-[#007068] hover:underline"
              >
                All projects <ArrowRight size={15} />
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {related.map((p) => (
                <ProjectFeature project={p} key={p.id} />
              ))}
            </div>
          </section>
        )}
      </div>
    </PublicPage>
  );
}
