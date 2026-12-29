"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Calendar,
  Eye,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { brand } from "@/lib/brand";
import { IncorporationCertificateModal } from "@/components/corporate-certificate-preview";

export default function AboutCorporateSection() {
  const [previewOpen, setPreviewOpen] = useState(false);

  return (
    <section className="border-b border-[#DFE8E7] bg-[#F5F8F8] py-16 sm:py-24">
      <div className="wrap">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          {/* Left Company Introduction */}
          <div className="lg:col-span-6">
            <span className="kicker">About PROLX</span>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#101B1D] sm:text-5xl">
              Built with ambition.{" "}
              <span className="text-[#007068]">Driven by engineering.</span>
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#52696B]">
              PROLX is a software development and technology company focused on
              building practical digital solutions for businesses. We bring
              together software engineers, designers and technology
              professionals to transform business requirements into reliable
              digital products.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[#52696B]">
              Our approach combines thoughtful design, modern development
              practices and a deep understanding of business operations—from
              early scoping in Abbottabad to production systems serving teams
              across Pakistan and internationally.
            </p>

            {/* Key Milestones */}
            <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#DFE8E7] bg-white p-4">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                  <Calendar size={12} />
                  Incorporation Milestone
                </span>
                <p className="mt-1.5 text-sm font-semibold text-[#101B1D]">
                  {brand.incorporationDate}
                </p>
                <p className="mt-0.5 text-xs text-[#52696B]">
                  Registered as {brand.legal} under the {brand.legalFramework}.
                </p>
              </div>
              <div className="rounded-xl border border-[#DFE8E7] bg-white p-4">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                  <MapPin size={12} />
                  Workplace &amp; Operations
                </span>
                <p className="mt-1.5 text-sm font-semibold text-[#101B1D]">
                  {brand.address}
                </p>
                <p className="mt-0.5 text-xs text-[#52696B]"></p>
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Link
                href="/about"
                className="inline-flex items-center gap-2 rounded-xl bg-[#007068] px-5 py-3 text-sm font-semibold text-white hover:bg-[#004C48] transition-colors"
              >
                Read Our Story
                <ArrowRight size={15} />
              </Link>
              <Link
                href="/corporate"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
              >
                Corporate Governance &amp; Disclosures
              </Link>
            </div>
          </div>

          {/* Right Official Company Registration Card */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-[#DFE8E7] bg-white p-6 sm:p-8 shadow-xl shadow-[#004C48]/8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DFE8E7] pb-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF5F3] text-[#007068]">
                    <Building2 size={19} />
                  </span>
                  <div>
                    <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                      Corporate Registration Record
                    </span>
                    <h3 className="text-base font-semibold text-[#101B1D]">
                      {brand.legal}
                    </h3>
                  </div>
                </div>
                <span className="rounded-full border border-[#bfe0da] bg-[#EAF5F3] px-3 py-1 font-mono text-[10px] font-semibold text-[#004C48]">
                  CUIN {brand.cuin}
                </span>
              </div>

              <dl className="mt-4 divide-y divide-[#DFE8E7] text-sm">
                <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-xs font-medium text-[#52696B]">
                    Legal Entity Name
                  </dt>
                  <dd className="font-semibold text-[#101B1D]">
                    {brand.legal}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-xs font-medium text-[#52696B]">
                    Registration Authority
                  </dt>
                  <dd className="font-medium text-[#101B1D]">
                    Securities and Exchange Commission of Pakistan
                  </dd>
                </div>
                <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-xs font-medium text-[#52696B]">
                    Incorporation Date
                  </dt>
                  <dd className="font-medium tabular-nums text-[#101B1D]">
                    {brand.incorporationDate}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-xs font-medium text-[#52696B]">
                    Legal Framework
                  </dt>
                  <dd className="font-medium text-[#101B1D]">
                    {brand.legalFramework}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-xs font-medium text-[#52696B]">
                    Office Location
                  </dt>
                  <dd className="text-right font-medium text-[#101B1D]">
                    {brand.address}
                    <span className="block text-[11px] font-normal text-[#52696B]"></span>
                  </dd>
                </div>
              </dl>

              <div className="mt-6 flex flex-wrap items-center gap-3 pt-2">
                <a
                  href={brand.registry}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#101B1D] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#004C48] transition-colors"
                >
                  <ShieldCheck size={14} />
                  Verify on SECP LEAP
                  <ArrowUpRight size={13} />
                </a>

                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] px-4 py-2.5 text-xs font-semibold text-[#101B1D] hover:border-[#007068] hover:text-[#007068] transition-colors"
                >
                  <Eye size={14} />
                  View Company Certificate
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <IncorporationCertificateModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
      />
    </section>
  );
}
