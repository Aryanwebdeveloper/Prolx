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
  return s ? pageMeta(`/services/${slug}`, s.name, s.description) : {};
}

export default async function ServiceDetailPage({ params }: Props) {
  const { slug } = await params;
  const s = await lookupSolution(slug);
  if (!s) notFound();

  return (
    <PublicPage
      section={`Solutions · ${s.group}`}
      title={s.name}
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

          {s.benefits.length > 0 && (
            <section className="rounded-2xl border border-[#DFE8E7] bg-white p-6 sm:p-8">
              <span className="kicker">Business Outcomes</span>
              <h2 className="mt-2 text-2xl font-semibold text-[#101B1D]">
                What this delivers
              </h2>
              <ul className="mt-4 space-y-3">
                {s.benefits.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-[#101B1D]">
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#007068]" />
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
            <section className="rounded-2xl border border-[#DFE8E7] bg-white p-6 sm:p-8">
              <span className="kicker">Engineering Stack</span>
              <h2 className="mt-2 text-xl font-semibold text-[#101B1D]">
                Technology considerations
              </h2>
              <div className="tag-list mt-3">
                {s.techStack.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
            </section>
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
              Bring your current workflow, target users, and timeline. During discovery we
              define technical architecture, milestones, and a tailored proposal.
            </p>
            <div className="mt-5 space-y-2.5">
              <Link href="/contact" className="action w-full justify-center">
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
              An overview of your current process, examples of existing spreadsheets or
              tools, and your preferred launch timeframe give us everything needed to scope
              effectively.
            </p>
          </div>
        </aside>
      </div>
    </PublicPage>
  );
}
