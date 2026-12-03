import Link from "next/link";
import { ArrowRight, Briefcase, GraduationCap, MapPin } from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import { CollectionNotice } from "@/components/public-content";
import { getCareerJobs } from "../careers-actions";
import { pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/careers",
  "Careers and Internships",
  "Explore open roles, paid internships, and growth opportunities with PROLX in Abbottabad."
);

export default async function CareersPage() {
  const { data, error } = await getCareerJobs("Open");
  const jobs = data || [];

  return (
    <PublicPage
      section="Careers"
      title="Build your future with PROLX."
      intro="Explore open roles and paid internships. Work closely with engineers, designers, and product leaders on real software systems."
    >
      <div className="space-y-12">
        {/* Culture Highlights */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Real Product Ownership", "Contribute to live client and internal software platforms."],
            ["Paid Internships", "Structured mentorship and hands-on learning when cohorts open."],
            ["Collaborative Studio", "Engineers, designers, and operations sharing feedback openly."],
            ["Growth & Experience", "Verified experience letters and credentials upon completion."],
          ].map(([title, desc]) => (
            <div
              key={title}
              className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-5"
            >
              <h2 className="text-sm font-semibold text-[#101B1D]">{title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#52696B]">{desc}</p>
            </div>
          ))}
        </section>

        {/* Open Positions */}
        <section className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-semibold text-[#101B1D]">Open Positions</h2>
            <span className="font-mono text-xs text-[#52696B]">
              {jobs.length} active {jobs.length === 1 ? "opening" : "openings"}
            </span>
          </div>

          {jobs.length > 0 ? (
            <div className="space-y-4">
              {jobs.map((j) => {
                const reqs = (
                  Array.isArray(j.requirements)
                    ? j.requirements
                    : String(j.requirements || "").split("\n")
                ).filter(Boolean);

                return (
                  <article
                    className="rounded-2xl border border-[#DFE8E7] bg-white p-6 sm:p-7 shadow-xs transition-all hover:border-[#007068]"
                    key={j.id}
                    id={`job-${j.id}`}
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-[#EAF5F3] px-3 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                            {j.type || "Role"}
                          </span>
                          {j.department && (
                            <span className="inline-flex items-center gap-1 text-xs text-[#52696B]">
                              <Briefcase size={12} /> {j.department}
                            </span>
                          )}
                          {j.location && (
                            <span className="inline-flex items-center gap-1 text-xs text-[#52696B]">
                              <MapPin size={12} /> {j.location}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2.5 text-xl font-semibold text-[#101B1D]">
                          {j.title}
                        </h3>
                      </div>

                      <Link href={`/careers/${j.id}`} className="action shrink-0">
                        Apply Now
                        <ArrowRight size={15} />
                      </Link>
                    </div>

                    {j.description && (
                      <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[#52696B]">
                        {j.description}
                      </p>
                    )}

                    {reqs.length > 0 && (
                      <div className="mt-4 border-t border-[#DFE8E7] pt-4">
                        <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                          Key Requirements
                        </span>
                        <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {reqs.map((r: string) => (
                            <li key={r} className="text-xs text-[#101B1D]">
                              • {r}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <CollectionNotice
              href="/careers"
              error={!!error}
              empty="There are currently no open positions listed."
            />
          )}
        </section>

        {/* Academy Link */}
        <section className="rounded-3xl border border-[#DFE8E7] bg-[#101B1D] p-7 sm:p-9 text-white flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
              <GraduationCap size={13} />
              PROLX Academy
            </span>
            <h2 className="mt-2 text-2xl font-semibold">
              Looking for hands-on training before applying?
            </h2>
            <p className="mt-1 text-sm text-[#C6D5D7]">
              Explore practical workshops and project-based cohorts at PROLX Academy.
            </p>
          </div>
          <Link
            href="/academy"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#101B1D] hover:bg-[#EAF5F3]"
          >
            Explore Academy
            <ArrowRight size={15} />
          </Link>
        </section>
      </div>
    </PublicPage>
  );
}
