import Link from "next/link";
import { ArrowRight, ArrowUpRight, Layers } from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import { getServices } from "../services-actions";
import { mergeWithCatalog } from "@/lib/solutions-catalog";
import { pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/services",
  "Technology Solutions & Services",
  "Explore custom business software, SaaS platforms, web and mobile apps, UI/UX design, e-commerce, and automation solutions from PROLX."
);

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; group?: string }>;
}) {
  const { category, group } = await searchParams;
  const { data } = await getServices(true);
  const allSolutions = mergeWithCatalog(data);

  const categories = Array.from(new Set(allSolutions.map((s) => s.category).filter(Boolean)));
  const selected = allSolutions.filter(
    (s) => (!category || s.category === category) && (!group || s.group === group)
  );

  const softwareList = selected.filter((s) => s.group === "Software & Technology");
  const creativeList = selected.filter((s) => s.group === "Creative & Digital");

  const renderCards = (items: typeof selected) => (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
      {items.map((s) => (
        <article
          key={s.slug}
          className="group flex flex-col justify-between rounded-2xl border border-[#DFE8E7] bg-white p-6 shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#007068] hover:shadow-lg"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-[#EAF5F3] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                {s.category}
              </span>
              <Layers size={15} className="text-[#52696B] group-hover:text-[#007068]" />
            </div>

            <h3 className="mt-3 text-xl font-semibold tracking-[-0.025em] text-[#101B1D] group-hover:text-[#007068]">
              <Link href={`/services/${s.slug}`}>{s.name}</Link>
            </h3>

            <p className="mt-2 text-sm leading-relaxed text-[#52696B]">{s.shortDesc}</p>

            {s.highlights.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {s.highlights.slice(0, 4).map((h) => (
                  <span
                    key={h}
                    className="rounded-md border border-[#DFE8E7] bg-[#F5F8F8] px-2 py-0.5 text-[11px] text-[#52696B]"
                  >
                    {h}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-[#DFE8E7] pt-4">
            <Link
              href={`/services/${s.slug}`}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
            >
              Explore solution
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </article>
      ))}
    </div>
  );

  return (
    <PublicPage
      section="Solutions"
      title="Technology solutions for ambitious businesses."
      intro="From custom business systems and SaaS platforms to high-trust websites and brand design—explore the capabilities PROLX delivers."
    >
      <div className="space-y-12">
        {/* Filter Bar */}
        <form className="filters">
          <label>
            Practice Group
            <select name="group" defaultValue={group || ""}>
              <option value="">All groups</option>
              <option value="Software & Technology">Software &amp; Technology</option>
              <option value="Creative & Digital">Creative &amp; Digital</option>
            </select>
          </label>
          <label>
            Capability Area
            <select name="category" defaultValue={category || ""}>
              <option value="">All capabilities</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="action">
            Apply Filter
          </button>
          {(category || group) && (
            <Link href="/services" className="text-link">
              Clear filters
            </Link>
          )}
        </form>

        {softwareList.length > 0 && (
          <section className="space-y-5">
            <div className="border-b border-[#DFE8E7] pb-3">
              <span className="kicker">Engineering &amp; Systems</span>
              <h2 className="mt-1 text-2xl font-semibold text-[#101B1D]">
                Software &amp; Technology
              </h2>
            </div>
            {renderCards(softwareList)}
          </section>
        )}

        {creativeList.length > 0 && (
          <section className="space-y-5">
            <div className="border-b border-[#DFE8E7] pb-3">
              <span className="kicker">Design, Web &amp; Growth</span>
              <h2 className="mt-1 text-2xl font-semibold text-[#101B1D]">
                Creative &amp; Digital
              </h2>
            </div>
            {renderCards(creativeList)}
          </section>
        )}

        {selected.length === 0 && (
          <div className="notice">
            <p>No capabilities matched your selected filters.</p>
            <Link href="/services" className="text-link">
              View all solutions
            </Link>
          </div>
        )}

        {/* Conversion Callout */}
        <section className="rounded-3xl border border-[#DFE8E7] bg-[#101B1D] p-7 sm:p-10 text-white flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
              Not sure which solution fits?
            </span>
            <h2 className="mt-1.5 text-2xl font-semibold">
              Discuss your workflow in a free discovery call.
            </h2>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/book-consultation" className="action">
              Book Free Call
              <ArrowRight size={15} />
            </Link>
            <Link
              href="/contact"
              className="inline-flex min-h-[46px] items-center rounded-xl border border-white/20 px-5 text-sm font-semibold text-white hover:bg-white/10"
            >
              Send Inquiry
            </Link>
          </div>
        </section>
      </div>
    </PublicPage>
  );
}
