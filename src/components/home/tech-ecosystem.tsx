"use client";

import React, { useState } from "react";
import { Cloud, Code2, Database, Layers, PenTool, Server, Smartphone } from "lucide-react";

interface TechGroup {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  summary: string;
  role: string;
  tools: { name: string; purpose: string }[];
}

const GROUPS: TechGroup[] = [
  {
    id: "frontend",
    label: "Frontend",
    icon: Code2,
    summary: "Fast, accessible, type-safe interfaces built for clarity across every screen.",
    role: "Presentation & User Experience Layer",
    tools: [
      { name: "Next.js", purpose: "App Router, SSR & routing" },
      { name: "React", purpose: "Interactive UI components" },
      { name: "TypeScript", purpose: "Static end-to-end type safety" },
      { name: "Tailwind CSS", purpose: "Design tokens & layout" },
    ],
  },
  {
    id: "backend",
    label: "Backend",
    icon: Server,
    summary: "Validated server actions, REST APIs, and business workflow orchestration.",
    role: "Business Logic & Security Layer",
    tools: [
      { name: "Node.js", purpose: "Server runtime & workers" },
      { name: "Server Actions", purpose: "Typed mutations & validation" },
      { name: "REST & Webhooks", purpose: "Payment & service bridges" },
      { name: "PDF / DOCX Engines", purpose: "Automated invoices & docs" },
    ],
  },
  {
    id: "database",
    label: "Database",
    icon: Database,
    summary: "Relational data integrity, authentication, and row-level security policies.",
    role: "Persistence & Access Control Layer",
    tools: [
      { name: "PostgreSQL", purpose: "Structured relational schemas" },
      { name: "Supabase", purpose: "Auth, sessions & storage" },
      { name: "Row-Level Security", purpose: "Role-scoped data isolation" },
    ],
  },
  {
    id: "mobile",
    label: "Mobile",
    icon: Smartphone,
    summary: "Cross-platform mobile apps and installable web experiences sharing one backend.",
    role: "iOS, Android & Field Access Layer",
    tools: [
      { name: "React Native", purpose: "Native cross-platform apps" },
      { name: "Capacitor", purpose: "Web-to-native Android/iOS" },
      { name: "Progressive Web Apps", purpose: "Installable client portals" },
    ],
  },
  {
    id: "design",
    label: "Design",
    icon: PenTool,
    summary: "Collaborative prototyping, component libraries, and brand identity systems.",
    role: "Product Design & Brand Layer",
    tools: [
      { name: "Figma", purpose: "Wireframes & UI prototypes" },
      { name: "Design Systems", purpose: "Reusable accessible tokens" },
      { name: "Motion Design", purpose: "Reduced-motion safe transitions" },
    ],
  },
  {
    id: "cloud",
    label: "Cloud",
    icon: Cloud,
    summary: "Reliable deployments, media optimization, and production monitoring.",
    role: "Infrastructure & Delivery Layer",
    tools: [
      { name: "Vercel", purpose: "Edge routing, SSL & previews" },
      { name: "Cloudinary", purpose: "WebP/AVIF media & CDN" },
      { name: "Docker & VPS", purpose: "Containerized hosting" },
    ],
  },
];

export default function TechEcosystem() {
  const [selectedId, setSelectedId] = useState("frontend");
  const current = GROUPS.find((g) => g.id === selectedId) || GROUPS[0];

  return (
    <section className="border-b border-[#DFE8E7] bg-[#F5F8F8] py-8 sm:py-12 lg:py-16">
      <div className="wrap">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="kicker">Technology Ecosystem</span>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.035em] text-[#101B1D] sm:text-4xl">
              The right technology for{" "}
              <span className="text-[#007068]">the right problem.</span>
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#52696B]">
            Proven tools working together from interface design to database security and cloud rollout.
          </p>
        </div>

        {/* Compact Horizontal Layer Tabs + Active Stack Panel */}
        <div className="mt-6 rounded-2xl border border-[#DFE8E7] bg-white p-4 sm:p-6 shadow-xs">
          <div
            role="tablist"
            aria-label="Technology layers"
            className="grid grid-cols-3 gap-2 sm:grid-cols-6"
          >
            {GROUPS.map((g) => {
              const Icon = g.icon;
              const active = g.id === selectedId;
              return (
                <button
                  key={g.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedId(g.id)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all ${
                    active
                      ? "border-[#007068] bg-[#007068] text-white shadow-2xs"
                      : "border-[#DFE8E7] bg-[#F5F8F8] text-[#101B1D] hover:border-[#9dc0bc]"
                  }`}
                >
                  <Icon size={15} />
                  <span>{g.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#DFE8E7] pt-4">
            <div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                {current.role}
              </span>
              <p className="mt-0.5 text-sm text-[#52696B]">{current.summary}</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE8E7] bg-[#F5F8F8] px-3 py-1 font-mono text-[10px] text-[#52696B]">
              <Layers size={12} className="text-[#007068]" />
              Connected Stack
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {current.tools.map((tool) => (
              <div
                key={tool.name}
                className="rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#101B1D]">{tool.name}</span>
                  <span className="h-2 w-2 rounded-full bg-[#007068]" />
                </div>
                <p className="mt-1 text-xs text-[#52696B]">{tool.purpose}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] px-3.5 py-2.5 text-xs text-[#52696B]">
            <span className="font-semibold text-[#101B1D]">System Flow:</span>
            <span>Figma</span>
            <span>→</span>
            <span>Next.js &amp; TypeScript</span>
            <span>→</span>
            <span>PostgreSQL</span>
            <span>→</span>
            <span className="font-semibold text-[#007068]">Cloud Delivery</span>
          </div>
        </div>
      </div>
    </section>
  );
}
