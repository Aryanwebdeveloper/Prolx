"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { ExternalLink, FileText, ShieldCheck } from "lucide-react";
import { brand } from "@/lib/brand";
import { IncorporationCertificateModal } from "@/components/corporate-certificate-preview";

function CorporateShieldBadge() {
  return (
    <motion.div
      initial={{ opacity: 0.9, scale: 0.96 }}
      whileInView={{ opacity: 1, scale: 1 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="relative flex flex-col items-center justify-center select-none"
    >
      <div className="relative flex flex-col items-center rounded-2xl border border-[#D4E8E1] bg-white px-5 py-4 shadow-[0_2px_10px_-4px_rgba(0,112,104,0.12)] transition-colors hover:border-[#007068]/45">
        <svg
          width="84"
          height="92"
          viewBox="0 0 84 92"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="PROLX SECP Registered corporate shield badge"
        >
          <defs>
            <linearGradient id="shield-rim" x1="12" y1="6" x2="72" y2="86" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor="#D4E8E1" />
              <stop offset="100%" stopColor="#9BC5BA" />
            </linearGradient>
            <linearGradient id="shield-body" x1="42" y1="8" x2="42" y2="84" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#008E94" />
              <stop offset="55%" stopColor="#007068" />
              <stop offset="100%" stopColor="#004C48" />
            </linearGradient>
            <linearGradient id="shield-satin" x1="16" y1="12" x2="62" y2="54" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>

          <path
            d="M42 4L74 16.5V43.5C74 64.2 60.4 80.7 42 88C23.6 80.7 10 64.2 10 43.5V16.5L42 4Z"
            fill="url(#shield-rim)"
            stroke="#B7D7CD"
            strokeWidth="1.2"
          />
          <path
            d="M42 9L69 19.6V43.2C69 61.3 57.5 75.7 42 82.4C26.5 75.7 15 61.3 15 43.2V19.6L42 9Z"
            fill="url(#shield-body)"
          />
          <path
            d="M42 9L69 19.6V37C55 34 29 36 15 41V19.6L42 9Z"
            fill="url(#shield-satin)"
          />
          <circle cx="42" cy="44" r="19" stroke="#FFFFFF" strokeOpacity="0.24" strokeWidth="1.25" />

          <motion.path
            d="M32.5 44.5L39.2 51.2L52.5 37.5"
            stroke="#FFFFFF"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0.25, opacity: 0.85 }}
            whileInView={{ pathLength: 1, opacity: 1 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: 0.12, ease: "easeOut" }}
          />
        </svg>

        <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#D4E8E1] bg-[#F2FAF7] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#007068]">
          SECP Registered
        </span>
      </div>
    </motion.div>
  );
}

const CREDENTIALS = [
  { label: "Legal Company Name", value: "PROLX (SMC-PRIVATE) LIMITED" },
  { label: "Corporate Registration / CUIN", value: "0364906", mono: true },
  { label: "Incorporation Date", value: "5 November 2026" },
  { label: "Registration Authority", value: "SECP, Pakistan" },
];

export default function CorporateTrustStrip() {
  const [certOpen, setCertOpen] = useState(false);

  return (
    <section
      aria-label="Registered company credentials and trust"
      className="border-b border-[#D4E8E1] bg-[#F2FAF7] py-7 sm:py-9 lg:py-10"
    >
      <div className="wrap">
        <div className="grid grid-cols-1 items-center gap-7 lg:grid-cols-12 lg:gap-8">
          <div className="flex justify-center lg:col-span-2 lg:justify-start">
            <CorporateShieldBadge />
          </div>

          <motion.div
            initial={{ opacity: 0.92, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="text-center lg:col-span-5 lg:text-left"
          >
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#007068]">
              SECP Registered Company
            </span>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[#101B1D] sm:text-[1.9rem] leading-[1.15]">
              Registered. Reliable. Built for business.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#52696B] sm:text-[15px]">
              Your trusted technology partner for professional software and digital solutions.
            </p>
            <p className="mt-1 text-xs font-medium text-[#007068]">
              Incorporated in Pakistan under the Companies Act, 2017.
            </p>
          </motion.div>

          <div className="lg:col-span-5 space-y-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {CREDENTIALS.map((item, idx) => (
                <motion.div
                  key={item.label}
                  initial={{ opacity: 0.92, y: 6 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.35, delay: idx * 0.05 }}
                  className="rounded-xl border border-[#D4E8E1] bg-white px-3.5 py-2.5 transition-colors hover:border-[#007068]/45"
                >
                  <span className="block font-mono text-[10px] font-medium uppercase tracking-wider text-[#52696B]">
                    {item.label}
                  </span>
                  <span
                    className={`mt-0.5 block text-xs font-semibold text-[#101B1D] ${
                      item.mono ? "font-mono tabular-nums tracking-wide text-sm text-[#007068]" : ""
                    }`}
                  >
                    {item.value}
                  </span>
                </motion.div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-0.5 lg:justify-start">
              <a
                href={brand.registry}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#007068] px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-all hover:bg-[#004C48]"
              >
                <ShieldCheck size={15} />
                Verify Registration
                <ExternalLink size={13} />
              </a>

              <button
                type="button"
                onClick={() => setCertOpen(true)}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#D4E8E1] bg-white px-4 py-2 text-xs font-semibold text-[#101B1D] transition-all hover:border-[#007068] hover:text-[#007068]"
              >
                <FileText size={14} className="text-[#007068]" />
                View Company Certificate
              </button>
            </div>
          </div>
        </div>
      </div>

      <IncorporationCertificateModal open={certOpen} onClose={() => setCertOpen(false)} />
    </section>
  );
}
