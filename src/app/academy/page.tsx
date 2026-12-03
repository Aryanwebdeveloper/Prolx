import Link from "next/link";
import {
  ArrowRight,
  Award,
  Calendar,
  Code2,
  GraduationCap,
  Layers,
  PenTool,
  TrendingUp,
} from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import { pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/academy",
  "PROLX Academy",
  "Learn by building. Practical software engineering, UI/UX design, and digital training cohorts at PROLX Academy in Abbottabad."
);

const TRACKS = [
  {
    icon: Code2,
    title: "Full-Stack Web Engineering",
    focus: "Next.js, React, TypeScript, PostgreSQL & Supabase",
    desc: "Build real database-backed web applications, practice Git collaboration, and learn production deployment.",
  },
  {
    icon: PenTool,
    title: "UI/UX & Product Design",
    focus: "Figma, Design Systems, Wireframing & Usability",
    desc: "Move from user research and low-fidelity wireframes to structured interface systems ready for engineering handoff.",
  },
  {
    icon: Layers,
    title: "Custom Business Systems & WordPress",
    focus: "CMS Architecture, Storefronts & Business Workflows",
    desc: "Learn how websites, e-commerce setups, and internal portals are scoped, customized, and delivered for real clients.",
  },
  {
    icon: TrendingUp,
    title: "Digital Growth & Technical SEO",
    focus: "Search Structure, Content Architecture & Analytics",
    desc: "Understand how search visibility, clean metadata, and conversion design support real business goals.",
  },
];

export default function AcademyPage() {
  return (
    <PublicPage
      section="PROLX Academy"
      title="Learn by building. Grow through experience."
      intro="PROLX Academy connects practical software engineering and product design training with real studio workflows in Abbottabad."
    >
      <div className="space-y-14">
        {/* Training Tracks */}
        <section>
          <span className="kicker">Training Programs</span>
          <h2 className="mt-2 text-2xl font-semibold text-[#101B1D] sm:text-3xl">
            Structured around real product delivery.
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
            {TRACKS.map(({ icon: Icon, title, focus, desc }) => (
              <article
                key={title}
                className="rounded-2xl border border-[#DFE8E7] bg-white p-6 shadow-xs"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF5F3] text-[#007068]">
                  <Icon size={20} />
                </span>
                <h3 className="mt-4 text-xl font-semibold text-[#101B1D]">{title}</h3>
                <p className="mt-1 font-mono text-xs font-medium text-[#007068]">{focus}</p>
                <p className="mt-2.5 text-sm leading-relaxed text-[#52696B]">{desc}</p>
              </article>
            ))}
          </div>
        </section>

        {/* How Learning Works + Credential Verification */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-7 sm:p-9 lg:col-span-7">
            <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#007068]">
              <GraduationCap size={14} />
              Upcoming Batches &amp; Demo Sessions
            </span>
            <h2 className="mt-2 text-2xl font-semibold text-[#101B1D]">
              Book a free demo or inquire about the next cohort.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#52696B]">
              Instead of passive slide decks, learners work through structured project
              briefs, code and design reviews, and practical milestones. Book a free
              introductory session to discuss upcoming batch schedules and track fit.
            </p>
            <div className="mt-6 flex flex-wrap gap-3.5">
              <Link href="/book-consultation?topic=academy" className="action">
                <Calendar size={16} />
                Book a Free Demo Call
              </Link>
              <Link href="/careers" className="action secondary">
                View Open Internships
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-[#004C48]/20 bg-[#101B1D] p-7 text-white lg:col-span-5">
            <div>
              <span className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
                <Award size={14} />
                Verifiable Credentials
              </span>
              <h3 className="mt-3 text-xl font-semibold">
                Every issued Academy certificate can be verified online.
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#C6D5D7]">
                Graduates who complete their requirements receive a unique PROLX credential
                ID and QR verification record.
              </p>
            </div>
            <Link
              href="/certificates"
              className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#7FD3C9] hover:underline"
            >
              Verify a Certificate
              <ArrowRight size={15} />
            </Link>
          </div>
        </section>
      </div>
    </PublicPage>
  );
}

