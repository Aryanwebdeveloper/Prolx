import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Calendar,
  Code2,
  Compass,
  HeartHandshake,
  Layers,
  MapPin,
  ShieldCheck,
  Target,
} from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import TeamShowcase from "@/components/home/team-showcase";
import { getTeamMembers } from "../team-actions";
import { brand, pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/about",
  "About PROLX",
  "Learn about PROLX (SMC-PRIVATE) LIMITED—our mission, incorporation milestone, leadership, and engineering studio in Abbottabad."
);

export default async function AboutPage() {
  const { data: teamRows } = await getTeamMembers(true);
  const leadership = (teamRows || []).filter(
    (m) =>
      m.full_name?.trim() &&
      m.role?.trim() &&
      (m.department || "").toLowerCase() === "leadership"
  );

  return (
    <PublicPage
      section="About Us"
      title="Built with ambition. Driven by engineering."
      intro="PROLX is a software development and technology company focused on building practical digital solutions for businesses—combining thoughtful design, modern engineering, and operational clarity."
    >
      <div className="space-y-16">
        {/* 1 & 2. Company Introduction & Corporate Mission */}
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          <div className="space-y-5 lg:col-span-7">
            <span className="kicker">01 · Company Introduction</span>
            <h2 className="text-3xl font-semibold tracking-[-0.035em] text-[#101B1D] sm:text-4xl">
              Technology, Products, and Solutions built around real business needs.
            </h2>
            <p className="text-base leading-relaxed text-[#52696B]">
              {brand.legal} (marketed as {brand.name}) brings together software engineers,
              product designers, and digital specialists to transform business requirements into
              dependable software platforms.
            </p>
            <p className="text-sm leading-relaxed text-[#52696B]">
              Rather than treating software as isolated pages or generic templates, we study
              how organizations manage customers, inventory, orders, staff workflows, and
              reporting—then engineer tailored systems designed to grow with them.
            </p>
          </div>

          <div className="rounded-3xl border border-[#bfe0da] bg-[#EAF5F3]/60 p-7 lg:col-span-5">
            <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#007068]">
              <Target size={14} />
              02 · Corporate Mission
            </span>
            <h3 className="mt-3 text-xl font-semibold text-[#101B1D]">
              Practical engineering that creates measurable operational clarity.
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#52696B]">
              Our mission is to help startups, growing SMEs, and established enterprises replace
              fragmented manual workflows with structured, reliable, and well-crafted software.
            </p>
          </div>
        </section>

        {/* 3. Vision & Values */}
        <section>
          <span className="kicker">03 · Vision &amp; Values</span>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[#101B1D] sm:text-3xl">
            Principles behind every product we ship.
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Compass,
                title: "Clarity Before Code",
                desc: "We align on workflows, user roles, and edge cases before committing architecture.",
              },
              {
                icon: Code2,
                title: "Maintainable Engineering",
                desc: "Type-safe codebases, clean schemas, and accessible interfaces built to last.",
              },
              {
                icon: ShieldCheck,
                title: "Honest Representation",
                desc: "We distinguish concept studies from delivered client work and back claims with evidence.",
              },
              {
                icon: HeartHandshake,
                title: "Long-Term Partnership",
                desc: "Collaborative milestones, clear handover, and dependable post-launch care.",
              },
            ].map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl border border-[#DFE8E7] bg-white p-5 shadow-2xs"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF5F3] text-[#007068]">
                  <Icon size={18} />
                </span>
                <h3 className="mt-4 text-base font-semibold text-[#101B1D]">{title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#52696B]">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Business Capabilities */}
        <section className="rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-7 sm:p-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="kicker">04 · Business Capabilities</span>
              <h2 className="mt-2 text-2xl font-semibold text-[#101B1D] sm:text-3xl">
                End-to-end software &amp; digital execution.
              </h2>
            </div>
            <Link href="/services" className="text-link">
              Explore all capabilities <ArrowRight size={15} />
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              "Custom Business Software (ERP, CRM, POS)",
              "Multi-Tenant SaaS Platforms",
              "Web, Mobile & Desktop Applications",
              "AI & Workflow Automation",
              "UI/UX & Product Design",
              "E-commerce, WordPress & Shopify",
              "Branding & Graphic Design",
              "Technical SEO & Cloud Maintenance",
            ].map((cap) => (
              <div
                key={cap}
                className="flex items-center gap-2.5 rounded-xl border border-[#DFE8E7] bg-white px-4 py-3 text-xs font-semibold text-[#101B1D]"
              >
                <Layers size={14} className="shrink-0 text-[#007068]" />
                <span>{cap}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 5, 6 & 7. Journey, Nov 5 2026 Incorporation Milestone & Registration Card */}
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <span className="kicker">05–06 · Company Journey &amp; Incorporation</span>
            <h2 className="text-2xl font-semibold text-[#101B1D] sm:text-3xl">
              From studio deliveries to formal incorporation.
            </h2>
            <p className="text-sm leading-relaxed text-[#52696B]">
              PROLX began by partnering with regional businesses and product founders to build
              digital commerce portals, custom management tools, and SaaS platforms.
            </p>
            <div className="space-y-3 pt-2">
              <div className="rounded-2xl border border-[#DFE8E7] bg-white p-4">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                  <Calendar size={12} />
                  {brand.incorporationDate}
                </span>
                <h3 className="mt-1 text-base font-semibold text-[#101B1D]">
                  SECP Incorporation Milestone
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#52696B]">
                  Formally incorporated as <strong>{brand.legal}</strong> (CUIN{" "}
                  <span className="font-mono">{brand.cuin}</span>) under the{" "}
                  {brand.legalFramework} with the{" "}
                  {brand.registrationAuthority}.
                </p>
              </div>
              <div className="rounded-2xl border border-[#DFE8E7] bg-white p-4">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                  <MapPin size={12} />
                  08 · Office &amp; Workplace
                </span>
                <h3 className="mt-1 text-base font-semibold text-[#101B1D]">
                  Havelian IT Park, Abbottabad
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#52696B]">
                  Located at {brand.address} ({brand.addressStatus}), supporting collaborative
                  engineering, design reviews, and Academy training cohorts.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[#DFE8E7] bg-[#101B1D] p-7 text-white lg:col-span-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
                  <Building2 size={14} />
                  07 · Corporate Registration
                </span>
                <span className="rounded-full bg-white/10 px-3 py-0.5 font-mono text-[10px]">
                  CUIN {brand.cuin}
                </span>
              </div>
              <dl className="mt-4 divide-y divide-white/10 text-sm">
                {[
                  ["Legal Name", brand.legal],
                  ["Marketing Name", brand.name],
                  ["Authority", "Securities and Exchange Commission of Pakistan"],
                  ["Legal Framework", brand.legalFramework],
                  ["Incorporation Date", brand.incorporationDate],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-3">
                    <dt className="text-xs text-[#9FB5B7]">{k}</dt>
                    <dd className="text-right text-xs font-semibold text-white">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-4 pt-2">
              <a
                href={brand.registry}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#007068] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#008E94]"
              >
                Verify on SECP LEAP
                <ArrowUpRight size={14} />
              </a>
              <Link
                href="/corporate"
                className="text-xs font-semibold text-[#7FD3C9] hover:underline"
              >
                Full Corporate Disclosures →
              </Link>
            </div>
          </div>
        </section>

        {/* 9. Leadership Preview */}
        {leadership.length > 0 && (
          <section>
            <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
              <div>
                <span className="kicker">09 · Leadership</span>
                <h2 className="mt-2 text-2xl font-semibold text-[#101B1D] sm:text-3xl">
                  Led by builders and operators.
                </h2>
              </div>
              <Link href="/team" className="text-link">
                Meet the full team <ArrowRight size={15} />
              </Link>
            </div>
            <TeamShowcase members={leadership} />
          </section>
        )}

        {/* 10 & 11. Team Culture & Work With Us CTA */}
        <section
          id="culture"
          className="rounded-3xl border border-[#DFE8E7] bg-gradient-to-br from-[#004C48] to-[#101B1D] p-8 sm:p-12 text-white"
        >
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
            10–11 · Culture &amp; Collaboration
          </span>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            Designers and engineers sharing one table.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#C6D5D7] sm:text-base">
            We review products together, keep clients closely involved at every milestone, and
            mentor emerging talent through PROLX Academy and paid internships.
          </p>
          <div className="mt-7 flex flex-wrap gap-3.5">
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#101B1D] hover:bg-[#EAF5F3]"
            >
              Work With Us
              <ArrowRight size={16} />
            </Link>
            <Link
              href="/careers"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/15"
            >
              Explore Careers
            </Link>
            <Link
              href="/book-consultation"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-sm font-semibold text-[#7FD3C9] hover:bg-white/10"
            >
              Book a Free Discovery Call
            </Link>
          </div>
        </section>
      </div>
    </PublicPage>
  );
}
