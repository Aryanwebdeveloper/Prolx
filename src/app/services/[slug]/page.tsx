import { guides } from "@/lib/service-guides";
import { articles } from "@/lib/public-directory";
import { JsonLd } from "@/components/brand-layout";
import { brand } from "@/lib/brand";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Layers } from "lucide-react";
import { getServices } from "../../services-actions";
import { mergeWithCatalog } from "@/lib/solutions-catalog";
import { pageMeta } from "@/lib/brand";
import { PublicPage } from "@/components/brand-layout";

const lookupSolution = cache(async (slug: string) => {
  const { data } = await getServices(true);
  const merged = mergeWithCatalog(data);
  return merged.find((s) => s.slug === slug);
});

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const s = await lookupSolution(slug);
  if (s && slug === "ecommerce-development")
    return pageMeta(
      "/services/" + slug,
      "E-commerce Website Development in Pakistan",
      "Plan an online store with product options, stock control and delivery choices. See Bake Bazaar Mart and discuss your store with Prolx.",
      "/work/bakery-store.webp",
      "Bake Bazaar Mart",
    );
  return s ? pageMeta(`/services/${slug}`, s.name, s.description) : {};
}

export default async function ServiceDetailPage({ params }: Props) {
  const { slug } = await params;
  const s = await lookupSolution(slug);
  if (!s) notFound();
  const [guide, project, who, input, cost] = guides[slug] || [
    "remote-saas-team",
    "mitms",
    "Teams planning " + s.name,
    "a representative task",
    "scope, integrations and handover",
  ];
  const posts = await articles();
  const post =
    posts.data?.find((a) => a.related_service === slug) ||
    posts.data?.find((a) => a.slug === guide);

  return (
    <PublicPage
      section={`Solutions · ${s.group}`}
      title={
        slug === "ecommerce-development"
          ? "Online stores for businesses in Pakistan"
          : s.name
      }
      intro={s.description}
    >
      <div className="inquiry-grid">
        <div className="space-y-8">
          <div>
            <Link
              href="/services"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
            >
              <ArrowLeft size={15} />
              All Solutions
            </Link>
          </div>

          <JsonLd
            value={{
              "@context": "https://schema.org",
              "@type": "Service",
              name: s.name,
              description: s.description,
              url: brand.origin + "/services/" + slug,
              provider: {
                "@type": "Organization",
                "@id": brand.origin + "/#company",
                name: brand.name,
              },
            }}
          />
          <section className="case">
            <h2>Who is this for?</h2>
            <p>
              {who}. Bring {input}. We’ll test a working example with you before
              rollout and agree on remote handover in your time zone.
            </p>
            <h2>What changes the price?</h2>
            <p>
              We scope {cost}. For international projects we agree on currency
              and support hours up front.
            </p>
            {slug === "ecommerce-development" && (
              <p>
                Decide which sizes share stock, where cash on delivery is
                possible and who confirms a pickup. For online payments we’ll
                check provider eligibility, settlement currency and refunds
                before choosing an integration.
              </p>
            )}
            <div className="vlinks">
              <Link href={"/portfolio/" + project}>
                See{" "}
                {project === "mitms"
                  ? "MITMS"
                  : project === "bake-bazaar-mart"
                    ? "Bake Bazaar Mart"
                    : "Spectrum Marketers"}{" "}
                ↗
              </Link>
              <Link href={post ? "/blog/" + post.slug : "/blog"}>
                {post?.title || "Read project guides"} ↗
              </Link>
            </div>
          </section>
          {s.benefits.length > 0 && (
            <section className="rounded-2xl border border-[#DFE8E7] bg-white p-6 sm:p-8">
              <span className="kicker">Business Outcomes</span>
              <h2 className="mt-2 text-2xl font-semibold text-[#101B1D]">
                What this delivers
              </h2>
              <ul className="mt-4 space-y-3">
                {s.benefits.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 text-sm text-[#101B1D]"
                  >
                    <CheckCircle2
                      size={17}
                      className="mt-0.5 shrink-0 text-[#007068]"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {s.deliverables.length > 0 && (
            <section className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 sm:p-8">
              <span className="kicker">Typical Scope</span>
              <h2 className="mt-2 text-2xl font-semibold text-[#101B1D]">
                Core deliverables
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {s.deliverables.map((del, i) => (
                  <div
                    key={del}
                    className="rounded-xl border border-[#DFE8E7] bg-white p-4 text-sm font-medium text-[#101B1D]"
                  >
                    <span className="block font-mono text-[10px] font-semibold text-[#007068]">
                      0{i + 1}
                    </span>
                    <span className="mt-1 block">{del}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {s.techStack.length > 0 && (
            <details className="rounded-2xl border border-[#DFE8E7] bg-white p-6 sm:p-8">
              <summary>Technical details</summary>
              <span className="kicker">Engineering Stack</span>
              <h2 className="mt-2 text-xl font-semibold text-[#101B1D]">
                Technology considerations
              </h2>
              <div className="tag-list mt-3">
                {s.techStack.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
            </details>
          )}
        </div>

        {/* Right Action Sidebar */}
        <aside className="space-y-5">
          <div className="rounded-2xl border border-[#DFE8E7] bg-[#101B1D] p-6 text-white">
            <Layers size={20} className="text-[#7FD3C9]" />
            <h3 className="mt-3 text-xl font-semibold">
              Start a {s.name} project
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#C6D5D7]">
              Bring your current workflow, target users, and timeline. During
              discovery we define technical architecture, milestones, and a
              tailored proposal.
            </p>
            <div className="mt-5 space-y-2.5">
              <Link
                href={"/contact?service=" + encodeURIComponent(s.name)}
                className="action w-full justify-center"
              >
                Request a Proposal
                <ArrowRight size={15} />
              </Link>
              <Link
                href="/book-consultation"
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-white/20 bg-white/10 text-xs font-semibold text-white hover:bg-white/15"
              >
                Book Free 30-Min Discovery Call
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 text-xs leading-relaxed text-[#52696B]">
            <h4 className="text-sm font-semibold text-[#101B1D]">
              What to prepare for discovery
            </h4>
            <p className="mt-2">
              An overview of your current process, examples of existing
              spreadsheets or tools, and your preferred launch timeframe give us
              everything needed to scope effectively.
            </p>
          </div>
        </aside>
      </div>
      <details className="py-6">
        <summary>What should I prepare?</summary>
        <p>
          Bring an example of the task you want to improve and tell us who needs
          to use it. We’ll agree on scope and cost before work starts.
        </p>
      </details>
    </PublicPage>
  );
}
