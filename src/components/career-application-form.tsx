"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, FileUp, Loader2, RefreshCw, Send, ShieldCheck, X } from "lucide-react";
import { submitCareerApplicationAction } from "@/app/recruitment-actions";
import { COUNTRY_DIAL_CODES } from "@/lib/prolx-os/recruitment";

type Props = {
  jobId: string;
  jobTitle: string;
  department?: string | null;
  workplace?: string | null;
  type?: string | null;
  isOpen?: boolean;
  closedReason?: string | null;
};

function generateClientIdempotencyKey(jobId: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `app:${jobId}:${rand}`;
}

export default function CareerApplicationForm({
  jobId,
  jobTitle,
  department,
  workplace,
  type,
  isOpen = true,
  closedReason = null,
}: Props) {
  const submitting = useRef(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateClientIdempotencyKey(jobId)
  );
  const [status, setStatus] = useState<"idle" | "sending" | "saved" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [receiptCode, setReceiptCode] = useState<string>("");
  const [notice, setNotice] = useState<string>("");
  const [countryCode, setCountryCode] = useState<string>("+92");
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [cvError, setCvError] = useState<string>("");

  const roleSummary = useMemo(
    () => [jobTitle, type, department, workplace].filter(Boolean).join(" · "),
    [jobTitle, type, department, workplace]
  );

  if (!isOpen) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 sm:p-8"
      >
        <h3 className="text-lg font-semibold text-[#101B1D]">
          Applications are closed for this opening
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[#52696B]">
          {closedReason ||
            "This role is no longer accepting new applications. You can browse other open positions at PROLX."}
        </p>
        <div className="mt-4">
          <Link href="/careers" className="action">
            View open positions
          </Link>
        </div>
      </div>
    );
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setCvError("");
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setCvFile(null);
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setCvError("Please upload a PDF file (.pdf).");
      setCvFile(null);
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCvError("CV file size must be 5 MB or smaller.");
      setCvFile(null);
      e.target.value = "";
      return;
    }
    setCvFile(file);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current || status === "saved") return;
    submitting.current = true;

    setStatus("sending");
    setErrorMessage("");
    setNotice("");

    const formEl = e.currentTarget;
    const formData = new FormData(formEl);
    formData.set("jobId", jobId);
    formData.set("idempotencyKey", idempotencyKey);
    formData.set("countryCode", countryCode);
    if (cvFile) {
      formData.set("cv", cvFile);
    } else {
      formData.delete("cv");
    }

    try {
      const result = await submitCareerApplicationAction(formData);
      if (!result.ok) {
        setErrorMessage(result.error || "Unable to submit your application right now.");
        submitting.current = false;
        setStatus("error");
        return;
      }

      setReceiptCode(result.receiptCode || "");
      setNotice(result.notice || "");
      setStatus("saved");
    } catch {
      submitting.current = false;
      setErrorMessage(
        "A network interruption occurred. Your answers are preserved—click Retry to safely reconcile or resend your application."
      );
      setStatus("error");
    }
  }

  if (status === "saved") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-[#bfe0da] bg-[#EAF5F3] p-6 sm:p-8"
      >
        <div className="flex items-center gap-3 text-[#007068]">
          <CheckCircle2 size={26} />
          <h3 className="text-2xl font-semibold text-[#101B1D]">
            Application received
          </h3>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-[#101B1D]">
          Thank you for applying for <strong>{jobTitle}</strong>. Your application has been saved for the PROLX hiring team.
        </p>
        {receiptCode && (
          <div className="mt-4 inline-flex flex-wrap items-center gap-2 rounded-xl border border-[#bfe0da] bg-white px-4 py-2.5 text-sm">
            <span className="text-[#52696B]">Reference ID:</span>
            <code className="font-mono font-semibold text-[#007068]">{receiptCode}</code>
          </div>
        )}
        {notice && (
          <p className="mt-3 text-xs text-[#52696B]">{notice}</p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link href="/careers" className="action">
            Explore other openings
          </Link>
          <button
            type="button"
            onClick={() => {
              setIdempotencyKey(generateClientIdempotencyKey(jobId));
              setCvFile(null);
              setReceiptCode("");
              setNotice("");
              submitting.current = false;
              setStatus("idle");
            }}
            className="text-link"
          >
            Apply with another profile
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-[#DFE8E7] bg-white p-5 sm:p-8 shadow-sm space-y-5"
      noValidate={false}
    >
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

      {/* Honeypot spam protection */}
      <div aria-hidden="true" className="hidden">
        <label>
          Leave this field blank
          <input type="text" name="company_website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] px-4 py-3 text-xs text-[#52696B]">
        Applying for: <strong className="text-[#101B1D]">{roleSummary}</strong>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="field">
          <span>
            Full name <span className="text-[#ED333E]">*</span>
          </span>
          <input
            name="name"
            required
            minLength={2}
            maxLength={160}
            autoComplete="name"
            placeholder="Your full name"
            className="min-h-[44px]"
          />
        </label>
        <label className="field">
          <span>
            Email address <span className="text-[#ED333E]">*</span>
          </span>
          <input
            name="email"
            required
            type="email"
            maxLength={254}
            autoComplete="email"
            placeholder="you@example.com"
            className="min-h-[44px]"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="field">
          <span>WhatsApp / phone (optional)</span>
          <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-2">
            <select
              name="countryCode"
              aria-label="Country code"
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              style={{ width: "100%", minWidth: 0 }}
              className="min-h-[44px] rounded-xl border border-[#DFE8E7] bg-white px-2 text-sm text-[#101B1D]"
            >
              {COUNTRY_DIAL_CODES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.iso} {c.code}
                </option>
              ))}
            </select>
            <input
              name="phone"
              type="tel"
              autoComplete="tel-national"
              maxLength={32}
              placeholder={countryCode === "+92" ? "03XX XXXXXXX" : "Phone number"}
              style={{ width: "100%", minWidth: 0 }}
              className="min-h-[44px]"
            />
          </div>
          <span className="mt-1 block text-[11px] text-[#52696B]">
            Pakistani numbers like 03XXXXXXXXX are automatically normalized to +92.
          </span>
        </div>

        <label className="field">
          <span>Portfolio, GitHub, or LinkedIn URL (optional)</span>
          <input
            type="url"
            name="portfolio"
            maxLength={500}
            placeholder="https://linkedin.com/in/..."
            className="min-h-[44px]"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="field">
          <span>Preferred way to reach you</span>
          <select name="communicationPreference" defaultValue="either" className="min-h-[44px]">
            <option value="either">Email or WhatsApp</option>
            <option value="email">Email only</option>
            <option value="whatsapp">WhatsApp preferred</option>
          </select>
        </label>

        <div className="field">
          <span>CV / Resume PDF (optional, max 5 MB)</span>
          <div className="flex items-center gap-2">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#9dc0bc] bg-[#F5F8F8] px-3.5 text-xs font-medium text-[#101B1D] hover:border-[#007068] hover:bg-[#EAF5F3]">
              <FileUp size={15} className="text-[#007068]" />
              <span>{cvFile ? cvFile.name : "Choose PDF file"}</span>
              <input
                type="file"
                name="cv"
                accept="application/pdf,.pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
            {cvFile && (
              <button
                type="button"
                aria-label="Remove selected CV"
                onClick={() => setCvFile(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DFE8E7] text-[#52696B] hover:text-[#ED333E]"
              >
                <X size={15} />
              </button>
            )}
          </div>
          {cvError && (
            <span role="alert" className="mt-1 block text-xs text-[#b42318]">
              {cvError}
            </span>
          )}
        </div>
      </div>

      <label className="field">
        <span>
          Why are you interested in this role? <span className="text-[#ED333E]">*</span>
        </span>
        <textarea
          name="motivation"
          required
          minLength={10}
          maxLength={6000}
          rows={5}
          placeholder="Share relevant experience, projects, or skills you bring to this role..."
        />
      </label>

      <div className="flex items-start gap-2 rounded-xl border border-[#DFE8E7] bg-[#F8FAFA] px-3.5 py-2.5 text-xs text-[#52696B]">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#007068]" />
        <span>
          <strong>Privacy note:</strong> Your application, contact details, and optional CV are stored privately for authorized PROLX hiring reviewers only and are never published publicly.
        </span>
      </div>

      {status === "error" && (
        <div
          role="alert"
          className="rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] px-4 py-3 text-sm text-[#9b1c1c] flex flex-wrap items-center justify-between gap-3"
        >
          <span>{errorMessage}</span>
          <button
            type="submit"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#9b1c1c] px-3 text-xs font-semibold text-white hover:bg-[#7f1d1d]"
          >
            <RefreshCw size={13} />
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <button
          type="submit"
          className="action min-h-[48px]"
          disabled={status === "sending"}
        >
          {status === "sending" ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Submitting…
            </>
          ) : (
            <>
              <Send size={15} />
              Submit Application
            </>
          )}
        </button>
        <span className="text-xs text-[#52696B]">
          No account required · Takes about 2 minutes.
        </span>
      </div>
    </form>
  );
}
