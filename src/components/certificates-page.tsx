"use client";

import React, { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Loader2,
  QrCode,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { brand } from "@/lib/brand";

export default function CertificatesPage({ initialId = "" }: { initialId?: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [certId, setCertId] = useState(initialId);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = certId.trim().toUpperCase();
    if (!cleaned || cleaned.length < 4) {
      setError("Please enter a valid PROLX certificate ID (for example: PROLX-AB12CD34).");
      inputRef.current?.focus();
      return;
    }
    setError("");
    startTransition(() => {
      router.push(`/certificates/${encodeURIComponent(cleaned)}`);
    });
  }

  function handleClear() {
    setCertId("");
    setError("");
    inputRef.current?.focus();
  }

  return (
    <div className="space-y-10">
      {/* Centered Utility Verification Card */}
      <div className="mx-auto max-w-2xl rounded-3xl border border-[#DFE8E7] bg-white p-6 sm:p-10 shadow-xl shadow-[#004C48]/8">
        <div className="flex items-center gap-2.5 text-[#007068]">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF5F3]">
            <ShieldCheck size={20} />
          </span>
          <div>
            <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider">
              Credential Lookup
            </span>
            <h2 className="text-lg font-semibold text-[#101B1D]">
              Verify a PROLX Certificate
            </h2>
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#52696B]">
          Enter a certificate identification number to confirm the authenticity and current
          status of an employee, internship, or Academy certificate issued by PROLX.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="certificate-id-input"
              className="block text-xs font-semibold uppercase tracking-wider text-[#101B1D]"
            >
              Certificate Identification Number
            </label>
            <div className="relative flex items-center">
              <Search
                size={18}
                className="pointer-events-none absolute left-4 text-[#52696B]"
              />
              <input
                ref={inputRef}
                id="certificate-id-input"
                name="id"
                type="text"
                value={certId}
                onChange={(e) => {
                  setCertId(e.target.value.toUpperCase());
                  if (error) setError("");
                }}
                maxLength={128}
                autoCapitalize="characters"
                spellCheck={false}
                autoComplete="off"
                placeholder="e.g. PROLX-AB12CD34"
                className="w-full rounded-xl border border-[#c5d6d4] bg-[#F5F8F8] py-3.5 pl-11 pr-11 font-mono text-sm font-semibold tracking-wider text-[#101B1D] placeholder:font-normal placeholder:tracking-normal focus:border-[#007068] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#007068]/15"
              />
              {certId && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Clear certificate ID"
                  className="absolute right-3 rounded-lg p-1.5 text-[#52696B] hover:bg-[#DFE8E7]/60 hover:text-[#101B1D]"
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <p className="text-xs text-[#52696B]">
              Example format: <code className="font-mono font-semibold text-[#101B1D]">PROLX-8F3K2M9A</code> (case-insensitive, spaces trimmed automatically)
            </p>
          </div>

          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="action w-full justify-center py-3.5 text-sm"
          >
            {pending ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Verifying Certificate…
              </>
            ) : (
              <>
                Verify Certificate
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>
      </div>

      {/* Guidance & Distinction Cards */}
      <div className="mx-auto grid max-w-4xl grid-cols-1 gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#101B1D]">
            <QrCode size={17} className="text-[#007068]" />
            QR Code &amp; Document Lookup
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#52696B]">
            Every official PROLX Academy or experience certificate carries a unique
            identification code and verification QR link pointing directly to{" "}
            <span className="font-mono text-[#101B1D]">/certificates/&lt;ID&gt;</span>.
          </p>
          <Link
            href="/support"
            className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#007068] hover:underline"
          >
            Need help with a credential? Contact Support →
          </Link>
        </div>

        <div className="rounded-2xl border border-[#DFE8E7] bg-white p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#101B1D]">
            <Building2 size={17} className="text-[#007068]" />
            Looking for SECP Company Registration?
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#52696B]">
            This lookup verifies individual PROLX-issued certificates. To verify{" "}
            <strong>{brand.legal}</strong> corporate incorporation (CUIN {brand.cuin}), use
            the official SECP registry.
          </p>
          <div className="mt-4 flex flex-wrap gap-4">
            <a
              href={brand.registry}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-[#007068] hover:underline"
            >
              Verify Company on SECP LEAP →
            </a>
            <Link
              href="/corporate"
              className="text-xs font-semibold text-[#101B1D] hover:underline"
            >
              Corporate Info
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
