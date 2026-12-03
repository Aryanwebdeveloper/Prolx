import Link from "next/link";
import { ArrowRight, ArrowUpRight, Calendar, ShieldCheck } from "lucide-react";
import HeroSymbol3D from "./hero-symbol-3d";
import { brand } from "@/lib/brand";

export default function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-[#DFE8E7] bg-white pt-6 pb-9 sm:pt-9 sm:pb-12 lg:pt-10 lg:pb-14">
      {/* Subtle low-contrast architectural background grid */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(0, 112, 104, 0.032) 1px, transparent 1px), linear-gradient(to bottom, rgba(0, 112, 104, 0.032) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
        }}
      />

      <div className="wrap relative z-10">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Registration Indicator, Concise Headline & CTAs */}
          <div className="lg:col-span-6">
            <Link
              href="/corporate"
              className="inline-flex items-center gap-2 rounded-full border border-[#bfe0da] bg-[#EAF5F3] px-3.5 py-1.5 text-[#004C48] transition-colors hover:border-[#007068] hover:bg-[#ddf0ec]"
            >
              <ShieldCheck size={14} className="shrink-0 text-[#007068]" />
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">
                SECP Registered Company
              </span>
            </Link>

            <h1
              className="mt-4 font-semibold tracking-[-0.04em] text-[#101B1D]"
              style={{
                fontSize: "clamp(2.15rem, 4.1vw, 3.85rem)",
                lineHeight: 1.08,
              }}
            >
              Your vision. Our engineering.{" "}
              <span className="text-[#007068]">Real business impact.</span>
            </h1>

            <p
              className="mt-4 max-w-[48ch] text-[#52696B]"
              style={{
                fontSize: "clamp(1.02rem, 1.25vw, 1.125rem)",
                lineHeight: 1.6,
              }}
            >
              We build scalable software, intelligent business systems and digital
              experiences that help businesses grow.
            </p>

            {/* Primary Actions & Compact Secondary Link */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/contact"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#007068] px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#007068]/20 transition-all hover:bg-[#004C48] hover:-translate-y-0.5"
              >
                Start Your Project
                <ArrowUpRight size={16} />
              </Link>

              <Link
                href="/book-consultation"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#DFE8E7] bg-white px-5 py-2.5 text-sm font-semibold text-[#101B1D] shadow-2xs transition-all hover:border-[#007068] hover:bg-[#F5F8F8]"
              >
                <Calendar size={15} className="text-[#007068]" />
                Book a Free Consultation
              </Link>

              <Link
                href="/portfolio"
                className="inline-flex min-h-[42px] items-center gap-1.5 px-2 text-sm font-semibold text-[#007068] hover:underline underline-offset-4"
              >
                Explore Our Work
                <ArrowRight size={15} />
              </Link>
            </div>

            {/* Compact Corporate Verification & Registration Metadata */}
            <div className="mt-6 border-t border-[#DFE8E7] pt-4 text-xs text-[#52696B]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>Incorporated in Pakistan</span>
                <span aria-hidden className="text-[#DFE8E7]">
                  ·
                </span>
                <Link
                  href="/corporate"
                  className="font-semibold text-[#007068] hover:underline underline-offset-4"
                >
                  Verify Company
                </Link>
                <span aria-hidden className="text-[#DFE8E7]">
                  ·
                </span>
                <span className="font-mono text-[11px] text-[#52696B]">
                  {brand.legal} · CUIN: {brand.cuin} · {brand.incorporationDate}
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Clean Interactive PROLX Symbol & Floating UI Stage */}
          <div className="lg:col-span-6">
            <HeroSymbol3D />
          </div>
        </div>
      </div>
    </section>
  );
}
