"use client";

import React, { useState } from "react";
import {
  Briefcase,
  Code2,
  Compass,
  HeartHandshake,
  Layers,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";

const PILLARS = [
  {
    id: "strategy",
    label: "Strategy",
    title: "Business-first scoping",
    summary:
      "Every engagement begins by mapping your operational bottlenecks, customer journeys, and commercial priorities before selecting tools.",
    outputs: ["Workflow audit", "Clear scope milestones", "Realistic delivery plan"],
  },
  {
    id: "design",
    label: "Design",
    title: "Clarity for real users",
    summary:
      "We prototype navigation, dashboards, and forms early so stakeholders and daily operators validate the experience before full engineering.",
    outputs: ["Wireframes & UX flows", "Design system tokens", "Accessible interfaces"],
  },
  {
    id: "engineering",
    label: "Engineering",
    title: "Maintainable architecture",
    summary:
      "Clean TypeScript, structured PostgreSQL schemas, server-side validation, and modular components keep your platform reliable as needs evolve.",
    outputs: ["Typed APIs & schemas", "Role-based security", "Performance hygiene"],
  },
  {
    id: "delivery",
    label: "Delivery",
    title: "Long-term partnership",
    summary:
      "Transparent communication, structured testing, clean handover, and ongoing technical maintenance ensure your software keeps delivering value.",
    outputs: ["Cross-device QA", "Production rollout", "Ongoing iteration"],
  },
];

const REASONS = [
  {
    icon: Briefcase,
    title: "Business-first development",
    desc: "We align software structure directly with how your business operates, sells, and serves customers.",
  },
  {
    icon: Compass,
    title: "Tailored to your requirements",
    desc: "No forced one-size-fits-all templates—your workflows, permissions, and integrations shape the build.",
  },
  {
    icon: Code2,
    title: "Modern engineering practices",
    desc: "Built on Next.js, TypeScript, PostgreSQL, and clean cloud patterns designed for maintainability.",
  },
  {
    icon: MessageSquare,
    title: "Transparent communication",
    desc: "Clear milestones, regular progress reviews, and direct access to the team building your product.",
  },
  {
    icon: Layers,
    title: "Scalable software architecture",
    desc: "Clean data models and modular interfaces that expand smoothly as users and features grow.",
  },
  {
    icon: HeartHandshake,
    title: "Long-term collaboration",
    desc: "Post-launch updates, monitoring, and technical support from a registered company you can rely on.",
  },
];

export default function WhyChooseSection() {
  const [activePillar, setActivePillar] = useState("strategy");
  const current = PILLARS.find((p) => p.id === activePillar) || PILLARS[0];

  return (
    <section className="border-b border-[#DFE8E7] bg-white py-16 sm:py-24">
      <div className="wrap">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left Heading + Interactive Alignment Matrix */}
          <div className="lg:col-span-5">
            <span className="kicker">Why Businesses Choose PROLX</span>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#101B1D] sm:text-4xl lg:text-[2.6rem]">
              A technology partner,{" "}
              <span className="text-[#007068]">not just another service provider.</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#52696B] sm:text-base">
              Good software requires strategy, design, engineering, and dependable delivery
              working together—not in disconnected silos.
            </p>

            {/* Interactive 4-Pillar Alignment Card */}
            <div className="mt-7 rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-5">
              <div className="flex items-center justify-between border-b border-[#DFE8E7] pb-3">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                  How Our Disciplines Connect
                </span>
                <ShieldCheck size={15} className="text-[#007068]" />
              </div>

              <div className="mt-3 grid grid-cols-4 gap-1.5" role="tablist">
                {PILLARS.map((p) => {
                  const active = p.id === activePillar;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActivePillar(p.id)}
                      className={`rounded-lg px-2 py-2 text-xs font-semibold transition-all ${
                        active
                          ? "bg-[#007068] text-white shadow-xs"
                          : "bg-white text-[#52696B] border border-[#DFE8E7] hover:text-[#101B1D]"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 rounded-xl border border-[#DFE8E7] bg-white p-4">
                <h3 className="text-base font-semibold text-[#101B1D]">{current.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#52696B]">
                  {current.summary}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {current.outputs.map((out) => (
                    <span
                      key={out}
                      className="rounded-md bg-[#EAF5F3] px-2 py-0.5 text-[11px] font-medium text-[#007068]"
                    >
                      {out}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right 6 Compact Feature Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
            {REASONS.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="group rounded-2xl border border-[#DFE8E7] bg-white p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#007068] hover:shadow-md"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF5F3] text-[#007068] group-hover:bg-[#007068] group-hover:text-white transition-colors">
                  <Icon size={18} />
                </div>
                <h3 className="mt-4 text-base font-semibold tracking-[-0.02em] text-[#101B1D]">
                  {title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#52696B]">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
