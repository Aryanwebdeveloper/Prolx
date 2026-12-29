"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { submitCareerApplicationAction } from "@/app/recruitment-actions";
import { COUNTRY_DIAL_CODES } from "@/lib/prolx-os/recruitment";
import {
  getPublicFormFields,
  validateApplicationAnswers,
  type ApplicationFieldDef,
  type ApplicationFormConfig,
} from "@/lib/prolx-os/application-form";

type Props = {
  jobId: string;
  jobTitle: string;
  department?: string | null;
  workplace?: string | null;
  type?: string | null;
  formConfig: ApplicationFormConfig;
  formVersion: number;
  isOpen?: boolean;
  closedReason?: string | null;
  previewMode?: boolean;
};

function generateClientIdempotencyKey(jobId: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `app:${jobId}:${rand}`;
}

export default function DynamicApplicationForm({
  jobId,
  jobTitle,
  department,
  workplace,
  type,
  formConfig,
  formVersion,
  isOpen = true,
  closedReason = null,
  previewMode = false,
}: Props) {
  const submitting = useRef(false);
  const [activeConfig, setActiveConfig] = useState<ApplicationFormConfig>(formConfig);
  const [activeVersion, setActiveVersion] = useState<number>(formVersion);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateClientIdempotencyKey(jobId)
  );
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [fileErrors, setFileErrors] = useState<Record<string, string>>({});
  const [countryCode, setCountryCode] = useState<string>("+92");
  const [honeypot, setHoneypot] = useState<string>("");
  const [status, setStatus] = useState<"idle" | "sending" | "saved" | "error">("idle");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>("");
  const [versionNotice, setVersionNotice] = useState<string>("");
  const [receiptCode, setReceiptCode] = useState<string>("");
  const [notice, setNotice] = useState<string>("");

  // In preview mode, always reflect the live builder prop immediately
  const effectiveConfig = previewMode ? formConfig : activeConfig;
  const visibleFields = useMemo(
    () => getPublicFormFields(effectiveConfig),
    [effectiveConfig]
  );

  const roleSummary = useMemo(
    () => [jobTitle, type, department, workplace].filter(Boolean).join(" · "),
    [jobTitle, type, department, workplace]
  );

  if (!previewMode && !isOpen) {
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

  function setFieldValue(fieldId: string, val: unknown) {
    setValues((prev) => ({ ...prev, [fieldId]: val }));
    setFieldErrors((prev) => {
      if (!prev[fieldId]) return prev;
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  }

  function handleFileChange(field: ApplicationFieldDef, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setFileErrors((prev) => ({ ...prev, [field.id]: "" }));
    if (!file) {
      setFiles((prev) => ({ ...prev, [field.id]: null }));
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setFileErrors((prev) => ({ ...prev, [field.id]: "Please upload a PDF file (.pdf)." }));
      setFiles((prev) => ({ ...prev, [field.id]: null }));
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileErrors((prev) => ({ ...prev, [field.id]: "File size must be 5 MB or smaller." }));
      setFiles((prev) => ({ ...prev, [field.id]: null }));
      e.target.value = "";
      return;
    }
    setFiles((prev) => ({ ...prev, [field.id]: file }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[field.id];
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (previewMode) return;
    if (submitting.current || status === "saved") return;

    // Client-side pre-validation using the exact shared allowlisted validator
    const fileMetaPreview: Record<string, { filename: string; path: string; mime: string; size: number } | null> = {};
    for (const f of visibleFields) {
      if (f.type === "file") {
        const picked = files[f.id];
        fileMetaPreview[f.id] = picked
          ? { filename: picked.name, path: "pending", mime: "application/pdf", size: picked.size }
          : null;
      }
    }

    // Build allowlisted payload containing ONLY visible fields
    const cleanAnswers: Record<string, unknown> = {};
    for (const f of visibleFields) {
      if (f.type !== "file" && values[f.id] !== undefined) {
        cleanAnswers[f.id] = values[f.id];
      }
    }

    const clientCheck = validateApplicationAnswers(effectiveConfig, cleanAnswers, {
      countryCode,
      fileMetaByFieldId: fileMetaPreview,
    });
    if (!clientCheck.ok) {
      setFieldErrors(clientCheck.fieldErrors);
      setFormError(clientCheck.formError || "Please review the highlighted fields below.");
      setStatus("error");
      return;
    }

    submitting.current = true;
    setStatus("sending");
    setFormError("");
    setFieldErrors({});
    setVersionNotice("");
    setNotice("");

    const formData = new FormData();
    formData.set("jobId", jobId);
    formData.set("idempotencyKey", idempotencyKey);
    formData.set("expectedFormVersion", String(activeVersion));
    formData.set("countryCode", countryCode);
    formData.set("company_website", honeypot);
    formData.set("answersJson", JSON.stringify(cleanAnswers));

    // Attach uploaded PDFs keyed by field ID
    for (const f of visibleFields) {
      if (f.type === "file" && files[f.id]) {
        formData.set(`file_${f.id}`, files[f.id] as File);
      }
    }

    try {
      const result = await submitCareerApplicationAction(formData);
      if (!result.ok) {
        submitting.current = false;
        if (result.code === "FORM_VERSION_CHANGED" && result.latestFormConfig) {
          setActiveConfig(result.latestFormConfig);
          if (result.latestFormVersion) setActiveVersion(result.latestFormVersion);
          setVersionNotice(
            "This job's application form was updated while you were filling it out. Your compatible answers have been preserved—please review any new or changed fields and click Submit Application again."
          );
          setStatus("idle");
          return;
        }
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        setFormError(result.error || "Unable to submit your application right now.");
        setStatus("error");
        return;
      }

      setReceiptCode(result.receiptCode || "");
      setNotice(result.notice || "");
      setStatus("saved");
    } catch {
      submitting.current = false;
      setFormError(
        "A network interruption occurred. Your answers are preserved—click Retry to safely reconcile or resend your application."
      );
      setStatus("error");
    }
  }

  if (!previewMode && status === "saved") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-[#bfe0da] bg-[#EAF5F3] p-6 sm:p-8"
      >
        <div className="flex items-center gap-3 text-[#007068]">
          <CheckCircle2 size={26} />
          <h3 className="text-2xl font-semibold text-[#101B1D]">Application received</h3>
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
        {notice && <p className="mt-3 text-xs text-[#52696B]">{notice}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link href="/careers" className="action">
            Explore other openings
          </Link>
          <button
            type="button"
            onClick={() => {
              setIdempotencyKey(generateClientIdempotencyKey(jobId));
              setValues({});
              setFiles({});
              setReceiptCode("");
              setNotice("");
              submitting.current = false;
              setStatus("idle");
            }}
            className="text-link"
          >
            Submit another application
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-[#DFE8E7] bg-white p-5 sm:p-8 shadow-sm space-y-5"
      noValidate
    >
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="expectedFormVersion" value={activeVersion} />

      {previewMode && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
          Preview mode — this is exactly how applicants see the form. Submissions are disabled here.
        </div>
      )}

      {versionNotice && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-700" />
          <span>{versionNotice}</span>
        </div>
      )}

      {/* Honeypot spam protection */}
      <div aria-hidden="true" className="hidden">
        <label>
          Leave this field blank
          <input
            type="text"
            name="company_website"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </label>
      </div>

      <div className="rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] px-4 py-3 text-xs text-[#52696B]">
        Applying for: <strong className="text-[#101B1D]">{roleSummary}</strong>
      </div>

      {visibleFields.length === 0 ? (
        <p className="text-sm text-[#52696B]">No fields are currently enabled on this application form.</p>
      ) : (
        <div className="space-y-4">
          {visibleFields.map((field) => {
            const isReq = field.state === "required";
            const err = fieldErrors[field.id] || fileErrors[field.id];
            const val = values[field.id];

            return (
              <div key={field.id} className="field" data-field-id={field.id} data-field-key={field.key}>
                {field.type !== "checkbox" && (
                  <label htmlFor={`app-field-${field.id}`} className="block text-sm font-medium text-[#101B1D]">
                    {field.label}{" "}
                    {isReq ? (
                      <span className="text-[#ED333E]" aria-label="required">*</span>
                    ) : (
                      <span className="text-xs font-normal text-[#52696B]">(optional)</span>
                    )}
                  </label>
                )}

                {field.type === "phone" ? (
                  <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-2 mt-1">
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
                      id={`app-field-${field.id}`}
                      name={field.id}
                      type="tel"
                      inputMode="tel"
                      required={isReq}
                      value={String(val ?? "")}
                      onChange={(e) => setFieldValue(field.id, e.target.value)}
                      placeholder={field.placeholder || (countryCode === "+92" ? "03XX XXXXXXX" : "Phone number")}
                      style={{ width: "100%", minWidth: 0 }}
                      className="min-h-[44px]"
                    />
                  </div>
                ) : field.type === "paragraph" ? (
                  <textarea
                    id={`app-field-${field.id}`}
                    name={field.id}
                    required={isReq}
                    rows={4}
                    maxLength={field.maxLength || 6000}
                    value={String(val ?? "")}
                    onChange={(e) => setFieldValue(field.id, e.target.value)}
                    placeholder={field.placeholder || ""}
                    className="mt-1 w-full"
                  />
                ) : field.type === "dropdown" ? (
                  <select
                    id={`app-field-${field.id}`}
                    name={field.id}
                    required={isReq}
                    value={String(val ?? "")}
                    onChange={(e) => setFieldValue(field.id, e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#DFE8E7] bg-white px-3 text-sm text-[#101B1D]"
                  >
                    <option value="">Select an option…</option>
                    {(field.choices || []).map((c) => (
                      <option key={c.id} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                ) : field.type === "radio" ? (
                  <fieldset className="mt-1.5 space-y-2">
                    <legend className="sr-only">{field.label}</legend>
                    <div className="flex flex-wrap gap-2">
                      {(field.choices || []).map((c) => {
                        const checked = val === c.value;
                        return (
                          <label
                            key={c.id}
                            className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm transition-colors ${
                              checked
                                ? "border-[#007068] bg-[#EAF5F3] font-semibold text-[#007068]"
                                : "border-[#DFE8E7] bg-white text-[#101B1D] hover:border-[#9dc0bc]"
                            }`}
                          >
                            <input
                              type="radio"
                              name={field.id}
                              value={c.value}
                              checked={checked}
                              onChange={() => setFieldValue(field.id, c.value)}
                            />
                            <span>{c.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ) : field.type === "multi_select" ? (
                  <fieldset className="mt-1.5">
                    <legend className="sr-only">{field.label}</legend>
                    <div className="flex flex-wrap gap-2">
                      {(field.choices || []).map((c) => {
                        const selected = Array.isArray(val) && val.includes(c.value);
                        return (
                          <label
                            key={c.id}
                            className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm transition-colors ${
                              selected
                                ? "border-[#007068] bg-[#EAF5F3] font-semibold text-[#007068]"
                                : "border-[#DFE8E7] bg-white text-[#101B1D] hover:border-[#9dc0bc]"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => {
                                const prevArr = Array.isArray(val) ? (val as string[]) : [];
                                const next = selected
                                  ? prevArr.filter((x) => x !== c.value)
                                  : [...prevArr, c.value];
                                setFieldValue(field.id, next);
                              }}
                            />
                            <span>{c.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ) : field.type === "checkbox" ? (
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[#101B1D]">
                    <input
                      id={`app-field-${field.id}`}
                      type="checkbox"
                      checked={val === true}
                      onChange={(e) => setFieldValue(field.id, e.target.checked)}
                    />
                    <span>
                      {field.label}{" "}
                      {isReq && <span className="text-[#ED333E]">*</span>}
                    </span>
                  </label>
                ) : field.type === "file" ? (
                  <div className="mt-1 flex items-center gap-2">
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#9dc0bc] bg-[#F5F8F8] px-3.5 text-xs font-medium text-[#101B1D] hover:border-[#007068] hover:bg-[#EAF5F3]">
                      <FileUp size={15} className="text-[#007068]" />
                      <span>{files[field.id]?.name || "Choose PDF file"}</span>
                      <input
                        id={`app-field-${field.id}`}
                        type="file"
                        name={`file_${field.id}`}
                        accept="application/pdf,.pdf"
                        onChange={(e) => handleFileChange(field, e)}
                        className="sr-only"
                      />
                    </label>
                    {files[field.id] && (
                      <button
                        type="button"
                        aria-label={`Remove ${field.label}`}
                        onClick={() => setFiles((p) => ({ ...p, [field.id]: null }))}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DFE8E7] text-[#52696B] hover:text-[#ED333E]"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                ) : (
                  <input
                    id={`app-field-${field.id}`}
                    name={field.id}
                    type={
                      field.type === "email"
                        ? "email"
                        : field.type === "number"
                          ? "number"
                          : field.type === "date"
                            ? "date"
                            : field.type === "url"
                              ? "url"
                              : "text"
                    }
                    required={isReq}
                    min={field.type === "number" ? field.min : undefined}
                    max={field.type === "number" ? field.max : undefined}
                    maxLength={field.maxLength}
                    value={String(val ?? "")}
                    onChange={(e) => setFieldValue(field.id, e.target.value)}
                    placeholder={field.placeholder || ""}
                    className="mt-1 min-h-[44px] w-full"
                  />
                )}

                {field.hint && (
                  <span className="mt-1 block text-[11px] text-[#52696B]">{field.hint}</span>
                )}
                {err && (
                  <span role="alert" className="mt-1 block text-xs font-medium text-[#b42318]">
                    {err}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Privacy notice kept strictly separate from configurable questions */}
      <div className="flex items-start gap-2 rounded-xl border border-[#DFE8E7] bg-[#F8FAFA] px-3.5 py-2.5 text-xs text-[#52696B]">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#007068]" />
        <span>
          <strong>Privacy note:</strong> Your application answers and any uploaded files are stored privately for authorized PROLX hiring reviewers only and are never published publicly.
        </span>
      </div>

      {!previewMode && status === "error" && formError && (
        <div
          role="alert"
          className="rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] px-4 py-3 text-sm text-[#9b1c1c] flex flex-wrap items-center justify-between gap-3"
        >
          <span>{formError}</span>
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
          disabled={previewMode || status === "sending"}
        >
          {status === "sending" ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Submitting…
            </>
          ) : (
            <>
              <Send size={15} />
              {previewMode ? "Submit Application (Disabled in Preview)" : "Submit Application"}
            </>
          )}
        </button>
        <span className="text-xs text-[#52696B]">No account required.</span>
      </div>
    </form>
  );
}
