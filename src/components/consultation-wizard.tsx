"use client";

import { recordPublicEvent } from "@/lib/public-events";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import {
  COMMON_TIMEZONES,
  dateLabel,
  meetingTypes,
  slots,
} from "@/lib/consultation";
import { submitConsultation } from "@/app/book-consultation/actions";
import { BUDGET_OPTIONS } from "@/lib/region";
import { CurrencySelector, useCurrency } from "./currency-context";

const STEP_LABELS = ["Meeting and time", "Your details", "Review and submit"];

export default function ConsultationWizard({
  dates,
  bookedSlots = [],
  initialTopic,
}: {
  dates: string[];
  bookedSlots?: string[];
  initialTopic?: string;
}) {
  const isAcademyDemo = initialTopic === "academy";
  const { currency } = useCurrency();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const sending = React.useRef(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [timezone, setTimezone] = useState("Asia/Karachi");

  const [form, setForm] = useState({
    type: meetingTypes[0].id,
    date: dates[0] || "",
    time:
      slots.find((s) => !bookedSlots.includes(`${dates[0] || ""}__${s}`)) ||
      slots[0],
    name: "",
    email: "",
    company: "",
    projectDesc: "",
    budget: "Not sure yet",
    timeline: "",
    honeypot: "",
  });

  useEffect(() => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) setTimezone(detected);
    } catch {
      // Ignore fallback
    }
  }, []);

  const setField = (key: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const isSlotBooked = (date: string, time: string) =>
    bookedSlots.includes(`${date}__${time}`);

  function localSlot(slot: string) {
    if (!slot || !form.date) return "";
    const hour =
      (Number(slot.split(":")[0]) % 12) + (slot.includes("PM") ? 12 : 0);
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(
      new Date(
        form.date +
          "T" +
          String(hour).padStart(2, "0") +
          slot.slice(slot.indexOf(":"), slot.indexOf(":") + 3) +
          ":00+05:00",
      ),
    );
  }
  const meeting =
    meetingTypes.find((t) => t.id === form.type) || meetingTypes[0];
  const budgetChoices = BUDGET_OPTIONS[currency] || BUDGET_OPTIONS.USD;

  async function handleNext(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");

    if (step === 0 && (!form.time || isSlotBooked(form.date, form.time))) {
      setErrorMsg("That slot is already reserved. Please select an open time.");
      return;
    }

    if (step < STEP_LABELS.length - 1) {
      setStep((s) => s + 1);
      return;
    }

    if (sending.current) return;
    sending.current = true;
    setBusy(true);

    try {
      const { error } = await submitConsultation({
        ...form,
        timezone,
        topic: initialTopic,
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setDone(true);
        recordPublicEvent("booking_requested");
      }
    } catch {
      setErrorMsg(
        "A network error occurred while submitting your request. Please try again.",
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div
        role="status"
        className="rounded-3xl border border-[#bfe0da] bg-[#EAF5F3] p-8 sm:p-10 max-w-3xl"
      >
        <div className="flex items-center gap-3 text-[#007068]">
          <CheckCircle2 size={28} />
          <h2 className="text-2xl font-semibold text-[#101B1D] sm:text-3xl">
            Consultation request received.
          </h2>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#101B1D] sm:text-base">
          Your request for a <strong>{meeting.label}</strong> (
          {meeting.duration}) on <strong>{dateLabel(form.date)}</strong> at{" "}
          <strong>{form.time} PKT</strong> (Asia/Karachi) has been recorded.
        </p>

        <div className="mt-5 rounded-xl border border-[#DFE8E7] bg-white p-4 text-xs leading-relaxed text-[#52696B]">
          <strong className="text-[#101B1D]">What happens next:</strong> This
          submission records a meeting request—not an automated calendar
          confirmation yet. Our team reviews schedule availability and follows
          up via <strong>{form.email}</strong> to confirm your meeting link. No
          payment card or deposit is required.
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link href="/" className="action">
            Return Home
          </Link>
          <Link href="/portfolio" className="text-link">
            Explore Our Work
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="inquiry-grid">
      <form
        onSubmit={handleNext}
        className="rounded-2xl border border-[#DFE8E7] bg-white p-6 sm:p-8 shadow-sm space-y-6"
      >
        {isAcademyDemo && (
          <div className="rounded-xl border border-[#bfe0da] bg-[#EAF5F3] px-4 py-2.5 text-xs font-medium text-[#004C48]">
            PROLX Academy · Free Demo &amp; Batch Consultation
          </div>
        )}
        <div aria-hidden className="hidden">
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={form.honeypot}
            onChange={(e) => setField("honeypot", e.target.value)}
          />
        </div>

        {/* Step Progress Indicator */}
        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-semibold uppercase tracking-wider text-[#007068]">
              Step {step + 1} of {STEP_LABELS.length}
            </span>
            <span className="text-[#52696B]">{STEP_LABELS[step]}</span>
          </div>
          <div className="mt-2.5 grid grid-cols-6 gap-1.5">
            {STEP_LABELS.map((label, idx) => (
              <div
                key={label}
                className={`h-1.5 rounded-full transition-colors ${
                  idx <= step ? "bg-[#007068]" : "bg-[#DFE8E7]"
                }`}
              />
            ))}
          </div>
        </div>

        <h2
          className="text-2xl font-semibold text-[#101B1D]"
          aria-live="polite"
        >
          {STEP_LABELS[step]}
        </h2>

        {/* Step 1: Meeting Type */}
        {step === 0 && (
          <fieldset className="space-y-3">
            <legend className="sr-only">Choose meeting type</legend>
            {meetingTypes.map((t) => (
              <label
                key={t.id}
                className="choice flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="meetingType"
                    value={t.id}
                    checked={form.type === t.id}
                    onChange={() => setField("type", t.id)}
                  />
                  <span>
                    <strong className="text-sm font-semibold text-[#101B1D]">
                      {t.label} · {t.duration}
                    </strong>
                    <small>{t.about}</small>
                  </span>
                </div>
                <span className="shrink-0 rounded-full border border-[#bfe0da] bg-[#EAF5F3] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#007068]">
                  {t.costLabel}
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {/* Step 2: Select Date */}
        {step === 0 && (
          <div className="space-y-4">
            <p className="text-sm text-[#52696B]">
              Select a weekday for your session. All base times are scheduled in
              Pakistan Standard Time (Asia/Karachi, UTC+5).
            </p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {dates.slice(0, 12).map((d) => {
                const active = form.date === d;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        date: d,
                        time:
                          slots.find((slot) => !isSlotBooked(d, slot)) || "",
                      }))
                    }
                    className={`rounded-xl border p-3 text-left text-xs transition-all ${
                      active
                        ? "border-[#007068] bg-[#EAF5F3] font-semibold text-[#004C48] shadow-2xs"
                        : "border-[#DFE8E7] bg-white text-[#101B1D] hover:border-[#9dc0bc]"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Calendar size={13} className="text-[#007068]" />
                      {dateLabel(d)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 3: Select Available Time + Timezone */}
        {step === 0 && (
          <div className="space-y-5">
            <div className="rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-4">
              <label className="field">
                <span className="inline-flex items-center gap-1.5">
                  <Globe size={14} className="text-[#007068]" />
                  Your local timezone (for coordination)
                </span>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {!COMMON_TIMEZONES.some((tz) => tz.value === timezone) && (
                    <option value={timezone}>{timezone} (Detected)</option>
                  )}
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <p className="mb-2.5 text-xs font-semibold text-[#52696B]">
                Times in {timezone} for {dateLabel(form.date)} in Pakistan
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {slots.map((slot) => {
                  const taken = isSlotBooked(form.date, slot);
                  const active = form.time === slot && !taken;
                  return (
                    <button
                      key={localSlot(slot)}
                      type="button"
                      disabled={taken}
                      aria-pressed={active}
                      onClick={() => setField("time", slot)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-semibold transition-all ${
                        taken
                          ? "cursor-not-allowed border-[#DFE8E7] bg-[#F5F8F8] text-[#9FB5B7] line-through"
                          : active
                            ? "border-[#007068] bg-[#007068] text-white shadow-xs"
                            : "border-[#DFE8E7] bg-white text-[#101B1D] hover:border-[#007068]"
                      }`}
                    >
                      <Clock size={13} />
                      {slot}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Step 4: Contact Details */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="field">
                <span>
                  Full name <span className="text-[#ED333E]">*</span>
                </span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setField("name", e.target.value)}
                  placeholder="Your full name"
                  autoComplete="name"
                />
              </label>
              <label className="field">
                <span>
                  Email address <span className="text-[#ED333E]">*</span>
                </span>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setField("email", e.target.value)}
                  placeholder="you@company.com"
                  autoComplete="email"
                />
              </label>
            </div>
            <label className="field">
              <span>Company or organization (optional)</span>
              <input
                value={form.company}
                onChange={(e) => setField("company", e.target.value)}
                placeholder="Company name"
                autoComplete="organization"
              />
            </label>
          </div>
        )}

        {/* Step 5: Project or Questions */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-3">
              <span className="text-xs font-medium text-[#52696B]">
                Budget estimate currency:
              </span>
              <CurrencySelector compact />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="field">
                <span>Estimated budget ({currency})</span>
                <select
                  value={form.budget}
                  onChange={(e) => setField("budget", e.target.value)}
                >
                  {budgetChoices.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Expected timeline (optional)</span>
                <input
                  value={form.timeline}
                  onChange={(e) => setField("timeline", e.target.value)}
                  placeholder="e.g. 4–8 weeks, Q1 launch"
                />
              </label>
            </div>

            <label className="field">
              <span>
                Describe your project or questions{" "}
                <span className="text-[#ED333E]">*</span>
              </span>
              <textarea
                required
                minLength={10}
                maxLength={8000}
                value={form.projectDesc}
                onChange={(e) => setField("projectDesc", e.target.value)}
                placeholder="Share what you're building, key challenges, or topics you want us to prepare for..."
              />
            </label>
          </div>
        )}

        {/* Step 6: Review & Confirm */}
        {step === 2 && (
          <div className="space-y-4">
            <dl className="facts rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] px-4">
              {[
                [
                  "Session",
                  `${meeting.label} (${meeting.duration} · ${meeting.costLabel})`,
                ],
                [
                  "Requested Slot",
                  `${dateLabel(form.date)} at ${form.time} PKT`,
                ],
                ["Your local time", localSlot(form.time) + " · " + timezone],
                ["Contact", `${form.name} (${form.email})`],
                ["Company", form.company],
                ["Estimated Budget", form.budget],
                ["Timeline", form.timeline],
                ["Project Notes", form.projectDesc],
              ]
                .filter(([, v]) => Boolean(v))
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
            <p className="text-xs leading-relaxed text-[#52696B]">
              Submitting sends a consultation request to the PROLX team. No
              payment card is required, and cancellations or reschedules can be
              requested anytime by email or WhatsApp.
            </p>
          </div>
        )}

        {errorMsg && (
          <p className="form-error" role="alert">
            {errorMsg}
          </p>
        )}

        {/* Wizard Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#DFE8E7] pt-5">
          {step > 0 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setStep((s) => s - 1)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#52696B] hover:text-[#101B1D]"
            >
              <ArrowLeft size={15} />
              Back
            </button>
          ) : (
            <span className="text-xs text-[#52696B]">
              No payment card required
            </span>
          )}

          <button type="submit" disabled={busy} className="action">
            {busy ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Submitting request…
              </>
            ) : step < STEP_LABELS.length - 1 ? (
              <>
                Continue
                <ArrowRight size={15} />
              </>
            ) : (
              "Confirm Consultation Request"
            )}
          </button>
        </div>
      </form>

      {/* Right Summary Sidebar */}
      <aside className="space-y-4">
        <div className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6">
          <div className="flex items-center justify-between">
            <span className="kicker">Selected Session</span>
            <span className="rounded-full bg-[#EAF5F3] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#007068]">
              {meeting.costLabel}
            </span>
          </div>
          <h3 className="mt-3 text-xl font-semibold text-[#101B1D]">
            {meeting.label}
          </h3>
          <p className="mt-1 text-xs font-medium text-[#007068]">
            {meeting.duration}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[#52696B]">
            {meeting.about}
          </p>

          <div className="mt-5 space-y-2 border-t border-[#DFE8E7] pt-4 text-xs text-[#52696B]">
            <div className="flex items-center justify-between">
              <span>Date</span>
              <span className="font-semibold text-[#101B1D]">
                {form.date ? dateLabel(form.date) : "Select date"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Time (PKT)</span>
              <span className="font-semibold text-[#101B1D]">{form.time}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Timezone</span>
              <span className="font-medium text-[#101B1D]">{timezone}</span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#DFE8E7] bg-white p-5 text-xs leading-relaxed text-[#52696B]">
          <div className="flex items-center gap-2 font-semibold text-[#101B1D]">
            <ShieldCheck size={15} className="text-[#007068]" />
            Honest Scheduling Policy
          </div>
          <p className="mt-1.5">
            Submitted times reserve your requested slot in our queue while our
            engineering team confirms calendar availability and shares the
            meeting link via email.
          </p>
        </div>
      </aside>
    </div>
  );
}
