"use client";

import React, { useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  ClipboardList,
  Code2,
  Compass,
  HeartHandshake,
  MessageSquare,
  PenTool,
  Rocket,
  ShieldCheck,
} from "lucide-react";

interface Stage {
  num: string;
  name: string;
  headline: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  artifactTitle: string;
  artifactItems: string[];
  deliverable: string;
}

const PRINCIPLES = [
  { icon: Briefcase, label: "Business-first scoping" },
  { icon: Compass, label: "Tailored architecture" },
  { icon: MessageSquare, label: "Transparent milestones" },
  { icon: HeartHandshake, label: "Long-term support" },
];

const STAGES: Stage[] = [
  {
    num: "01",
    name: "Discover",
    headline: "Map business goals & constraints",
    description:
      "We audit current spreadsheets, workflows, and user roles so development begins with operational clarity.",
    icon: Compass,
    artifactTitle: "Discovery Notes & Brief",
    artifactItems: [
      "Stakeholder goals & user roles mapped",
      "Existing workflows & bottlenecks audited",
      "Success criteria & constraints documented",
    ],
    deliverable: "Requirements & Workflow Brief",
  },
  {
    num: "02",
    name: "Plan",
    headline: "Define scope & system architecture",
    description:
      "We structure the database schema, tech stack, integrations, and transparent delivery checkpoints.",
    icon: ClipboardList,
    artifactTitle: "Architecture & Milestone Plan",
    artifactItems: [
      "Database schema, roles & API boundaries",
      "Integration map (auth, storage, payments)",
      "Phased milestones & acceptance checklist",
    ],
    deliverable: "Technical Architecture & Scope",
  },
  {
    num: "03",
    name: "Design",
    headline: "Prototype intuitive interfaces",
    description:
      "Wireframes and interactive screens let stakeholders validate navigation and dashboards before build.",
    icon: PenTool,
    artifactTitle: "Wireframes & UI System",
    artifactItems: [
      "Clear user journeys & screen hierarchy",
      "Consistent tokens & responsive components",
      "Interactive prototype review with your team",
    ],
    deliverable: "Approved Design Prototype",
  },
  {
    num: "04",
    name: "Develop",
    headline: "Engineer maintainable software",
    description:
      "Clean frontend modules, validated server actions, and secure database rules built with version control.",
    icon: Code2,
    artifactTitle: "Code & Interface Modules",
    artifactItems: [
      "Typed Next.js / React & Server Actions",
      "Row-level security & input validation",
      "Staging previews for continuous review",
    ],
    deliverable: "Working Staging Application",
  },
  {
    num: "05",
    name: "Test",
    headline: "Verify cross-device reliability",
    description:
      "Every journey is validated across mobile, tablet, and desktop for usability, permissions, and speed.",
    icon: ShieldCheck,
    artifactTitle: "QA & Validation Checklist",
    artifactItems: [
      "Cross-viewport checks (360px to 1440px+)",
      "Permission boundaries & form validation",
      "Performance & accessibility verification",
    ],
    deliverable: "Signed-off Release Candidate",
  },
  {
    num: "06",
    name: "Launch",
    headline: "Deploy & support long-term growth",
    description:
      "Production rollout, SSL readiness, team walkthroughs, and dependable post-launch maintenance.",
    icon: Rocket,
    artifactTitle: "Production Rollout & Handover",
    artifactItems: [
      "Production deploy, DNS/SSL & monitoring",
      "Admin & staff operational walkthrough",
      "Ongoing maintenance & iteration cadence",
    ],
    deliverable: "Live System & Handover Docs",
  },
];

export default function ProcessSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = STAGES[activeIndex];
  const ActiveIcon = current.icon;

  return (
    <section className="border-b border-[#DFE8E7] bg-white py-8 sm:py-12 lg:py-16">
      <div className="wrap">
        {/* Consolidated Approach Header + Core Differentiators */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="kicker">How We Work</span>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.04em] text-[#101B1D] sm:text-5xl">
              A technology partner from first idea to{" "}
              <span className="text-[#007068]">working product.</span>
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#52696B]">
            Strategy, design, engineering, and delivery working together—select any stage to
            inspect the outputs we share along the way.
          </p>
        </div>

        {/* Concise 4-Pillar Differentiator Bar (merged from WhyChooseSection) */}
        <div className="mt-6 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {PRINCIPLES.map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="flex items-center gap-2.5 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] px-3.5 py-2.5 text-xs font-semibold text-[#101B1D]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EAF5F3] text-[#007068]">
                <Icon size={14} />
              </span>
              <span className="leading-snug">{label}</span>
            </div>
          ))}
        </div>

        {/* Compact Interactive 6-Stage Timeline + Synchronized Artifact Panel */}
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:col-span-7">
            {STAGES.map((stage, idx) => {
              const Icon = stage.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={stage.num}
                  type="button"
                  aria-expanded={active}
                  onClick={() => setActiveIndex(idx)}
                  className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                    active
                      ? "border-[#007068] bg-[#F2FAF7] shadow-md shadow-[#004C48]/8"
                      : "border-[#DFE8E7] bg-white hover:border-[#9dc0bc] hover:bg-[#F5F8F8]/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-2 font-mono text-xs font-semibold ${
                        active ? "text-[#007068]" : "text-[#52696B]"
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold ${
                          active
                            ? "bg-[#007068] text-white"
                            : "bg-[#EAF5F3] text-[#007068]"
                        }`}
                      >
                        {stage.num}
                      </span>
                      {stage.name}
                    </span>
                    <Icon
                      size={15}
                      className={active ? "text-[#007068]" : "text-[#52696B]"}
                    />
                  </div>
                  <p className="mt-2.5 text-sm font-semibold text-[#101B1D] leading-snug">
                    {stage.headline}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#52696B]">
                    {stage.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-[#DFE8E7] bg-[#101B1D] p-5 sm:p-7 text-white shadow-xl lg:col-span-5">
            <div>
              <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
                  Stage {current.num} · {current.name}
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#007068] text-white">
                  <ActiveIcon size={16} />
                </span>
              </div>

              <h3 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-white sm:text-2xl">
                {current.artifactTitle}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#B6C8CA]">
                {current.description}
              </p>

              <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3.5 space-y-2.5">
                {current.artifactItems.map((item) => (
                  <div key={item} className="flex items-start gap-2 text-xs sm:text-sm text-[#E4EFEF]">
                    <CheckCircle2
                      size={15}
                      className="mt-0.5 shrink-0 text-[#7FD3C9]"
                    />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between rounded-xl border border-[#7FD3C9]/25 bg-[#004C48]/45 px-4 py-2.5">
              <div>
                <span className="block font-mono text-[10px] uppercase tracking-wider text-[#7FD3C9]">
                  Stage Output
                </span>
                <span className="text-sm font-semibold text-white">
                  {current.deliverable}
                </span>
              </div>
              <span className="font-mono text-xs text-[#7FD3C9]">
                {activeIndex + 1} / {STAGES.length}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
