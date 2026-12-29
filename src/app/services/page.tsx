import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ServiceIndex } from "@/components/prolx-v5/ServiceIndex";
import ProlxNavbar from "@/components/prolx-navbar";
import ProlxFooter from "@/components/prolx-footer";
import { JsonLd } from "@/components/brand-layout";
import { getServices } from "../services-actions";
import { mergeWithCatalog } from "@/lib/solutions-catalog";
import { brand, pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/services",
  "Technology Solutions & Services",
  "Explore custom business software, SaaS platforms, web and mobile apps, UI/UX design, e-commerce, and automation solutions from PROLX.",
);

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; group?: string }>;
}) {
  const { category, group } = await searchParams;
  const { data } = await getServices(true);
  const allSolutions = mergeWithCatalog(data);

  const categories = Array.from(
    new Set(allSolutions.map((s) => s.category).filter(Boolean)),
  );
  const selected = allSolutions.filter(
    (s) =>
      (!category || s.category === category) && (!group || s.group === group),
  );

  const mappedServices = selected.map((s) => ({
    href: `/services/${s.slug}`,
    title: s.name,
    summary: s.shortDesc,
  }));

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <ProlxNavbar />
      <main id="main">
        <JsonLd
          value={{
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: brand.origin },
              { "@type": "ListItem", position: 2, name: "Services" },
            ],
          }}
        />

        <ServiceIndex services={mappedServices} />

        <div className="wrap pb-16 space-y-10">
          {/* Quick Goal Links & Filters */}
          <div className="vlinks">
            <Link className="vbtn" href="/pricing">
              Pricing ↗
            </Link>
            {[
              ["I need a website", "/services/website-development"],
              ["I want to sell online", "/services/ecommerce-development"],
              ["I need to manage my business", "/services/custom-business-software"],
              ["I need help deciding", "/contact"],
            ].map(([label, href]) => (
              <Link key={label} href={href}>
                {label} ↗
              </Link>
            ))}
          </div>

          <form className="filters">
            <label>
              Service type
              <select name="group" defaultValue={group || ""}>
                <option value="">Show all</option>
                <option value="Software & Technology">
                  Software &amp; Technology
                </option>
                <option value="Creative & Digital">Creative &amp; Digital</option>
              </select>
            </label>
            <label>
              Category
              <select name="category" defaultValue={category || ""}>
                <option value="">Show all</option>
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

          {selected.length === 0 && (
            <div className="notice">
              <p>No services matched your selected filters.</p>
              <Link href="/services" className="text-link">
                View all solutions
              </Link>
            </div>
          )}

          {/* Conversion Callout */}
          <section className="rounded-3xl border border-[#DFE8E7] bg-[#0c3230] p-7 sm:p-10 text-white flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#97f0d2]">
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
      </main>
      <ProlxFooter />
    </>
  );
}
