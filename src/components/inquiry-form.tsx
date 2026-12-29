"use client";

import { recordPublicEvent } from "@/lib/public-events";
import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { submitContact } from "@/app/contact-actions";
import { CurrencySelector, useCurrency } from "./currency-context";
import { BUDGET_OPTIONS } from "@/lib/region";

const PROJECT_TYPES = [
  "Website Development",
  "SaaS Platform",
  "Custom Business Software",
  "ERP / CRM",
  "POS System",
  "Mobile Application",
  "E-commerce",
  "UI/UX Design",
  "AI and Automation",
  "Digital Marketing",
  "Other",
  "Not sure yet",
];

export default function InquiryForm({
  mode = "project",
  job,
  services = [],
  context = "",
}: {
  mode?: "project" | "support" | "application";
  job?: string;
  context?: string;
  services?: string[];
}) {
  const { currency, countryName } = useCurrency();
  const submitting = React.useRef(false);
  const [status, setStatus] = useState<"idle" | "sending" | "saved" | "error">(
    "idle",
  );
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);

  const isCareer = mode === "application";
  const isSupport = mode === "support";
  const isProject = mode === "project";

  const availableProjectTypes = Array.from(
    new Set([...PROJECT_TYPES, ...services]),
  );
  const budgetOptions = BUDGET_OPTIONS[currency] || BUDGET_OPTIONS.USD;

  function toggleType(typeName: string) {
    setSelectedTypes((prev) =>
      prev.includes(typeName)
        ? prev.filter((t) => t !== typeName)
        : [...prev, typeName],
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current || status === "saved") return;
    submitting.current = true;

    const formData = new FormData(e.currentTarget);
    const getVal = (k: string) => String(formData.get(k) || "").trim();

    setStatus("sending");
    setErrorMessage("");

    const contextLines = [
      ["Company", "company"],
      ["Country", "country"],
      ["Currency Preference", "currencyPref"],
      ["Timeline", "timeline"],
      ["Subject", "subject"],
      ["Priority", "priority"],
      ["Portfolio / LinkedIn", "portfolio"],
    ]
      .filter(([, key]) => key === "currencyPref" || Boolean(getVal(key)))
      .map(([label, key]) =>
        key === "currencyPref"
          ? `${label}: ${currency}`
          : `${label}: ${getVal(key)}`,
      )
      .join("\n");

    const serviceLabel = isCareer
      ? `Application · ${job}`
      : isSupport
        ? `Support · ${getVal("category")}`
        : selectedTypes.join(", ") || "Not sure yet";

    try {
      const { error } = await submitContact({
        name: getVal("name"),
        email: getVal("email"),
        phone: getVal("phone"),
        service: serviceLabel,
        budget: getVal("budget"),
        message: [contextLines, getVal("message")].filter(Boolean).join("\n\n"),
        honeypot: getVal("company_website"),
      });

      if (error) {
        setErrorMessage(error.message);
        submitting.current = false;
        setStatus("error");
      } else {
        setStatus("saved");
        if (isProject) recordPublicEvent("inquiry_accepted");
      }
    } catch {
      submitting.current = false;
      setErrorMessage(
        "A network error occurred. Please check your connection and try again.",
      );
      setStatus("error");
    }
  }

  if (status === "saved") {
    return (
      <div
        role="status"
        className="rounded-2xl border border-[#bfe0da] bg-[#EAF5F3] p-7 sm:p-9"
      >
        <div className="flex items-center gap-3 text-[#007068]">
          <CheckCircle2 size={26} />
          <h2 className="text-2xl font-semibold text-[#101B1D]">
            {isCareer
              ? "Application received"
              : isSupport
                ? "Support request logged"
                : "Project inquiry received"}
          </h2>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-[#52696B] sm:text-base">
          {isCareer
            ? "Thank you for applying. Your details have been saved for the PROLX hiring team to review."
            : isSupport
              ? "Your support request has been recorded for our technical and client care team."
              : "Your inquiry has been saved for the PROLX engineering and product team to review. We typically respond with next-step discovery questions or schedule options."}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-4">
          {isProject && (
            <Link href="/book-consultation" className="action">
              Book a Free 30-Min Discovery Call
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              setSelectedTypes([]);
              submitting.current = false;
              setStatus("idle");
            }}
            className="text-link"
          >
            Submit another request
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-[#DFE8E7] bg-white p-6 sm:p-8 shadow-sm space-y-6"
    >
      {/* Honeypot field for bot filtering */}
      <div aria-hidden className="hidden">
        <label>
          Leave this field blank
          <input
            type="text"
            name="company_website"
            tabIndex={-1}
            autoComplete="off"
          />
        </label>
      </div>

      {/* Required Personal / Business Fields */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="field">
          <span>
            Full name <span className="text-[#ED333E]">*</span>
          </span>
          <input
            name="name"
            required
            maxLength={160}
            autoComplete="name"
            placeholder="Your full name"
          />
        </label>
        <label className="field">
          <span>
            {isProject ? "Email address" : "Email address"}{" "}
            <span className="text-[#ED333E]">*</span>
          </span>
          <input
            name="email"
            required
            type="email"
            autoComplete="email"
            maxLength={254}
            placeholder="you@company.com"
          />
        </label>
      </div>

      {isProject && (
        <details>
          <summary className="cursor-pointer py-4 font-semibold">
            Add project details
          </summary>
          {/* Multi-select Project / Service Type */}
          <div>
            <span className="block text-[13px] font-semibold text-[#101B1D]">
              Project or service type
            </span>
            <p className="mt-0.5 text-xs text-[#52696B]">
              Select one or more areas that match what you&apos;re building.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {availableProjectTypes.map((typeName) => {
                const selected = selectedTypes.includes(typeName);
                return (
                  <button
                    key={typeName}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleType(typeName)}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
                      selected
                        ? "border-[#007068] bg-[#007068] text-white shadow-2xs"
                        : "border-[#DFE8E7] bg-[#F5F8F8] text-[#101B1D] hover:border-[#9dc0bc] hover:bg-white"
                    }`}
                  >
                    {typeName}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Details */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="field">
              <span>Company name (optional)</span>
              <input
                name="company"
                autoComplete="organization"
                placeholder="Company or startup"
              />
            </label>
            <label className="field">
              <span>WhatsApp / phone (optional)</span>
              <input
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="+92 3XX XXXXXXX"
              />
            </label>
            <label className="field">
              <span>Country (optional)</span>
              <input
                name="country"
                autoComplete="country-name"
                defaultValue={
                  countryName !== "International" ? countryName : ""
                }
                placeholder="e.g. Pakistan, UK, UAE"
              />
            </label>
          </div>

          {/* Regional Budget & Timeline */}
          <div className="rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#101B1D]">
                Budget &amp; Timeline (Optional · Currency: {currency})
              </span>
              <CurrencySelector compact />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="field">
                <span>Estimated budget ({currency})</span>
                <select name="budget" defaultValue="Not sure yet">
                  {budgetOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Expected timeline (optional)</span>
                <select name="timeline" defaultValue="">
                  <option value="">Flexible / To be discussed</option>
                  <option value="Within 2–4 weeks">Within 2–4 weeks</option>
                  <option value="1–2 months">1–2 months</option>
                  <option value="2–4 months">2–4 months</option>
                  <option value="Long-term / Ongoing">
                    Long-term / Ongoing partnership
                  </option>
                </select>
              </label>
            </div>
          </div>
        </details>
      )}

      {isSupport && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="field">
              <span>Category</span>
              <select name="category">
                {[
                  "Account access",
                  "Certificate verification",
                  "Billing and invoices",
                  "Technical support",
                  "Other",
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Priority</span>
              <select name="priority" defaultValue="Normal">
                {["Low", "Normal", "High", "Urgent"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>
              Subject <span className="text-[#ED333E]">*</span>
            </span>
            <input
              name="subject"
              required
              maxLength={180}
              placeholder="Brief summary of the issue"
            />
          </label>
        </>
      )}

      {isCareer && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="field">
            <span>Phone / WhatsApp (optional)</span>
            <input
              name="phone"
              type="tel"
              autoComplete="tel"
              placeholder="+92 3XX XXXXXXX"
            />
          </label>
          <label className="field">
            <span>Portfolio or LinkedIn URL (optional)</span>
            <input type="url" name="portfolio" placeholder="https://" />
          </label>
        </div>
      )}

      <label className="field">
        <span>
          {isCareer
            ? "Why are you interested in this role?"
            : isSupport
              ? "Describe the issue"
              : "What do you need?"}{" "}
          <span className="text-[#ED333E]">*</span>
        </span>
        <textarea
          required
          minLength={10}
          maxLength={8000}
          name="message"
          defaultValue={context}
          placeholder={
            isCareer
              ? "Share relevant experience, projects, or skills you bring..."
              : isSupport
                ? "Include account email, certificate ID, or invoice reference if applicable..."
                : "We manage deliveries in spreadsheets and need one place to track them."
          }
        />
      </label>

      {status === "error" && (
        <p className="form-error" role="alert">
          {errorMessage ||
            "We couldn't save your request. Your details are preserved—please review and try again."}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <button
          type="submit"
          className="action"
          disabled={status === "sending"}
        >
          {status === "sending" ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Sending…
            </>
          ) : (
            <>
              <Send size={15} />
              {isCareer
                ? "Submit Application"
                : isSupport
                  ? "Send Support Request"
                  : "Send Project Inquiry"}
            </>
          )}
        </button>

        {isProject && (
          <span className="text-xs text-[#52696B]">
            Initial consultation and proposal scoping are free.
          </span>
        )}
      </div>
    </form>
  );
}
