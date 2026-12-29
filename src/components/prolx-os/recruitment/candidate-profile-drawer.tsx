"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Mail,
  MessageCircle,
  Send,
  Star,
  UserCheck,
  X,
} from "lucide-react";
import {
  getCandidateProfileAction,
  logWhatsAppLinkOpenedAction,
  scheduleInterviewAction,
  sendCandidateEmailAction,
  updateApplicationStageAction,
  updateInterviewStatusAction,
} from "@/app/recruitment-actions";
import {
  buildWhatsAppUrl,
  defaultWhatsAppMessage,
  EMAIL_TEMPLATES,
  nextContextualStage,
  RECRUITMENT_STAGES,
  stageLabel,
  type EmailTemplateKey,
} from "@/lib/prolx-os/recruitment";
import type { Workspace } from "@/lib/prolx-os/workspaces";
import { LiveInterviewScorecard, type ScorecardRecord } from "./live-interview-scorecard";

type Props = {
  orgId: string;
  workspace: Workspace;
  applicationId: string;
  currentUserId: string;
  currentUserName: string;
  timezone: string;
  interviewers: Array<{ id: string; name: string; email: string }>;
  canManage: boolean;
  initialSubTab?: "overview" | "interview" | "notes" | "history";
  onBack: () => void;
  onChanged: () => void;
};

export function CandidateProfileView({
  orgId,
  workspace,
  applicationId,
  currentUserId,
  currentUserName,
  timezone,
  interviewers,
  canManage,
  initialSubTab = "overview",
  onBack,
  onChanged,
}: Props) {
  const [subTab, setSubTab] = useState<"overview" | "interview" | "notes" | "history">(initialSubTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [stageBusy, setStageBusy] = useState(false);
  const [stageFeedback, setStageFeedback] = useState<string>("");

  // Modals: Email composer, WhatsApp modal, Schedule interview modal
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailTemplate, setEmailTemplate] = useState<EmailTemplateKey>("shortlist");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailApproved, setEmailApproved] = useState(false);
  const [emailSending, setEmailSending] = useState(false);
  const [emailResult, setEmailResult] = useState<{ status?: string; error?: string; mailtoUrl?: string } | null>(null);

  const [showWaModal, setShowWaModal] = useState(false);
  const [waMessage, setWaMessage] = useState("");

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [schedDate, setSchedDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [schedTime, setSchedTime] = useState("11:00");
  const [schedDuration, setSchedDuration] = useState(30);
  const [schedTimezone, setSchedTimezone] = useState(timezone || "Asia/Karachi");
  const [schedInterviewer, setSchedInterviewer] = useState(currentUserId);
  const [schedRound, setSchedRound] = useState(1);
  const [schedRoundLabel, setSchedRoundLabel] = useState("Round 1 · Intro");
  const [schedMode, setSchedMode] = useState<"in_person" | "video" | "phone">("video");
  const [schedLocation, setSchedLocation] = useState("");
  const [schedNotes, setSchedNotes] = useState("");
  const [schedBusy, setSchedBusy] = useState(false);
  const [schedError, setSchedError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await getCandidateProfileAction(orgId, workspace, applicationId);
    if (res.error || !res.data) {
      setError(res.error || "Unable to load candidate profile.");
    } else {
      setProfile(res.data);
    }
    setLoading(false);
  }, [orgId, workspace, applicationId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="rounded-2xl border bg-card p-10 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
        <Loader2 size={16} className="animate-spin" /> Loading candidate profile…
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 space-y-3">
        <p className="text-sm font-medium text-red-700">{error || "Candidate not found."}</p>
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#008C83] hover:underline">
          <ArrowLeft size={14} /> Back to Applications
        </button>
      </div>
    );
  }

  const app = profile.application;
  const job = profile.job;
  const interviews: any[] = profile.interviews || [];
  const scorecards: ScorecardRecord[] = profile.scorecards || [];
  const communications: any[] = profile.communications || [];
  const events: any[] = profile.events || [];
  const latestInterview = interviews[0] ?? null;

  const formattedInterviewSummary = latestInterview
    ? `${new Intl.DateTimeFormat("en-GB", {
        timeZone: latestInterview.timezone || "Asia/Karachi",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(latestInterview.scheduled_start))} (${latestInterview.timezone || "Asia/Karachi"}) · ${latestInterview.mode}${
        latestInterview.location_or_link ? ` · ${latestInterview.location_or_link}` : ""
      }`
    : null;

  const displayName = app.candidate_name || app.receipt_code || `Applicant ${app.id.slice(0, 8)}`;
  const hasEmail = Boolean(app.candidate_email);
  const nextAction = nextContextualStage(app.stage);
  const waNumber = app.phone_e164 || app.phone_raw || null;
  const waPrefBlocked = app.communication_preference === "email" || app.whatsapp_opt_in === false;

  async function handleStageChange(nextStage: string) {
    if (["hired", "rejected", "offer"].includes(nextStage)) {
      if (!confirm(`Confirm moving ${app.candidate_name} to "${stageLabel(nextStage)}"? No email will be sent automatically.`)) {
        return;
      }
    }
    setStageBusy(true);
    setStageFeedback("");
    const res = await updateApplicationStageAction(orgId, workspace, app.id, nextStage);
    setStageBusy(false);
    if (!res.ok) {
      setStageFeedback(res.error || "Unable to update stage.");
    } else {
      setStageFeedback(`Stage updated to ${stageLabel(nextStage)}. No automated candidate message was sent.`);
      await load();
      onChanged();
    }
  }

  function openEmailComposer(key: EmailTemplateKey = "shortlist") {
    const tpl = EMAIL_TEMPLATES[key];
    setEmailTemplate(key);
    setEmailSubject(tpl.subject(app.job_title));
    setEmailBody(tpl.body(app.candidate_name, app.job_title, currentUserName, formattedInterviewSummary || undefined));
    setEmailApproved(false);
    setEmailResult(null);
    setShowEmailModal(true);
  }

  function openWhatsAppModal() {
    setWaMessage(
      defaultWhatsAppMessage({
        candidateName: app.candidate_name,
        roleTitle: app.job_title,
        senderName: currentUserName,
        interviewDetails: formattedInterviewSummary,
      })
    );
    setShowWaModal(true);
  }

  async function handleSendEmail() {
    setEmailSending(true);
    const res = await sendCandidateEmailAction(orgId, workspace, {
      applicationId: app.id,
      interviewId: latestInterview?.id ?? null,
      templateKey: emailTemplate,
      recipient: app.candidate_email,
      subject: emailSubject,
      body: emailBody,
      humanApproved: emailApproved,
    });
    setEmailSending(false);
    setEmailResult({
      status: res.status,
      error: res.error,
      mailtoUrl: res.mailtoUrl,
    });
    await load();
  }

  async function handleScheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSchedBusy(true);
    setSchedError("");
    // Convert Asia/Karachi (+05:00) or selected date+time to ISO string
    const offset = schedTimezone === "Asia/Karachi" ? "+05:00" : "Z";
    const startIso = new Date(`${schedDate}T${schedTime}:00${offset}`).toISOString();
    const res = await scheduleInterviewAction(orgId, workspace, {
      applicationId: app.id,
      interviewerId: schedInterviewer,
      scheduledStartIso: startIso,
      durationMinutes: schedDuration,
      timezone: schedTimezone,
      roundNumber: schedRound,
      roundLabel: schedRoundLabel,
      mode: schedMode,
      locationOrLink: schedLocation,
      notes: schedNotes,
    });
    setSchedBusy(false);
    if (!res.ok) {
      setSchedError(res.error || "Unable to schedule interview.");
      return;
    }
    setShowScheduleModal(false);
    await load();
    onChanged();
  }

  const waLink = waNumber ? buildWhatsAppUrl(waNumber, waMessage) : null;

  return (
    <div className="space-y-4">
      {/* Back + Pinned Header */}
      <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold hover:bg-muted"
          >
            <ArrowLeft size={14} /> Back to Applications (filters preserved)
          </button>
          <span className="font-mono text-xs text-muted-foreground">
            Ref: {app.receipt_code || app.id.slice(0, 8)}
          </span>
        </div>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight">{displayName}</h2>
              <span className="rounded-full bg-[#EAF5F3] px-2.5 py-0.5 text-xs font-semibold text-[#007068]">
                {stageLabel(app.stage)}
              </span>
              {app.rating != null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-700">
                  <Star size={12} fill="currentColor" /> {app.rating}/{app.rating_max}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {app.job_title}
              {app.job_department ? ` · ${app.job_department}` : ""} · Applied{" "}
              {new Intl.DateTimeFormat("en-GB", {
                timeZone: timezone,
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(app.submitted_at || app.created_at))}
            </p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span>Email: <strong className="text-foreground">{app.candidate_email || "Not provided"}</strong></span>
              {waNumber && <span>WhatsApp/Phone: <strong className="text-foreground">{waNumber}</strong></span>}
              <span>Preference: <strong className="text-foreground capitalize">{app.communication_preference || "either"}</strong></span>
            </div>
          </div>

          {/* Pinned Actions */}
          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              {app.stage !== "shortlisted" && (
                <button
                  type="button"
                  disabled={stageBusy}
                  onClick={() => handleStageChange("shortlisted")}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#008C83] px-3.5 text-xs font-semibold text-white hover:bg-[#00756E]"
                >
                  <UserCheck size={14} /> Shortlist
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowScheduleModal(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#008C83] px-3 text-xs font-semibold text-[#008C83] hover:bg-[#EAF5F3]"
              >
                <Calendar size={14} /> Schedule interview
              </button>
              {nextAction && nextAction.stage !== "shortlisted" && (
                <button
                  type="button"
                  disabled={stageBusy}
                  onClick={() => handleStageChange(nextAction.stage)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold hover:bg-muted"
                >
                  {nextAction.label}
                </button>
              )}
              {hasEmail ? (
                <button
                  type="button"
                  onClick={() => openEmailComposer(latestInterview ? "invitation" : "shortlist")}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold hover:bg-muted"
                >
                  <Mail size={14} /> Email
                </button>
              ) : (
                <span className="text-[11px] text-muted-foreground px-1">No email provided</span>
              )}
              {waNumber && !waPrefBlocked ? (
                <button
                  type="button"
                  onClick={openWhatsAppModal}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <MessageCircle size={14} /> Open WhatsApp
                </button>
              ) : (
                <span className="text-[11px] text-muted-foreground px-1">
                  {waPrefBlocked ? "Email preferred" : "No WhatsApp — use Email"}
                </span>
              )}
              <select
                aria-label="Change stage"
                value={app.stage}
                disabled={stageBusy}
                onChange={(e) => handleStageChange(e.target.value)}
                className="min-h-[40px] rounded-lg border bg-background px-2.5 text-xs font-medium"
              >
                {RECRUITMENT_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {stageLabel(st)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {stageFeedback && (
          <p role="status" className="rounded-lg bg-[#EAF5F3] px-3 py-2 text-xs text-[#007068] font-medium">
            {stageFeedback}
          </p>
        )}

        {/* Sub-tabs: Overview, Interview, Notes, History */}
        <div className="flex flex-wrap gap-1 border-t pt-3">
          {(
            [
              ["overview", "Overview"],
              ["interview", `Interview (${interviews.length})`],
              ["notes", `Notes (${scorecards.length})`],
              ["history", `History (${events.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                subTab === id
                  ? "bg-[#008C83] text-white"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* OVERVIEW TAB */}
      {subTab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border bg-card p-5 space-y-4 lg:col-span-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Application answers</h3>
                {app.form_version && (
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Form rev. {app.form_version}
                  </span>
                )}
              </div>
              {Array.isArray(app.answers_snapshot) && app.answers_snapshot.length > 0 ? (
                <dl className="mt-3 divide-y rounded-xl border bg-muted/15">
                  {app.answers_snapshot.map((ans: any, idx: number) => (
                    <div key={`${ans.id || idx}`} className="p-3.5 space-y-1">
                      <dt className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
                        <span>{ans.label}</span>
                        {ans.required ? (
                          <span className="rounded bg-[#EAF5F3] px-1.5 py-0.5 text-[10px] font-semibold text-[#007068]">
                            Required
                          </span>
                        ) : (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            Optional
                          </span>
                        )}
                      </dt>
                      <dd className="whitespace-pre-line text-sm text-foreground">
                        {ans.answered ? (
                          ans.displayValue || String(ans.value ?? "")
                        ) : (
                          <span className="italic text-muted-foreground">Unanswered (optional question)</span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">
                  {app.motivation || app.cv_notes || "No written motivation provided."}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-3 border-t pt-4">
              {app.portfolio_url && (
                <a
                  href={app.portfolio_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold text-[#008C83] hover:bg-muted"
                >
                  <ExternalLink size={14} /> Open Portfolio / LinkedIn
                </a>
              )}
              {profile.cvSignedUrl ? (
                <a
                  href={profile.cvSignedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#101B1D] px-3.5 text-xs font-semibold text-white hover:bg-[#1e3134]"
                >
                  <FileText size={14} /> View Private CV ({app.cv_filename || "PDF"})
                </a>
              ) : (
                <span className="inline-flex min-h-[40px] items-center rounded-lg border bg-muted/40 px-3 text-xs text-muted-foreground">
                  No CV PDF attached
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold">Scheduled Interviews</h3>
            {interviews.length === 0 ? (
              <p className="text-xs text-muted-foreground">No interviews scheduled yet.</p>
            ) : (
              <div className="space-y-2.5">
                {interviews.map((iv) => (
                  <div key={iv.id} className="rounded-lg border bg-muted/20 p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{iv.round_label}</span>
                      <span className="rounded-full bg-background border px-2 py-0.5 text-[10px] uppercase font-semibold">
                        {iv.status}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      {new Intl.DateTimeFormat("en-GB", {
                        timeZone: iv.timezone || "Asia/Karachi",
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(iv.scheduled_start))}{" "}
                      ({iv.timezone || "Asia/Karachi"})
                    </p>
                    {iv.location_or_link && <p className="truncate text-[#008C83]">{iv.location_or_link}</p>}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setSubTab("interview")}
                        className="rounded-md bg-[#008C83] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Open Scorecard
                      </button>
                      {canManage && iv.status === "scheduled" && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await updateInterviewStatusAction(orgId, workspace, iv.id, "completed");
                              load();
                            }}
                            className="rounded-md border px-2 py-1 text-[11px] hover:bg-muted"
                          >
                            Completed
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await updateInterviewStatusAction(orgId, workspace, iv.id, "missed");
                              load();
                            }}
                            className="rounded-md border px-2 py-1 text-[11px] hover:bg-muted"
                          >
                            Missed
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* LIVE INTERVIEW SCORECARD TAB */}
      {subTab === "interview" && (
        <LiveInterviewScorecard
          orgId={orgId}
          workspace={workspace}
          applicationId={app.id}
          interviewId={latestInterview?.id ?? null}
          candidateName={app.candidate_name}
          candidateMotivation={app.motivation || app.cv_notes}
          jobTitle={app.job_title}
          jobDepartment={app.job_department}
          jobResponsibilities={job?.responsibilities || job?.requirements || null}
          jobRatingScaleMax={(job?.rating_scale_max === 6 ? 6 : 5) as 5 | 6}
          jobCustomCriteria={job?.scorecard_criteria}
          currentUserId={currentUserId}
          existingScorecards={scorecards}
          onReloadRequest={load}
        />
      )}

      {/* NOTES TAB */}
      {subTab === "notes" && (
        <div className="rounded-xl border bg-card p-5 space-y-3">
          <h3 className="text-sm font-semibold">Private Reviewer Scorecards &amp; Notes</h3>
          {scorecards.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No scorecards saved yet. Open the Interview tab to record live interview notes.
            </p>
          ) : (
            scorecards.map((sc) => (
              <div key={sc.id} className="rounded-xl border bg-muted/20 p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    Round {sc.round_number} · {sc.status}
                  </span>
                  <span className="font-mono font-bold text-[#008C83]">
                    {sc.score_value != null ? `${sc.score_value}/${sc.score_max}` : "Unrated"}
                  </span>
                </div>
                {sc.recommendation && <p><strong>Recommendation:</strong> {sc.recommendation}</p>}
                {sc.strengths && <p><strong>Strengths:</strong> {sc.strengths}</p>}
                {sc.skill_gaps && <p><strong>Gaps:</strong> {sc.skill_gaps}</p>}
                {sc.private_notes && <p className="whitespace-pre-line"><strong>Private notes:</strong> {sc.private_notes}</p>}
              </div>
            ))
          )}
        </div>
      )}

      {/* HISTORY TAB */}
      {subTab === "history" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold">Audit Timeline</h3>
            {events.length === 0 ? (
              <p className="text-xs text-muted-foreground">No events recorded yet.</p>
            ) : (
              <ol className="space-y-2.5 text-xs">
                {events.map((ev) => (
                  <li key={ev.id} className="rounded-lg border bg-muted/20 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{ev.summary}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {new Intl.DateTimeFormat("en-GB", {
                          timeZone: timezone,
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(ev.created_at))}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold">Communications Log (Email &amp; WhatsApp)</h3>
            {communications.length === 0 ? (
              <p className="text-xs text-muted-foreground">No outbound messages logged yet.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {communications.map((c) => (
                  <div key={c.id} className="rounded-lg border bg-muted/20 p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold capitalize">
                        {c.channel} · {c.template_key}
                      </span>
                      <span className="rounded-full border bg-background px-2 py-0.5 text-[10px] font-semibold">
                        {c.status}
                      </span>
                    </div>
                    {c.subject && <p className="font-medium">{c.subject}</p>}
                    {c.error_detail && <p className="text-red-600">{c.error_detail}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* EMAIL COMPOSER MODAL */}
      {showEmailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl border bg-card p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Email Candidate</h3>
              <button type="button" onClick={() => setShowEmailModal(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Recipient: <strong>{app.candidate_email}</strong> · Private notes and scores are never included.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Template</span>
              <select
                value={emailTemplate}
                onChange={(e) => {
                  const key = e.target.value as EmailTemplateKey;
                  setEmailTemplate(key);
                  const tpl = EMAIL_TEMPLATES[key];
                  setEmailSubject(tpl.subject(app.job_title));
                  setEmailBody(
                    tpl.body(app.candidate_name, app.job_title, currentUserName, formattedInterviewSummary || undefined)
                  );
                  setEmailApproved(false);
                }}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              >
                {Object.entries(EMAIL_TEMPLATES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Subject</span>
              <input
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Message body</span>
              <textarea
                rows={7}
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
            </label>
            {["offer", "rejection"].includes(emailTemplate) && (
              <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <input
                  type="checkbox"
                  checked={emailApproved}
                  onChange={(e) => setEmailApproved(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I confirm I have reviewed this consequential {emailTemplate} message and approve sending it to {app.candidate_name}.
                </span>
              </label>
            )}
            {emailResult && (
              <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-2">
                <p className="font-semibold">Status: {emailResult.status}</p>
                {emailResult.error && <p className="text-red-600">{emailResult.error}</p>}
                {emailResult.mailtoUrl && emailResult.status !== "accepted" && (
                  <a
                    href={emailResult.mailtoUrl}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#008C83] underline"
                  >
                    Open in local mail app (mailto fallback) ↗
                  </a>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEmailModal(false)}
                className="min-h-[40px] rounded-lg border px-4 text-xs font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                disabled={emailSending || (["offer", "rejection"].includes(emailTemplate) && !emailApproved)}
                onClick={handleSendEmail}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#008C83] px-4 text-xs font-semibold text-white hover:bg-[#00756E] disabled:opacity-50"
              >
                {emailSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                Send Email
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WHATSAPP COMPOSE MODAL */}
      {showWaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border bg-card p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Open WhatsApp</h3>
              <button type="button" onClick={() => setShowWaModal(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Normalized recipient: <strong>{waNumber}</strong> · Messages are never sent automatically; clicking below opens WhatsApp with your editable draft and records &ldquo;link opened&rdquo;.
            </p>
            <textarea
              rows={4}
              value={waMessage}
              onChange={(e) => setWaMessage(e.target.value)}
              className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowWaModal(false)} className="min-h-[40px] rounded-lg border px-4 text-xs font-semibold">
                Cancel
              </button>
              {waLink && (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={async () => {
                    await logWhatsAppLinkOpenedAction(orgId, workspace, {
                      applicationId: app.id,
                      interviewId: latestInterview?.id ?? null,
                      recipientPhone: waNumber || "",
                      message: waMessage,
                    });
                    setShowWaModal(false);
                    load();
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle size={14} /> Open WhatsApp ↗
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SCHEDULE INTERVIEW MODAL */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleScheduleSubmit} className="w-full max-w-lg rounded-2xl border bg-card p-5 shadow-xl space-y-3.5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Schedule Interview</h3>
              <button type="button" onClick={() => setShowScheduleModal(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs font-semibold">Date</span>
                <input type="date" required value={schedDate} onChange={(e) => setSchedDate(e.target.value)} className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold">Start time</span>
                <input type="time" required value={schedTime} onChange={(e) => setSchedTime(e.target.value)} className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold">Timezone</span>
                <select value={schedTimezone} onChange={(e) => setSchedTimezone(e.target.value)} className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs">
                  <option value="Asia/Karachi">Asia/Karachi (PKT)</option>
                  <option value="UTC">UTC</option>
                  <option value="Europe/London">Europe/London</option>
                  <option value="Asia/Dubai">Asia/Dubai</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold">Duration (min)</span>
                <input type="number" min={10} max={240} value={schedDuration} onChange={(e) => setSchedDuration(Number(e.target.value))} className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold">Interviewer</span>
                <select value={schedInterviewer} onChange={(e) => setSchedInterviewer(e.target.value)} className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs">
                  {interviewers.map((iv) => (
                    <option key={iv.id} value={iv.id}>
                      {iv.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold">Round</span>
                <input type="text" value={schedRoundLabel} onChange={(e) => setSchedRoundLabel(e.target.value)} className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold">Format</span>
                <select value={schedMode} onChange={(e) => setSchedMode(e.target.value as any)} className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs">
                  <option value="video">Video call</option>
                  <option value="in_person">In-person</option>
                  <option value="phone">Phone</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold">Round #</span>
                <input type="number" min={1} max={10} value={schedRound} onChange={(e) => setSchedRound(Number(e.target.value))} className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Location or meeting link</span>
              <input type="text" value={schedLocation} onChange={(e) => setSchedLocation(e.target.value)} placeholder="Google Meet URL or office address" className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Internal scheduling notes</span>
              <textarea rows={2} value={schedNotes} onChange={(e) => setSchedNotes(e.target.value)} className="w-full rounded-lg border bg-background px-3 py-2 text-xs" />
            </label>
            {schedError && <p role="alert" className="text-xs text-red-600">{schedError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowScheduleModal(false)} className="min-h-[40px] rounded-lg border px-4 text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={schedBusy} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#008C83] px-4 text-xs font-semibold text-white hover:bg-[#00756E]">
                {schedBusy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                Save Schedule
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
