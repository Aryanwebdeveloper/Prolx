import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import TeamShowcase from "@/components/home/team-showcase";
import { getTeamMembers } from "../team-actions";
import { pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/team",
  "Leadership & Team",
  "Meet the leadership, software engineers, product designers, and specialists behind PROLX (SMC-PRIVATE) LIMITED."
);

export default async function TeamPage() {
  const { data } = await getTeamMembers(true);
  const members = (data || []).filter(
    (m) =>
      m.full_name?.trim() &&
      m.is_active !== false &&
      m.is_visible !== false
  );

  return (
    <PublicPage
      section="Leadership & Team"
      title="The People Behind PROLX."
      intro="A multidisciplinary team of software engineers, designers, and growth specialists building reliable digital products."
    >
      <div className="space-y-12">
        <TeamShowcase members={members} />

        <section className="flex flex-col gap-4 rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-7 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="kicker">Grow With Us</span>
            <h2 className="mt-1 text-2xl font-semibold text-[#101B1D]">
              Interested in joining the PROLX team?
            </h2>
            <p className="mt-1 text-sm text-[#52696B]">
              Explore open positions, internships, and practical training tracks.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/careers" className="action">
              Explore Careers
              <ArrowRight size={15} />
            </Link>
            <Link href="/academy" className="action secondary">
              PROLX Academy
            </Link>
          </div>
        </section>
      </div>
    </PublicPage>
  );
}
