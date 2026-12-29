import { cache } from "react";
import { notFound } from "next/navigation";
import { Briefcase, CalendarClock, MapPin } from "lucide-react";
import { getCareerJobById } from "../../careers-actions";
import { brand, pageMeta } from "@/lib/brand";
import { PublicPage, JsonLd } from "@/components/brand-layout";
import { More } from "@/components/public-content";
import DynamicApplicationForm from "@/components/prolx-os/recruitment/dynamic-application-form";
import { resolveJobFormConfig } from "@/lib/prolx-os/application-form";

const lookup = cache(async (id: string) => {
  const { data, error } = await getCareerJobById(id);
  if (error) return { job: null, unavailable: true };
  return { job: data ?? null, unavailable: false };
});

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const { job } = await lookup(id);
  return job
    ? pageMeta(
        `/careers/${id}`,
        job.title,
        job.description || "Apply for this role at PROLX."
      )
    : {};
}

export default async function JobDetailPage({ params }: Props) {
  const { id } = await params;
  const { job: j, unavailable } = await lookup(id);

  if (unavailable) {
    const { config: formConfig } = resolveJobFormConfig(j.application_form_config);
  const formVersion = Number(j.application_form_version || 1);

  return (
      <PublicPage title="Openings temporarily unavailable" section="Careers">
        <More href="/careers">Return to careers</More>
      </PublicPage>
    );
  }
  if (!j) notFound();

  const requirements = (
    Array.isArray(j.requirements)
      ? j.requirements
      : String(j.requirements || "").split("\n")
  ).filter(Boolean);

  const responsibilities = (
    Array.isArray(j.responsibilities)
      ? j.responsibilities
      : String(j.responsibilities || "").split("\n")
  ).filter(Boolean);

  const now = Date.now();
  const isExpired = Boolean(
    j.application_deadline && Date.parse(j.application_deadline) <= now
  );
  const isOpen = j.status === "Open" && !j.archived_at && !isExpired;
  const closedReason = isExpired
    ? "The application deadline for this role has passed."
    : j.status === "Paused"
      ? "This opening is temporarily paused."
      : "This opening is closed and no longer accepting new applications.";

  const { config: formConfig } = resolveJobFormConfig(j.application_form_config);
  const formVersion = Number(j.application_form_version || 1);

  return (
    <PublicPage section="Careers" title={j.title} intro={j.description}>
      <div className="inquiry-grid">
        <article className="story space-y-6">
          <More href="/careers">All open roles</More>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#52696B]">
            {j.type && (
              <span className="rounded-full bg-[#EAF5F3] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#007068]">
                {j.type}
              </span>
            )}
            {j.compensation_type && j.compensation_type !== "negotiable" && (
              <span className="rounded-full border border-[#DFE8E7] bg-[#F5F8F8] px-3 py-1 font-medium text-[#101B1D] capitalize">
                {j.compensation_type}
              </span>
            )}
            {j.department && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#DFE8E7] px-3 py-1">
                <Briefcase size={12} /> {j.department}
              </span>
            )}
            {j.location && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#DFE8E7] px-3 py-1">
                <MapPin size={12} /> {j.location}
              </span>
            )}
            {j.application_deadline && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#DFE8E7] px-3 py-1">
                <CalendarClock size={12} /> Apply by{" "}
                {new Intl.DateTimeFormat("en-GB", {
                  timeZone: "Asia/Karachi",
                  dateStyle: "medium",
                }).format(new Date(j.application_deadline))}
              </span>
            )}
          </div>

          {responsibilities.length > 0 && (
            <section>
              <h2>Responsibilities</h2>
              <ul>
                {responsibilities.map((r: string) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </section>
          )}

          {requirements.length > 0 && (
            <section>
              <h2>What you’ll bring</h2>
              <ul>
                {requirements.map((r: string) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h2>Apply for this role</h2>
            <DynamicApplicationForm
              jobId={j.id}
              jobTitle={j.title}
              department={j.department}
              workplace={j.location}
              type={j.type}
              formConfig={formConfig}
              formVersion={formVersion}
              isOpen={isOpen}
              closedReason={closedReason}
            />
          </section>
        </article>

        <aside className="slot">
          <h3>Application guidance</h3>
          <p>
            Tell us about a project, campaign, or problem you solved that illustrates how you work. Include a portfolio, GitHub, or LinkedIn link if available, or attach a PDF resume.
          </p>
          {j.location && (
            <p className="mt-3 text-xs text-[#52696B]">
              <strong>Work location:</strong> {j.location}
            </p>
          )}
        </aside>
      </div>

      {isOpen && j.location && j.description && j.created_at && (
        <JsonLd
          value={{
            "@context": "https://schema.org",
            "@type": "JobPosting",
            title: j.title,
            description: j.description,
            datePosted: j.created_at,
            ...(j.application_deadline ? { validThrough: j.application_deadline } : {}),
            hiringOrganization: {
              "@type": "Organization",
              name: brand.name,
              sameAs: brand.origin,
            },
            jobLocation: {
              "@type": "Place",
              address: {
                "@type": "PostalAddress",
                addressLocality: j.location,
              },
            },
            url: `${brand.origin}/careers/${id}`,
          }}
        />
      )}
    </PublicPage>
  );
}
