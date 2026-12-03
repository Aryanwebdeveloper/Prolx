"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Cpu,
  Layers,
  ShoppingBag,
  Smartphone,
  Workflow,
} from "lucide-react";
import type { Project } from "@/lib/public-content";

interface ShowcaseItem {
  category: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  badge: string;
  isConcept: boolean;
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
  tech: string[];
  projectSlug?: string;
  liveUrl?: string | null;
  fallbackImage?: string | null;
  mobileImage?: string | null;
}

export default function ProductShowcase({ projects }: { projects: Project[] }) {
  const bySlug = (slug: string) => projects.find((p) => p.slug === slug);
  const spectrum = bySlug("spectrum-marketer") || bySlug("spectrum-marketers");
  const linkflux = bySlug("linkflux");
  const skyjourney = bySlug("skyjourney-flight-booking-app");
  const freshbite = bySlug("freshbite-food-delivery-app");

  const items: ShowcaseItem[] = [
    {
      category: "Business Management",
      icon: Layers,
      badge: "Delivered Client System",
      isConcept: false,
      title: spectrum?.name || "Spectrum Marketers Digital Ecosystem",
      subtitle: "Operations Desk, Inventory, Order Tracking & Client Dashboards",
      description:
        "Built for distribution and marketing operations across Pakistan—combining inventory management, order tracking, client portals, automated invoicing, attendance, and document generation.",
      highlights: [
        "Inventory & regional distribution tracking",
        "Order processing & client dashboards",
        "Admin control panels & operational insights",
        "Automated invoicing & company document generation",
      ],
      tech: ["Next.js", "SQL / PostgreSQL", "Role Dashboards", "Automated Reports"],
      projectSlug: spectrum?.slug,
      liveUrl: spectrum?.live_url,
      fallbackImage: "/mobile-iPad_Pro_11_.webp",
      mobileImage: "/mobile-iPhone_17_Pro_Max (3).webp",
    },
    {
      category: "SaaS Platforms",
      icon: Cpu,
      badge: "Delivered SaaS Product",
      isConcept: false,
      title: linkflux?.name ? "LinkFlux — Smart Link & Team Platform" : "LinkFlux SaaS",
      subtitle: "Shorten Smarter. Track Everything.",
      description:
        linkflux?.summary ||
        "A centralized URL management and analytics platform enabling teams to manage smart links, track real-time performance, coordinate team earnings, and detect suspicious traffic.",
      highlights: [
        "Centralized smart link management",
        "Real-time link performance tracking",
        "Team member & earnings administration",
        "Suspicious & fraudulent traffic detection",
      ],
      tech: ["Next.js", "TypeScript", "PostgreSQL", "SaaS Architecture"],
      projectSlug: linkflux?.slug,
      liveUrl: linkflux?.live_url,
      fallbackImage: linkflux?.featured_image_url,
    },
    {
      category: "E-commerce",
      icon: ShoppingBag,
      badge: "Redesigned Storefront · Desktop & Mobile",
      isConcept: false,
      title: "Spectrum Marketers Commerce & Storefront",
      subtitle: "Redesigned B2B Catalog, Multi-Brand Filters & Mobile Ordering",
      description:
        "Modernized beauty distribution storefront featuring structured brand and category filtering, shade variants, mobile bottom navigation, and synchronized backend inventory.",
      highlights: [
        "1,600+ catalog SKUs with category & brand filters",
        "Responsive desktop/tablet and mobile storefront experience",
        "Unified invoicing & order queue tied to operations desk",
      ],
      tech: ["Next.js", "SQL", "Order Workflows", "Responsive UI"],
      projectSlug: spectrum?.slug,
      liveUrl: spectrum?.live_url,
      fallbackImage: "/mobile-iPad_Pro_11_ (1).webp",
      mobileImage: "/mobile-iPhone_17_Pro_Max (4).webp",
    },
    {
      category: "Mobile Applications",
      icon: Smartphone,
      badge: "UI/UX Design Concept",
      isConcept: true,
      title: skyjourney?.name || "SkyJourney & FreshBite Mobile Concepts",
      subtitle: "Destination Discovery, Booking & Delivery Mobile UX",
      description:
        "Concept mobile product designs exploring intuitive multi-step flight booking (SkyJourney) and visual meal discovery & checkout (FreshBite) with reusable mobile components.",
      highlights: [
        "SkyJourney: flight search, comparison & boarding pass flow",
        "FreshBite: category browsing, cart & streamlined checkout",
        "Mobile-first typography and touch hierarchy",
      ],
      tech: ["Figma", "Mobile UX", "Component Systems"],
      projectSlug: skyjourney?.slug || freshbite?.slug,
      liveUrl: null,
      fallbackImage: skyjourney?.featured_image_url || freshbite?.featured_image_url,
    },
    {
      category: "Analytics",
      icon: BarChart3,
      badge: "Delivered SaaS Telemetry",
      isConcept: false,
      title: "LinkFlux Real-Time Traffic & Performance Analytics",
      subtitle: "Actionable Traffic Insights & Anomaly Filtering",
      description:
        "Giving marketing and product teams clear visibility into click activity, geographic distribution, team performance, and automated detection of suspicious traffic.",
      highlights: [
        "Live traffic & conversion telemetry",
        "Suspicious click & fraud pattern detection",
        "Team-level attribution & payout summaries",
      ],
      tech: ["TypeScript", "PostgreSQL", "Analytics Engine"],
      projectSlug: linkflux?.slug,
      liveUrl: linkflux?.live_url,
      fallbackImage: linkflux?.featured_image_url,
    },
    {
      category: "Automation",
      icon: Workflow,
      badge: "PROLX Internal & Client Systems",
      isConcept: false,
      title: "Automated Invoicing, Credentials & Attendance Workflows",
      subtitle: "Document Generation, QR Verification & Operational Automation",
      description:
        "Production workflows built inside PROLX portals and business systems—automating PDF/DOCX company letters, itemized invoices, QR-verifiable certificates, and attendance sweeps.",
      highlights: [
        "Itemized PDF invoice & DOCX company letter generators",
        "Public QR certificate verification (PROLX-XXXXXXXX)",
        "Location-aware staff check-in & inactivity sweeps",
      ],
      tech: ["Next.js Server Actions", "Supabase", "jsPDF", "docx"],
      projectSlug: undefined,
      liveUrl: "/certificates",
      fallbackImage: null,
    },
  ];

  const [activeIndex, setActiveIndex] = useState(0);
  const current = items[activeIndex];

  return (
    <section className="border-b border-[#DFE8E7] bg-[#101B1D] py-16 sm:py-24 text-white overflow-hidden">
      <div className="wrap">
        {/* Header */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#7FD3C9]">
              Software Product Showcase
            </span>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-white sm:text-5xl">
              Not just websites.{" "}
              <span className="text-[#7FD3C9]">Complete digital systems.</span>
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#B6C8CA]">
            Switch categories to inspect how PROLX designs and engineers multi-role software
            platforms, SaaS products, and mobile concepts.
          </p>
        </div>

        {/* Category Switcher */}
        <div
          role="tablist"
          aria-label="Software product categories"
          className="mt-8 flex flex-wrap gap-2"
        >
          {items.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === activeIndex;
            return (
              <button
                key={item.category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveIndex(idx)}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-all sm:text-sm ${
                  active
                    ? "border-[#7FD3C9] bg-[#007068] text-white shadow-lg shadow-[#007068]/30"
                    : "border-white/15 bg-white/5 text-[#B6C8CA] hover:border-white/30 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon size={15} />
                {item.category}
              </button>
            );
          })}
        </div>

        {/* Immersive Presentation Window */}
        <AnimatePresence mode="wait">
          <motion.div
            key={current.category}
            initial={{ opacity: 0.85, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0.85, y: -6 }}
            transition={{ duration: 0.25 }}
            className="mt-8 grid grid-cols-1 gap-8 rounded-3xl border border-white/15 bg-gradient-to-br from-[#16272A] via-[#101B1D] to-[#0B2E2C] p-6 sm:p-10 lg:grid-cols-12 lg:items-center"
          >
            {/* Left Details */}
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    current.isConcept ? "bg-[#FA6B3C]" : "bg-[#7FD3C9]"
                  }`}
                />
                {current.badge}
              </div>

              <h3 className="mt-4 text-2xl font-semibold tracking-[-0.03em] text-white sm:text-3xl">
                {current.title}
              </h3>
              <p className="mt-1 text-sm font-medium text-[#7FD3C9]">{current.subtitle}</p>
              <p className="mt-4 text-sm leading-relaxed text-[#C6D5D7]">
                {current.description}
              </p>

              <ul className="mt-6 space-y-2.5">
                {current.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2.5 text-sm text-[#E4EFEF]">
                    <Check size={16} className="mt-0.5 shrink-0 text-[#7FD3C9]" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 flex flex-wrap gap-1.5">
                {current.tech.map((t) => (
                  <span
                    key={t}
                    className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-[#B6C8CA]"
                  >
                    {t}
                  </span>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                {current.projectSlug ? (
                  <Link
                    href={`/portfolio/${current.projectSlug}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#101B1D] hover:bg-[#EAF5F3] transition-colors"
                  >
                    View Case Study
                    <ArrowRight size={15} />
                  </Link>
                ) : (
                  <Link
                    href="/certificates"
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#101B1D] hover:bg-[#EAF5F3] transition-colors"
                  >
                    Inspect Live Verification
                    <ArrowRight size={15} />
                  </Link>
                )}

                {current.liveUrl && current.liveUrl.startsWith("https://") && (
                  <a
                    href={current.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7FD3C9] hover:underline"
                  >
                    Visit Live Product
                    <ArrowUpRight size={15} />
                  </a>
                )}
              </div>
            </div>

            {/* Right Layered Browser / Software Frame */}
            <div className="lg:col-span-7">
              <div className="relative rounded-2xl border border-white/15 bg-[#0A1314] p-2 shadow-2xl">
                {/* Browser Chrome */}
                <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#ED333E]/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#FA6B3C]/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#008E94]/70" />
                  </div>
                  <span className="rounded-md bg-white/5 px-3 py-0.5 font-mono text-[10px] text-[#9FB5B7]">
                    {current.liveUrl && current.liveUrl.startsWith("https://")
                      ? current.liveUrl.replace("https://", "")
                      : current.isConcept
                        ? "PROLX UI/UX Design Concept"
                        : "prolx.cloud/system-module"}
                  </span>
                  <span className="font-mono text-[10px] text-[#7FD3C9]">
                    {current.category}
                  </span>
                </div>

                {/* Screen Area */}
                {current.fallbackImage && current.mobileImage ? (
                  <div className="relative mt-2 flex items-center justify-center rounded-xl bg-[#F5F8F8] p-4 sm:p-5">
                    <div className="relative w-[84%] overflow-hidden rounded-xl border border-black/10 bg-white shadow-xl aspect-[896/626]">
                      <Image
                        src={current.fallbackImage}
                        alt={`${current.title} desktop view`}
                        fill
                        loading="lazy"
                        sizes="(max-width: 1024px) 85vw, 560px"
                        className="object-cover"
                      />
                    </div>
                    <div className="absolute bottom-3 right-3 w-[24%] max-w-[130px] overflow-hidden rounded-xl border-2 border-[#101B1D] bg-white shadow-2xl aspect-[330/717]">
                      <Image
                        src={current.mobileImage}
                        alt={`${current.title} mobile view`}
                        fill
                        loading="lazy"
                        sizes="130px"
                        className="object-cover"
                      />
                    </div>
                  </div>
                ) : current.fallbackImage ? (
                  <div className="relative mt-2 overflow-hidden rounded-xl bg-[#101B1D] aspect-[16/10]">
                    <Image
                      src={current.fallbackImage}
                      alt={current.title}
                      fill
                      loading="lazy"
                      sizes="(max-width: 1024px) 95vw, 680px"
                      className="object-cover"
                    />
                  </div>
                ) : (
                  <div className="mt-2 rounded-xl border border-white/10 bg-gradient-to-br from-[#0E2426] to-[#101B1D] p-5 sm:p-6">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      {[
                        {
                          title: "Invoice Engine",
                          code: "INV-2026-0042",
                          detail: "PDF export · Tax & discount line items",
                        },
                        {
                          title: "Company Letters",
                          code: "LTR-2026-0018",
                          detail: "12 templates · Branded PDF & DOCX",
                        },
                        {
                          title: "Credential Lookup",
                          code: "PROLX-VERIFIED",
                          detail: "Public ID & QR status check",
                        },
                      ].map((mod) => (
                        <div
                          key={mod.code}
                          className="rounded-xl border border-white/10 bg-white/5 p-4"
                        >
                          <span className="font-mono text-[10px] text-[#7FD3C9]">
                            {mod.code}
                          </span>
                          <h4 className="mt-1.5 text-sm font-semibold text-white">
                            {mod.title}
                          </h4>
                          <p className="mt-1 text-xs text-[#9FB5B7]">{mod.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}

