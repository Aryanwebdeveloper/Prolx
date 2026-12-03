import Link from "next/link";
import { ArrowRight, Briefcase, GraduationCap, MapPin } from "lucide-react";
import TeamShowcase, { type TeamMemberRecord } from "./team-showcase";

interface JobRow {
  id: string;
  title: string;
  department?: string | null;
  location?: string | null;
  type?: string | null;
}

export default function CareersAcademySection({
  jobs,
  team = [],
}: {
  jobs: JobRow[];
  team?: TeamMemberRecord[];
}) {
  return (
    <section className="border-b border-[#DFE8E7] bg-gradient-to-br from-[#F2FAF7] via-[#F7FBFB] to-[#EAF5F3] py-8 sm:py-12 lg:py-16">
      <div className="wrap space-y-5">
        {/* Compact People & Culture Banner (overlapping 52px CMS team photos + Meet Our Team) */}
        <div className="flex flex-col gap-5 rounded-3xl border border-[#bfe0da]/75 bg-white/90 p-6 sm:p-8 shadow-xs lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-3.5">
            {team.length > 0 && <TeamShowcase members={team} compact />}
            <div>
              <h2 className="text-2xl font-semibold tracking-[-0.03em] text-[#101B1D] sm:text-3xl">
                Great people. Meaningful technology.
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#52696B] sm:text-base">
                A passionate team of engineers, designers and innovators building technology that
                makes a difference.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link href="/team" className="action">
              Meet Our Team
              <ArrowRight size={16} />
            </Link>
            <Link href="/careers" className="action secondary">
              Join PROLX
            </Link>
          </div>
        </div>

        {/* Cohesive Careers & PROLX Academy Pair */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
          {/* Careers */}
          <article className="flex flex-col justify-between rounded-2xl border border-[#DFE8E7] bg-white p-6 shadow-xs">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[#bfe0da] bg-[#EAF5F3] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                <Briefcase size={12} />
                Careers at PROLX
              </span>
              <h3 className="mt-3 text-xl font-semibold tracking-[-0.025em] text-[#101B1D] sm:text-2xl">
                Build your future with PROLX.
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#52696B]">
                Work alongside engineers and product designers in Abbottabad on commercial web and
                SaaS software.
              </p>

              <div className="mt-4 space-y-2">
                {jobs.length > 0 ? (
                  jobs.slice(0, 2).map((job) => (
                    <Link
                      key={job.id}
                      href={`/careers/${job.id}`}
                      className="group flex items-center justify-between rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] px-3.5 py-2.5 transition-colors hover:border-[#007068] hover:bg-[#EAF5F3]/50"
                    >
                      <div>
                        <span className="block text-sm font-semibold text-[#101B1D] group-hover:text-[#007068]">
                          {job.title}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#52696B]">
                          {job.department && <span>{job.department}</span>}
                          {job.type && <span>· {job.type}</span>}
                          {job.location && (
                            <span className="inline-flex items-center gap-1">
                              · <MapPin size={11} /> {job.location}
                            </span>
                          )}
                        </span>
                      </div>
                      <ArrowRight
                        size={15}
                        className="shrink-0 text-[#007068] transition-transform group-hover:translate-x-0.5"
                      />
                    </Link>
                  ))
                ) : (
                  <p className="rounded-xl border border-dashed border-[#DFE8E7] bg-[#F5F8F8] px-3.5 py-3 text-xs text-[#52696B]">
                    Open roles and paid internship tracks are published directly from our hiring panel.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-[#DFE8E7] pt-4">
              <Link
                href="/careers"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
              >
                Explore Careers
                <ArrowRight size={15} />
              </Link>
            </div>
          </article>

          {/* PROLX Academy */}
          <article className="flex flex-col justify-between rounded-2xl border border-[#004C48]/25 bg-gradient-to-br from-[#004C48] via-[#0B2E2C] to-[#101B1D] p-6 text-white shadow-md">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[#7FD3C9]/30 bg-white/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
                <GraduationCap size={13} />
                PROLX Academy
              </span>
              <h3 className="mt-3 text-xl font-semibold tracking-[-0.025em] text-white sm:text-2xl">
                Learn by building. Grow through experience.
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#C6D5D7]">
                Mentor-led practical training in software engineering and product design with real
                project milestones.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {["Full-Stack Web Engineering", "UI/UX & Product Design", "Free Demo Sessions"].map(
                  (track) => (
                    <span
                      key={track}
                      className="rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-[#E4EFEF]"
                    >
                      {track}
                    </span>
                  )
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4">
              <Link
                href="/academy"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:underline"
              >
                PROLX Academy
                <ArrowRight size={15} />
              </Link>
              <Link
                href="/book-consultation?topic=academy"
                className="text-xs font-semibold text-[#7FD3C9] hover:underline"
              >
                Book Free Demo
              </Link>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
