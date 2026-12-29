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
import { Office } from "@/components/prolx-v5/Office";
import { People as V5People } from "@/components/prolx-v5/People";
import { people } from "@/lib/public-directory";
import { brand, pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/about",
  "About PROLX",
  "Learn about PROLX (SMC-PRIVATE) LIMITED—our mission, incorporation milestone, leadership, and engineering studio in Abbottabad.",
);

export default async function AboutPage() {
  const { data } = await people();
  const aboutMembers = (data || []).map((m, idx) => ({
    id: `about-${idx}-${m.full_name}`,
    full_name: m.full_name,
    photo_url: m.photo_url,
    is_active: true,
    is_visible: true,
    publication_status: "published",
  }));
  return (
    <PublicPage
      section="About Us"
      title="About Prolx"
      intro="We build websites and business software in Abbottabad, Pakistan."
    >
      <div className="space-y-16">
        <section className="space-y-6">
          <div className="px5">
            <V5People members={aboutMembers} limit={4} />
          </div>
          <Office />
          <div className="vlinks">
            <Link href="/team">Team ↗</Link>
            <Link href="/careers">Careers ↗</Link>
            <Link href="/academy">Academy ↗</Link>
            <Link href="/corporate#certificate">Company information ↗</Link>
          </div>
        </section>
        <section className="case">
          <h2>How we work with your team</h2>
          <p>
            We start with a task your team handles every day. That might mean
            following a delivery across France or checking stock before
            accepting a new order in Pakistan.
          </p>
          <p>
            You can try the software at each milestone and tell us where the
            process needs to change.
          </p>
          <Link className="text-link" href="/portfolio">
            See what we’ve built ↗
          </Link>
        </section>
        {/* 10 & 11. Team Culture & Work With Us CTA */}
        <section
          id="culture"
          className="rounded-3xl border border-[#DFE8E7] bg-gradient-to-br from-[#004C48] to-[#101B1D] p-8 sm:p-12 text-white"
        >
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
            Culture &amp; collaboration
          </span>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            Designers and engineers sharing one table.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#C6D5D7] sm:text-base">
            We review products together, keep clients closely involved at every
            milestone, and mentor emerging talent through PROLX Academy and paid
            internships.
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
