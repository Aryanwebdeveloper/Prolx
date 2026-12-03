"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, CheckCircle2, XCircle } from "lucide-react";

interface VisualTile {
  src: string;
  alt: string;
  title: string;
  caption: string;
  tag: string;
}

interface Scenario {
  id: string;
  code: string;
  title: string;
  summary: string;
  beforeTitle: string;
  beforeCopy: string;
  beforeTiles: [VisualTile, VisualTile, VisualTile];
  afterTitle: string;
  afterCopy: string;
  afterTiles: [VisualTile, VisualTile, VisualTile];
  benefits: [string, string, string];
  resultSummary: string;
  ctaLabel: string;
  href: string;
}

// Lightweight neutral SVG blur placeholder (avoids extra network request & prevents CLS)
const BLUR_DATA_URL =
  "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTYiIGhlaWdodD0iMTAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9IjE2IiBoZWlnaHQ9IjEwIiBmaWxsPSIjRUFGNUYzIi8+PC9zdmc+";

const SCENARIOS: Scenario[] = [
  {
    id: "operations",
    code: "Scenario A",
    title: "Manual business operations",
    summary:
      "Replace fragile spreadsheets, paper registers, and delayed weekly reporting with one centralized business system.",
    beforeTitle: "Disconnected spreadsheets & paperwork",
    beforeCopy:
      "Spreadsheets, disconnected records, repetitive paperwork and manual reporting slow down daily decisions.",
    beforeTiles: [
      {
        src: "/brand/scenarios/a-before-spreadsheet.webp",
        alt: "Illustrative spreadsheet stock log showing manual entry errors and outdated counts",
        title: "Spreadsheet Stock Sheet",
        caption: "Manual stock edits & formula errors",
        tag: "Illustrative Problem",
      },
      {
        src: "/brand/scenarios/a-before-invoice.webp",
        alt: "Illustrative manual invoice document lacking centralized ledger sync",
        title: "Manual Invoice Paperwork",
        caption: "Re-typed bills & unverified totals",
        tag: "Illustrative Problem",
      },
      {
        src: "/brand/scenarios/a-before-orders.webp",
        alt: "Illustrative fragmented order notes scattered across chat and paper logs",
        title: "Fragmented Order Reporting",
        caption: "Delayed weekly tally across files",
        tag: "Illustrative Problem",
      },
    ],
    afterTitle: "Centralized operational software",
    afterCopy:
      "Centralized business software with inventory, orders, customers, reporting and operational management.",
    afterTiles: [
      {
        src: "https://res.cloudinary.com/dxwmw7wai/image/upload/c_fill,w_720,h_450,f_webp,q_82/v1775283180/prolx/portfolio-images/rr3lzja7kbc2x6dazcbz.webp",
        alt: "Spectrum Marketers backend Operations Desk dashboard built by PROLX",
        title: "Operations Desk & Order Queue",
        caption: "Spectrum Marketer admin dashboard",
        tag: "Backend System",
      },
      {
        src: "/mobile-iPad_Pro_11_.webp",
        alt: "Spectrum Marketers redesigned digital B2B homepage built by PROLX",
        title: "Redesigned B2B Platform",
        caption: "Spectrum Marketers public portal",
        tag: "Client System",
      },
      {
        src: "/brand/scenarios/a-after-invoices.webp",
        alt: "PROLX ERP automated invoicing and client records dashboard interface",
        title: "Invoices & Client Records",
        caption: "Itemized billing & PDF/DOCX export",
        tag: "PROLX ERP Module",
      },
    ],
    benefits: [
      "Unified database for inventory, orders & clients",
      "Role-based admin, staff & client portals",
      "Automated PDF/DOCX invoices and operational reports",
    ],
    resultSummary:
      "Clearer daily records, faster team coordination, and reliable management visibility.",
    ctaLabel: "Explore Custom Business Software",
    href: "/services/custom-business-software",
  },
  {
    id: "sales",
    code: "Scenario B",
    title: "Disconnected sales channels",
    summary:
      "Connect online storefronts, retail counters, and warehouse stock so every order stays synchronized.",
    beforeTitle: "Unorganized orders & stock blind spots",
    beforeCopy:
      "Unorganized orders, limited stock visibility and difficult sales tracking create fulfillment friction.",
    beforeTiles: [
      {
        src: "/brand/scenarios/b-before-scattered.webp",
        alt: "Illustrative view of scattered orders across social messages, phone calls, and counter slips",
        title: "Scattered Channel Orders",
        caption: "Messages & counter slips not synced",
        tag: "Illustrative Problem",
      },
      {
        src: "/brand/scenarios/b-before-records.webp",
        alt: "Illustrative disconnected order tracker showing duplicate order IDs",
        title: "Disconnected Order Records",
        caption: "Duplicate packs & missing references",
        tag: "Illustrative Problem",
      },
      {
        src: "/brand/scenarios/b-before-mismatch.webp",
        alt: "Illustrative inventory mismatch alert between online store and warehouse",
        title: "Inventory Mismatch",
        caption: "Storefront stock differs from warehouse",
        tag: "Illustrative Problem",
      },
    ],
    afterTitle: "Integrated commerce & POS",
    afterCopy:
      "Integrated e-commerce, POS systems and sales dashboards working from a single inventory source.",
    afterTiles: [
      {
        src: "/brand/scenarios/b-after-inventory.webp",
        alt: "Illustrative centralized inventory ledger synced across storefront and POS",
        title: "Centralized Inventory Ledger",
        caption: "Shared SKU counts across channels",
        tag: "Concept UI",
      },
      {
        src: "/mobile-iPad_Pro_11_ (1).webp",
        alt: "Spectrum Marketers redesigned online storefront and brand filter catalog",
        title: "POS + E-commerce Storefront",
        caption: "Redesigned Spectrum Marketers store",
        tag: "Client System",
      },
      {
        src: "/brand/scenarios/b-after-sales.webp",
        alt: "Illustrative unified sales and fulfillment overview dashboard",
        title: "Sales Overview Dashboard",
        caption: "Store, counter & dispatch queue",
        tag: "Concept UI",
      },
    ],
    benefits: [
      "Real-time SKU updates across online store & POS",
      "Structured order queue from checkout to dispatch",
      "Unified customer history & daily branch reporting",
    ],
    resultSummary:
      "Eliminates stockouts and manual order re-entry across selling channels.",
    ctaLabel: "Explore E-commerce & POS",
    href: "/services/ecommerce-development",
  },
  {
    id: "mvp",
    code: "Scenario C",
    title: "Product idea without execution",
    summary:
      "Turn raw product notes into a validated UX prototype, modular codebase, and launch-ready SaaS MVP.",
    beforeTitle: "Concept without technical architecture",
    beforeCopy:
      "A strong business idea that has no reliable software architecture, design system or engineering team.",
    beforeTiles: [
      {
        src: "/brand/scenarios/c-before-notes.webp",
        alt: "Illustrative raw feature notes lacking product structure or database plan",
        title: "Rough Notes & Scope Gaps",
        caption: "Unprioritized ideas without MVP plan",
        tag: "Illustrative Problem",
      },
      {
        src: "/brand/scenarios/c-before-wireframes.webp",
        alt: "Illustrative isolated wireframe boxes without connected user journeys",
        title: "Fragmented Wireframes",
        caption: "Missing flows & edge-case states",
        tag: "Illustrative Problem",
      },
      {
        src: "/brand/scenarios/c-before-architecture.webp",
        alt: "Illustrative missing architecture diagram for auth, database, and deployment",
        title: "Undefined System Planning",
        caption: "No schema, tenancy, or CI/CD plan",
        tag: "Illustrative Problem",
      },
    ],
    afterTitle: "Structured MVP & SaaS product",
    afterCopy:
      "A structured MVP, scalable SaaS application or custom digital product engineered for growth.",
    afterTiles: [
      {
        src: "https://res.cloudinary.com/dxwmw7wai/image/upload/c_fill,w_720,h_450,f_webp,q_82/v1788082720/prolx/portfolio-images/wozbwijzaccghufx8edd.webp",
        alt: "LinkFlux SaaS platform dashboard built by PROLX",
        title: "Polished SaaS Dashboard",
        caption: "LinkFlux analytics & team SaaS",
        tag: "Client SaaS",
      },
      {
        src: "https://res.cloudinary.com/dxwmw7wai/image/upload/c_fill,w_720,h_450,f_webp,q_82/v1788085581/prolx/portfolio-images/itdgrigg5zwh2ceelffz.webp",
        alt: "SkyJourney mobile application UI/UX design preview",
        title: "Mobile App Preview",
        caption: "SkyJourney UX flow concept",
        tag: "UI/UX Concept",
      },
      {
        src: "/brand/scenarios/c-after-architecture.webp",
        alt: "PROLX modular SaaS blueprint showing auth, PostgreSQL schema, and typed APIs",
        title: "Product Module Architecture",
        caption: "Multi-tenant Auth, DB & API map",
        tag: "PROLX Blueprint",
      },
    ],
    benefits: [
      "Validated UX flows & modular TypeScript codebase",
      "Multi-tenant authentication & API foundations",
      "Clear milestone roadmap from MVP to iteration",
    ],
    resultSummary:
      "Predictable delivery from early product brief to scalable production software.",
    ctaLabel: "Explore SaaS Development",
    href: "/services/saas-development",
  },
  {
    id: "automation",
    code: "Scenario D",
    title: "Repetitive daily work",
    summary:
      "Automate repetitive document creation, request routing, and status tracking across your organization.",
    beforeTitle: "Manual approvals & copy-paste routines",
    beforeCopy:
      "Manual approvals, repetitive document creation and disconnected workflows consume valuable team hours.",
    beforeTiles: [
      {
        src: "/brand/scenarios/d-before-entry.webp",
        alt: "Illustrative repetitive document editing across separate Word and spreadsheet files",
        title: "Repetitive Document Entry",
        caption: "Re-typing names across templates",
        tag: "Illustrative Problem",
      },
      {
        src: "/brand/scenarios/d-before-steps.webp",
        alt: "Illustrative manual email and spreadsheet handoff chain",
        title: "Manual Workflow Steps",
        caption: "Copy-paste handoffs between tools",
        tag: "Illustrative Problem",
      },
      {
        src: "/brand/scenarios/d-before-approvals.webp",
        alt: "Illustrative pending approvals inbox thread with unassigned requests",
        title: "Approval Bottlenecks",
        caption: "Requests stuck in email threads",
        tag: "Illustrative Problem",
      },
    ],
    afterTitle: "Automated systems & workflows",
    afterCopy:
      "Automated workflows, integrated systems and intelligent reporting that keep teams focused.",
    afterTiles: [
      {
        src: "/brand/scenarios/d-after-workflow.webp",
        alt: "Illustrative trigger-driven workflow automation pipeline UI",
        title: "Workflow Automation UI",
        caption: "Trigger → Validate → Log pipeline",
        tag: "Concept UI",
      },
      {
        src: "/brand/scenarios/d-after-docs.webp",
        alt: "PROLX automated PDF and DOCX document and QR certificate generation interface",
        title: "Document Generation Engine",
        caption: "12 templates & QR verification",
        tag: "PROLX System",
      },
      {
        src: "/brand/scenarios/d-after-approvals.webp",
        alt: "PROLX role-scoped approval queue and activity log interface",
        title: "Approval & Status Tracking",
        caption: "Clear audit history & ownership",
        tag: "PROLX System",
      },
    ],
    benefits: [
      "Trigger-based status updates & portal routing",
      "Template-driven PDF/DOCX & credential issuance",
      "Connected APIs with built-in validation logs",
    ],
    resultSummary:
      "Frees staff from manual copy-paste tasks with a dependable audit trail.",
    ctaLabel: "Explore Automation & AI",
    href: "/services/ai-and-business-automation",
  },
];

export default function ProblemSolutionStory() {
  const [activeId, setActiveId] = useState<string>("operations");
  const [viewMode, setViewMode] = useState<"after" | "before">("after");

  const active = SCENARIOS.find((s) => s.id === activeId) || SCENARIOS[0];
  const tiles = viewMode === "before" ? active.beforeTiles : active.afterTiles;

  return (
    <section className="border-b border-[#DFE8E7] bg-[#F5F8F8] py-8 sm:py-12 lg:py-16">
      <div className="wrap">
        {/* Section Header */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="kicker">The Problems We Solve</span>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#101B1D] sm:text-5xl">
              Complex business challenges.{" "}
              <span className="text-[#007068]">Thoughtful technology solutions.</span>
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#52696B] sm:text-base">
            Select a business challenge to compare the manual workflow against a structured
            PROLX software system.
          </p>
        </div>

        {/* Preserved Two-Column Layout */}
        <div className="mt-7 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
          {/* Left: Scenario Selector Tabs */}
          <div
            role="tablist"
            aria-label="Business problem scenarios"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1"
          >
            {SCENARIOS.map((item) => {
              const selected = item.id === active.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveId(item.id)}
                  className={`group flex flex-col justify-between rounded-2xl border p-5 text-left transition-all ${
                    selected
                      ? "border-[#007068] bg-white shadow-lg shadow-[#004C48]/8"
                      : "border-[#DFE8E7] bg-white/75 hover:border-[#b7cdca] hover:bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${
                        selected ? "text-[#007068]" : "text-[#52696B]"
                      }`}
                    >
                      {item.code}
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full transition-colors ${
                        selected ? "bg-[#007068]" : "bg-[#DFE8E7]"
                      }`}
                    />
                  </div>
                  <h3 className="mt-2 text-lg font-semibold tracking-[-0.02em] text-[#101B1D]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#52696B]">
                    {item.summary}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right: Visual Before / After Transformation Stage */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#DFE8E7] bg-white p-5 sm:p-8 shadow-xl shadow-[#004C48]/6 lg:col-span-8">
            <div>
              {/* Header Area */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DFE8E7] pb-4">
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                    {active.code} · Before &amp; After Transformation
                  </span>
                  <h3 className="mt-1 text-xl font-semibold text-[#101B1D] sm:text-2xl">
                    {active.title}
                  </h3>
                  <p className="mt-1 text-xs text-[#52696B] sm:text-sm">
                    {viewMode === "before" ? active.beforeCopy : active.afterCopy}
                  </p>
                </div>

                {/* Before / After Toggle */}
                <div
                  role="group"
                  aria-label="Compare before and after visuals"
                  className="inline-flex shrink-0 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-1"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode("before")}
                    aria-pressed={viewMode === "before"}
                    className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                      viewMode === "before"
                        ? "bg-[#101B1D] text-white shadow-2xs"
                        : "text-[#52696B] hover:text-[#101B1D]"
                    }`}
                  >
                    Before (Manual)
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("after")}
                    aria-pressed={viewMode === "after"}
                    className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                      viewMode === "after"
                        ? "bg-[#007068] text-white shadow-2xs"
                        : "text-[#52696B] hover:text-[#101B1D]"
                    }`}
                  >
                    After (PROLX System)
                  </button>
                </div>
              </div>

              {/* Visual Transformation Grid (3 Image Tiles) */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${active.id}-${viewMode}`}
                  initial={{ opacity: 0.85, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0.85, y: -4 }}
                  transition={{ duration: 0.22 }}
                  className="mt-5"
                >
                  <div
                    className={`rounded-2xl border p-4 sm:p-5 ${
                      viewMode === "before"
                        ? "border-[#F5D0CE] bg-[#FFF9F8]"
                        : "border-[#BFE0DA] bg-[#EAF5F3]/50"
                    }`}
                  >
                    <div className="mb-3.5 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${
                          viewMode === "before" ? "text-[#B42318]" : "text-[#007068]"
                        }`}
                      >
                        {viewMode === "before" ? (
                          <XCircle size={15} />
                        ) : (
                          <CheckCircle2 size={15} />
                        )}
                        {viewMode === "before" ? active.beforeTitle : active.afterTitle}
                      </span>
                      <span className="font-mono text-[10px] text-[#52696B]">
                        3 visual stages
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                      {tiles.map((tile) => (
                        <figure
                          key={tile.src}
                          className="group overflow-hidden rounded-xl border border-[#DFE8E7] bg-white shadow-xs transition-all hover:border-[#007068]/50 hover:shadow-md"
                        >
                          <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F5F8F8] border-b border-[#DFE8E7]">
                            <Image
                              src={tile.src}
                              alt={tile.alt}
                              fill
                              loading="lazy"
                              placeholder="blur"
                              blurDataURL={BLUR_DATA_URL}
                              sizes="(max-width: 640px) 92vw, (max-width: 1024px) 30vw, 240px"
                              className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                            />
                          </div>
                          <figcaption className="p-3">
                            <div className="flex items-center justify-between gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
                                  viewMode === "before"
                                    ? "bg-[#FEF2F2] text-[#B91C1C]"
                                    : "bg-[#EAF5F3] text-[#007068]"
                                }`}
                              >
                                {tile.tag}
                              </span>
                            </div>
                            <div className="mt-1.5 text-xs font-semibold text-[#101B1D] leading-snug">
                              {tile.title}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#52696B] leading-snug">
                              {tile.caption}
                            </div>
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Bottom Summary: 3 Short Benefits + Result Line + CTA */}
            <div className="mt-6 space-y-4 border-t border-[#DFE8E7] pt-5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {active.benefits.map((b) => (
                  <div
                    key={b}
                    className="flex items-start gap-2 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] px-3 py-2.5 text-xs font-medium text-[#101B1D]"
                  >
                    <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#007068]" />
                    <span>{b}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-[#52696B] sm:text-sm">
                  <strong className="text-[#101B1D]">Outcome:</strong> {active.resultSummary}
                </p>
                <Link
                  href={active.href}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#007068] px-4 py-2.5 text-xs font-semibold text-white shadow-2xs transition-all hover:bg-[#004C48]"
                >
                  {active.ctaLabel}
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
