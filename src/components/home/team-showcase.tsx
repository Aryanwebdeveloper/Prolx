"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ExternalLink, Github, Globe, Linkedin, X } from "lucide-react";
import { externalUrl } from "@/lib/brand";
import { Reveal } from "@/components/motion/prolx-motion";

export interface TeamMemberRecord {
  id: string;
  full_name: string;
  role: string;
  department?: string | null;
  experience?: string | null;
  skills?: string | null;
  photo_url?: string | null;
  linkedin_url?: string | null;
  github_url?: string | null;
  portfolio_url?: string | null;
  bio?: string | null;
  display_order?: number | null;
  is_active?: boolean | null;
  is_visible?: boolean | null;
  is_leadership?: boolean | null;
  feature_on_homepage?: boolean | null;
  publication_status?: string | null;
}

function normalizePrimaryDepartment(raw?: string | null): string {
  const val = (raw || "").trim().toLowerCase();
  if (!val) return "Software Development";
  if (val === "leadership") return "Leadership";
  if (
    ["engineering", "wordpress", "software development", "development", "mobile development", "full stack", "qa"].some(
      (k) => val.includes(k)
    )
  ) {
    return "Software Development";
  }
  if (["design", "graphic", "ui/ux", "branding", "creative", "video", "motion"].some((k) => val.includes(k))) {
    return "Design & Creative";
  }
  if (["marketing", "sales", "seo", "social", "growth", "business"].some((k) => val.includes(k))) {
    return "Digital Marketing & Sales";
  }
  if (["hr", "human resources", "operations", "admin", "recruitment"].some((k) => val.includes(k))) {
    return "HR & Corporate Operations";
  }
  return raw!.trim();
}

function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

function leadershipRank(role: string): number {
  const r = role.toLowerCase();
  if (/\bceo\b|chief executive/.test(r)) return 1;
  if (/\bcoo\b|\bcto\b|\bcfo\b|chief operating|chief technology/.test(r)) return 2;
  if (/founder|managing director|president/.test(r)) return 3;
  if (/\bhead\b|\bdirector\b|\bvp\b|vice president/.test(r)) return 4;
  if (/\bmanager\b|\blead\b/.test(r)) return 5;
  return 6;
}

function isLeadershipMember(m: TeamMemberRecord): boolean {
  if (typeof m.is_leadership === "boolean") return m.is_leadership;
  return (m.department || "").trim().toLowerCase() === "leadership";
}

function compareMembers(a: TeamMemberRecord, b: TeamMemberRecord, leadershipSort = false): number {
  const orderA = Number(a.display_order ?? 0);
  const orderB = Number(b.display_order ?? 0);
  if (orderA !== orderB) return orderA - orderB;
  if (leadershipSort) {
    const rankDiff = leadershipRank(a.role || "") - leadershipRank(b.role || "");
    if (rankDiff !== 0) return rankDiff;
  }
  return (a.full_name || "").localeCompare(b.full_name || "");
}

function MemberPortrait({
  member,
  sizes,
  containerClass,
  alt,
  initialsClass = "text-2xl",
}: {
  member: TeamMemberRecord;
  sizes: string;
  containerClass: string;
  alt: string;
  initialsClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const photo = member.photo_url?.trim();
  const hasPhoto = Boolean(photo) && !imgFailed;

  return (
    <div className={`relative overflow-hidden ${containerClass}`}>
      {hasPhoto && photo ? (
        <Image
          src={photo}
          alt={alt}
          fill
          sizes={sizes}
          onError={() => setImgFailed(true)}
          className="object-cover object-[50%_18%] transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      ) : (
        <div
          aria-hidden={alt === "" || undefined}
          className={`flex h-full w-full items-center justify-center bg-gradient-to-br from-[#EAF5F3] to-[#DFE8E7] font-semibold tracking-tight text-[#008C83] ${initialsClass}`}
        >
          {initialsOf(member.full_name)}
        </div>
      )}
    </div>
  );
}

function SocialLinks({ member }: { member: TeamMemberRecord }) {
  const linkedin = externalUrl(member.linkedin_url);
  const github = externalUrl(member.github_url);
  const portfolio = externalUrl(member.portfolio_url);
  if (!linkedin && !github && !portfolio) return null;

  return (
    <div className="flex shrink-0 items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      {linkedin && (
        <a
          href={linkedin}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${member.full_name.trim()} on LinkedIn`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DFE8E7] bg-white text-[#52696B] transition-colors hover:border-[#008C83] hover:text-[#008C83]"
        >
          <Linkedin size={14} />
        </a>
      )}
      {github && (
        <a
          href={github}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${member.full_name.trim()} on GitHub`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DFE8E7] bg-white text-[#52696B] transition-colors hover:border-[#008C83] hover:text-[#008C83]"
        >
          <Github size={14} />
        </a>
      )}
      {portfolio && (
        <a
          href={portfolio}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${member.full_name.trim()} portfolio`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DFE8E7] bg-white text-[#52696B] transition-colors hover:border-[#008C83] hover:text-[#008C83]"
        >
          <Globe size={14} />
        </a>
      )}
    </div>
  );
}

function MemberCard({
  member,
  featured = false,
  onSelect,
}: {
  member: TeamMemberRecord;
  featured?: boolean;
  onSelect?: (member: TeamMemberRecord) => void;
}) {
  const deptLabel = isLeadershipMember(member) ? "Leadership" : normalizePrimaryDepartment(member.department);

  return (
    <article
      onClick={() => onSelect?.(member)}
      className={`group flex flex-col rounded-2xl border bg-white transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#008C83]/8 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${
        onSelect ? "cursor-pointer" : ""
      } ${
        featured
          ? "border-[#bfe0da] p-4 hover:border-[#008C83]"
          : "border-[#DFE8E7] p-3.5 hover:border-[#008C83]"
      }`}
    >
      <MemberPortrait
        member={member}
        sizes={featured ? "(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 340px" : "(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 280px"}
        alt={member.full_name.trim()}
        containerClass="aspect-[4/5] w-full rounded-xl bg-[#F3F6F6]"
      />

      <div className="mt-4 flex flex-1 flex-col justify-between gap-3 px-0.5">
        <div>
          <span className="inline-block rounded-full bg-[#EAF5F3] px-2.5 py-0.5 text-[11px] font-semibold text-[#008C83]">
            {deptLabel}
          </span>
          <h3
            className={`mt-2 truncate font-semibold tracking-[-0.015em] text-[#101828] ${
              featured ? "text-lg" : "text-base"
            }`}
          >
            {member.full_name.trim()}
          </h3>
          {member.role?.trim() && (
            <p className="mt-0.5 truncate text-xs font-medium text-[#52696B] sm:text-[13px]">
              {member.role.trim()}
            </p>
          )}
          {featured && member.bio?.trim() && (
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#52696B]">
              {member.bio.trim()}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between pt-1">
          <SocialLinks member={member} />
          {onSelect && (
            <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-[#008C83] opacity-0 transition-opacity group-hover:opacity-100">
              Profile <ExternalLink size={11} />
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

export default function TeamShowcase({
  members,
  compact = false,
  homepage = false,
  maxHomepage = 8,
}: {
  members: TeamMemberRecord[];
  compact?: boolean;
  homepage?: boolean;
  maxHomepage?: number;
}) {
  const [selectedDept, setSelectedDept] = useState("All");
  const [activeMember, setActiveMember] = useState<TeamMemberRecord | null>(null);

  const validMembers = useMemo(
    () =>
      members.filter(
        (m) =>
          m.full_name?.trim() &&
          m.is_active !== false &&
          m.is_visible !== false &&
          (!m.publication_status || m.publication_status === "published")
      ),
    [members]
  );

  const orderedLeadership = useMemo(
    () =>
      validMembers
        .filter(isLeadershipMember)
        .sort((a, b) => compareMembers(a, b, true)),
    [validMembers]
  );

  const orderedSpecialists = useMemo(
    () =>
      validMembers
        .filter((m) => !isLeadershipMember(m))
        .sort((a, b) => compareMembers(a, b, false)),
    [validMembers]
  );

  // Compact avatar stack (used in Careers/Academy strip)
  if (compact) {
    const orderedAll = [...orderedLeadership, ...orderedSpecialists];
    const withPhotos = orderedAll.filter((m) => Boolean(m.photo_url?.trim()));
    const withoutPhotos = orderedAll.filter((m) => !m.photo_url?.trim());
    const avatarMembers = [...withPhotos, ...withoutPhotos].slice(0, 5);
    if (avatarMembers.length === 0) return null;

    return (
      <Reveal y={8} className="flex items-center" aria-label="Active PROLX team members">
        <div className="flex items-center">
          {avatarMembers.map((member, idx) => (
            <div
              key={member.id}
              style={{ zIndex: avatarMembers.length - idx }}
              className="-ml-3 first:ml-0 transition-transform duration-300 hover:-translate-y-0.5"
            >
              <MemberPortrait
                member={member}
                sizes="52px"
                alt=""
                initialsClass="text-xs"
                containerClass="h-[52px] w-[52px] shrink-0 rounded-full border-2 border-white bg-[#EAF5F3] shadow-sm"
              />
            </div>
          ))}
        </div>
      </Reveal>
    );
  }

  // Homepage featured view: only feature_on_homepage profiles, compact editorial grid + View Our Team CTA
  if (homepage) {
    const featured = validMembers
      .filter((m) => m.feature_on_homepage !== false)
      .sort((a, b) => {
        const leadDiff = Number(isLeadershipMember(b)) - Number(isLeadershipMember(a));
        if (leadDiff !== 0) return leadDiff;
        return compareMembers(a, b, true);
      })
      .slice(0, maxHomepage);

    if (featured.length === 0) return null;

    return (
      <div className="space-y-8">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {featured.map((m) => (
            <MemberCard key={m.id} member={m} featured={isLeadershipMember(m)} onSelect={setActiveMember} />
          ))}
        </div>
        <div className="flex justify-center">
          <Link
            href="/team"
            className="inline-flex items-center gap-2 rounded-xl border border-[#008C83] bg-white px-5 py-2.5 text-sm font-semibold text-[#008C83] transition-colors hover:bg-[#008C83] hover:text-white"
          >
            View Our Team
            <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    );
  }

  // Full Team Page: Dynamic department filters across the 4 primary departments
  const availableDepts = useMemo(() => {
    const set = new Set<string>();
    orderedSpecialists.forEach((m) => set.add(normalizePrimaryDepartment(m.department)));
    return ["All", ...Array.from(set)];
  }, [orderedSpecialists]);

  const activeFilter = availableDepts.includes(selectedDept) ? selectedDept : "All";
  const filteredTeam = useMemo(() => {
    if (activeFilter === "All") return orderedSpecialists;
    return orderedSpecialists.filter((m) => normalizePrimaryDepartment(m.department) === activeFilter);
  }, [orderedSpecialists, activeFilter]);

  return (
    <div className="space-y-14">
      {/* Executive Leadership Section */}
      {orderedLeadership.length > 0 && (
        <section aria-labelledby="team-leadership-heading" className="rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 sm:p-9">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-block text-xs font-semibold uppercase tracking-widest text-[#008C83]">
                Executive Leadership
              </span>
              <h2 id="team-leadership-heading" className="mt-1 text-2xl font-bold tracking-tight text-[#101828] sm:text-3xl">
                Guiding strategy, quality &amp; delivery.
              </h2>
            </div>
            <p className="max-w-md text-sm text-[#52696B]">
              Experienced founders and department heads committed to dependable engineering and long-term client partnerships.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {orderedLeadership.map((member) => (
              <MemberCard key={member.id} member={member} featured onSelect={setActiveMember} />
            ))}
          </div>
        </section>
      )}

      {/* Meet Our Team Section (Unified Responsive Grid with Dynamic Filters) */}
      {orderedSpecialists.length > 0 && (
        <section aria-labelledby="meet-team-heading" className="space-y-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="inline-block text-xs font-semibold uppercase tracking-widest text-[#008C83]">
                Meet Our Team
              </span>
              <h2 id="meet-team-heading" className="mt-1 text-2xl font-bold tracking-tight text-[#101828] sm:text-3xl">
                Specialists across engineering, design &amp; growth.
              </h2>
            </div>

            {availableDepts.length > 2 && (
              <div role="group" aria-label="Filter team by department" className="flex flex-wrap gap-2">
                {availableDepts.map((dept) => {
                  const active = activeFilter === dept;
                  return (
                    <button
                      key={dept}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedDept(dept)}
                      className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? "border-[#008C83] bg-[#008C83] text-white shadow-sm"
                          : "border-[#DFE8E7] bg-white text-[#52696B] hover:border-[#008C83]/50 hover:text-[#101828]"
                      }`}
                    >
                      {dept}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredTeam.map((member) => (
              <MemberCard key={member.id} member={member} onSelect={setActiveMember} />
            ))}
          </div>
        </section>
      )}

      {/* Member Detail Modal */}
      {activeMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeMember.full_name}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setActiveMember(null)}
        >
          <div
            className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-[#DFE8E7] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setActiveMember(null)}
              aria-label="Close profile"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-[#52696B] hover:bg-[#F5F8F8] hover:text-[#101828]"
            >
              <X size={18} />
            </button>
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <MemberPortrait
                member={activeMember}
                sizes="140px"
                alt={activeMember.full_name}
                containerClass="aspect-[4/5] w-32 shrink-0 rounded-xl bg-[#F3F6F6]"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <span className="inline-block rounded-full bg-[#EAF5F3] px-2.5 py-0.5 text-[11px] font-semibold text-[#008C83]">
                  {isLeadershipMember(activeMember) ? "Leadership" : normalizePrimaryDepartment(activeMember.department)}
                </span>
                <h3 className="text-xl font-bold text-[#101828]">{activeMember.full_name}</h3>
                {activeMember.role && <p className="text-sm font-medium text-[#52696B]">{activeMember.role}</p>}
                {activeMember.bio?.trim() && (
                  <p className="pt-1 text-xs leading-relaxed text-[#52696B] whitespace-pre-line">
                    {activeMember.bio.trim()}
                  </p>
                )}
                <div className="pt-2">
                  <SocialLinks member={activeMember} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
