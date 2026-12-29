"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  Briefcase,
  Calendar,
  CheckCircle2,
  Copy,
  ExternalLink,
  LayoutGrid,
  List,
  MessageCircle,
  PlusCircle,
  RefreshCw,
  Search,
  Star,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import {
  reconcileLegacyApplicationAction,
  saveVacancyAction,
  updateApplicationStageAction,
} from "@/app/recruitment-actions";
import {
  ACTIVE_PIPELINE_STAGES,
  buildRecruitmentPath,
  buildWhatsAppUrl,
  defaultWhatsAppMessage,
  RECRUITMENT_STAGES,
  stageLabel,
  type RecruitmentTab,
} from "@/lib/prolx-os/recruitment";
import type { Workspace, WorkspaceGrant } from "@/lib/prolx-os/workspaces";
import { CandidateProfileView } from "./candidate-profile-drawer";
import { RecruitmentCharts, type RecruitmentChartsData } from "./recruitment-charts";
import { JobFormEditor, type EditableJobRecord } from "./job-form-builder";

export type RecruitmentBundle = {
  organizationName: string;
  timezone: string;
  isExecutive: boolean;
  canManage: boolean;
  currentUserName: string;
  currentUserId: string;
  kpis: {
    totalApplications: number;
    newApplications: number;
    activeJobs: number;
    shortlisted: number;
    todayInterviews: number;
    hired: number;
    needsMatchingCount: number;
    unlinkedCount: number;
  };
  jobs: any[];
  applications: any[];
  totalFiltered: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  interviews: any[];
  interviewers: Array<{ id: string; name: string; email: string }>;
  charts: RecruitmentChartsData;
  needsMatching: Array<{
    kind: "unlinked_application" | "contact_only";
    applicationId: string | null;
    contactId: string | null;
    candidateName: string;
    candidateEmail: string;
    phone: string | null;
    serviceLabel: string | null;
    submittedAt: string;
    suggestedJobId: string | null;
    suggestedJobTitle: string | null;
    matchReason: string;
    ambiguous: boolean;
  }>;
};

type Props = {
  grant: WorkspaceGrant;
  workspace: Workspace;
  bundle: RecruitmentBundle;
  initialTab: RecruitmentTab;
  initialFilters: {
    job?: string;
    stage?: string;
    type?: string;
    q?: string;
    reviewer?: string;
    rating?: string;
    range?: string;
    page?: number;
    app?: string;
  };
};

export function RecruitmentWorkspace({
  grant,
  workspace,
  bundle,
  initialTab,
  initialFilters,
}: Props) {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<"list" | "board">("list");
  const [searchInput, setSearchInput] = useState(initialFilters.q || "");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string>("");

  // Shared V5.1 Job + Application Form Editor state
  const [showVacancyForm, setShowVacancyForm] = useState(false);
  const [editorInitialTab, setEditorInitialTab] = useState<"details" | "form" | "preview" | "applications">("details");
  const [editingJobRecord, setEditingJobRecord] = useState<EditableJobRecord | null>(null);

  function openJobEditor(job: any | null, tab: "details" | "form" | "preview" | "applications" = "details") {
    if (!job) {
      setEditingJobRecord(null);
    } else {
      setEditingJobRecord({
        id: job.id,
        title: job.title || "",
        type: job.type || "Full-time",
        department: job.department || "",
        location: job.location || "",
        compensation_type: job.compensation_type || "negotiable",
        workplace_type: job.workplace_type || "on_site",
        description: job.description || "",
        responsibilities: job.responsibilities || "",
        requirements: Array.isArray(job.requirements) ? job.requirements.join("\n") : (job.requirements || ""),
        application_deadline: job.application_deadline ? String(job.application_deadline).slice(0, 10) : "",
        status: job.status || "Open",
        rating_scale_max: job.rating_scale_max === 6 ? 6 : 5,
        application_form_config: job.application_form_config ?? null,
        application_form_version: job.application_form_version ?? 1,
        application_count: job.application_count ?? 0,
      });
    }
    setEditorInitialTab(tab);
    setShowVacancyForm(true);
    if (initialTab !== "jobs") navigate({ tab: "jobs" });
  }

  // Needs matching selections
  const [matchTargets, setMatchTargets] = useState<Record<string, string>>({});
  const [matchReasons, setMatchReasons] = useState<Record<string, string>>({});

  // Auto-refresh on window focus so new applications appear without manual reload
  useEffect(() => {
    const onFocus = () => router.refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [router]);

  const navigate = (
    overrides: Partial<Omit<typeof initialFilters, "app">> & {
      tab?: RecruitmentTab;
      app?: string | null;
    }
  ) => {
    const next = {
      tab: overrides.tab ?? initialTab,
      job: overrides.job !== undefined ? overrides.job : initialFilters.job,
      stage: overrides.stage !== undefined ? overrides.stage : initialFilters.stage,
      type: overrides.type !== undefined ? overrides.type : initialFilters.type,
      q: overrides.q !== undefined ? overrides.q : initialFilters.q,
      reviewer: overrides.reviewer !== undefined ? overrides.reviewer : initialFilters.reviewer,
      rating: overrides.rating !== undefined ? overrides.rating : initialFilters.rating,
      range: overrides.range !== undefined ? overrides.range : initialFilters.range,
      page: overrides.page !== undefined ? overrides.page : 1,
      app: overrides.app !== undefined ? overrides.app : null,
    };
    router.push(buildRecruitmentPath(grant, next));
  };

  // If a candidate profile is selected, show the full CandidateProfileView while preserving filters!
  if (initialFilters.app) {
    return (
      <CandidateProfileView
        orgId={grant.organization_id}
        workspace={workspace}
        applicationId={initialFilters.app}
        currentUserId={bundle.currentUserId}
        currentUserName={bundle.currentUserName}
        timezone={bundle.timezone}
        interviewers={bundle.interviewers}
        canManage={bundle.canManage}
        initialSubTab={initialTab === "interviews" ? "interview" : "overview"}
        onBack={() => navigate({ app: null })}
        onChanged={() => router.refresh()}
      />
    );
  }

  const tabs: Array<{ id: RecruitmentTab; label: string; badge?: number }> = [
    { id: "overview", label: "Overview" },
    { id: "jobs", label: "Jobs & internships", badge: bundle.jobs.length },
    { id: "applications", label: "Applications", badge: bundle.kpis.totalApplications },
    { id: "interviews", label: "Interviews", badge: bundle.kpis.todayInterviews },
    ...(bundle.isExecutive
      ? [{ id: "needs_matching" as const, label: "Needs matching", badge: bundle.kpis.needsMatchingCount }]
      : []),
  ];

  async function handleQuickShortlist(appId: string) {
    setBusyId(appId);
    const res = await updateApplicationStageAction(grant.organization_id, workspace, appId, "shortlisted");
    setBusyId(null);
    if (res.ok) {
      setToast("Candidate shortlisted.");
      router.refresh();
    } else {
      setToast(res.error || "Unable to shortlist.");
    }
  }

  async function handleSaveJobEditor(payload: {
    job: EditableJobRecord;
    formConfig: any;
    formTouched: boolean;
    expectedFormVersion: number | null;
  }) {
    const res = await saveVacancyAction(grant.organization_id, workspace, {
      id: payload.job.id,
      title: payload.job.title,
      type: payload.job.type,
      department: payload.job.department,
      location: payload.job.location,
      compensation_type: payload.job.compensation_type,
      workplace_type: payload.job.workplace_type,
      description: payload.job.description,
      responsibilities: payload.job.responsibilities,
      requirements: payload.job.requirements,
      application_deadline: payload.job.application_deadline
        ? new Date(`${payload.job.application_deadline}T23:59:59+05:00`).toISOString()
        : null,
      status: payload.job.status,
      rating_scale_max: payload.job.rating_scale_max,
      application_form_config: payload.formConfig,
      formTouched: payload.formTouched,
      expectedFormVersion: payload.expectedFormVersion,
    });
    if (!res.ok) {
      return { ok: false, error: res.error || "Failed to save vacancy.", stale: (res as any).stale };
    }
    setShowVacancyForm(false);
    setEditingJobRecord(null);
    setToast(payload.job.id ? "Vacancy & application form saved." : "New vacancy created.");
    router.refresh();
    return { ok: true };
  }

  async function handleQuickStatus(job: any, status: "Open" | "Paused" | "Closed" | "Archived") {
    setBusyId(job.id);
    const res = await saveVacancyAction(grant.organization_id, workspace, {
      id: job.id,
      title: job.title,
      type: job.type || "Full-time",
      department: job.department || "Engineering",
      location: job.location || "Abbottabad",
      compensation_type: job.compensation_type || "negotiable",
      workplace_type: job.workplace_type || "on_site",
      description: job.description || "",
      responsibilities: job.responsibilities || "",
      requirements: Array.isArray(job.requirements) ? job.requirements.join("\n") : (job.requirements || ""),
      application_deadline: job.application_deadline || null,
      status,
      rating_scale_max: job.rating_scale_max === 6 ? 6 : 5,
    });
    setBusyId(null);
    if (res.ok) {
      setToast(`"${job.title}" marked ${status}.`);
      router.refresh();
    }
  }

  async function handleReconcile(item: RecruitmentBundle["needsMatching"][number], key: string) {
    const targetJobId = matchTargets[key] || item.suggestedJobId || "";
    const reason = (matchReasons[key] || item.matchReason || "Verified owner match").trim();
    if (!targetJobId) {
      setToast("Select a target vacancy before confirming recovery.");
      return;
    }
    setBusyId(key);
    const res = await reconcileLegacyApplicationAction(grant.organization_id, workspace, {
      targetJobId,
      reason,
      applicationId: item.applicationId,
      contactId: item.contactId,
    });
    setBusyId(null);
    if (res.ok) {
      setToast("Legacy record reconciled safely (audit logged, zero duplicates).");
      router.refresh();
    } else {
      setToast(res.error || "Reconciliation failed.");
    }
  }

  return (
    <div className="space-y-5">
      {/* Header + Tabs */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Recruitment &amp; Hiring</h1>
          <p className="text-sm text-muted-foreground">
            {bundle.organizationName} · Manage openings, applicants, live interview scorecards, and outreach.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border bg-card px-3 text-xs font-semibold hover:bg-muted"
          >
            <RefreshCw size={13} /> Refresh
          </button>
          {bundle.canManage && (
            <button
              type="button"
              onClick={() => openJobEditor(null, "details")}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#008C83] px-3.5 text-xs font-semibold text-white hover:bg-[#00756E]"
            >
              <PlusCircle size={14} /> Add job
            </button>
          )}
        </div>
      </div>

      {/* Horizontal scrollable tab strip on mobile, clean row on desktop */}
      <nav aria-label="Recruitment sections" className="flex gap-1.5 overflow-x-auto rounded-xl border bg-card p-1.5 shadow-xs">
        {tabs.map((t) => {
          const active = initialTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => navigate({ tab: t.id, page: 1 })}
              className={`inline-flex shrink-0 min-h-[38px] items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-[#008C83] text-white shadow-xs"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    active ? "bg-white/20 text-white" : "bg-muted text-foreground"
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {toast && (
        <div role="status" className="flex items-center justify-between rounded-xl border border-[#bfe0da] bg-[#EAF5F3] px-4 py-2.5 text-xs font-medium text-[#007068]">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast("")} className="underline ml-4">Dismiss</button>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {initialTab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <button
              type="button"
              onClick={() => navigate({ tab: "applications", stage: "new", job: "all" })}
              className="rounded-xl border bg-card p-4 text-left shadow-xs hover:border-[#008C83] transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>New applications</span>
                <UserPlus size={15} className="text-[#008C83]" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{bundle.kpis.newApplications}</p>
            </button>

            <button
              type="button"
              onClick={() => navigate({ tab: "jobs" })}
              className="rounded-xl border bg-card p-4 text-left shadow-xs hover:border-[#008C83] transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Active jobs</span>
                <Briefcase size={15} className="text-[#008C83]" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{bundle.kpis.activeJobs}</p>
            </button>

            <button
              type="button"
              onClick={() => navigate({ tab: "applications", stage: "shortlisted", job: "all" })}
              className="rounded-xl border bg-card p-4 text-left shadow-xs hover:border-[#008C83] transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Shortlisted</span>
                <UserCheck size={15} className="text-teal-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{bundle.kpis.shortlisted}</p>
            </button>

            <button
              type="button"
              onClick={() => navigate({ tab: "interviews" })}
              className="rounded-xl border bg-card p-4 text-left shadow-xs hover:border-[#008C83] transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Today&apos;s interviews</span>
                <Calendar size={15} className="text-sky-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{bundle.kpis.todayInterviews}</p>
            </button>

            <button
              type="button"
              onClick={() => navigate({ tab: "applications", stage: "hired", job: "all" })}
              className="rounded-xl border bg-card p-4 text-left shadow-xs hover:border-[#008C83] transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Hired</span>
                <CheckCircle2 size={15} className="text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{bundle.kpis.hired}</p>
            </button>
          </div>

          {bundle.isExecutive && bundle.kpis.needsMatchingCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <AlertTriangle size={16} className="shrink-0 text-amber-600" />
                <span>
                  <strong>{bundle.kpis.needsMatchingCount}</strong> legacy application record(s) need manual job matching.
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate({ tab: "needs_matching" })}
                className="rounded-lg bg-amber-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-800"
              >
                Review Needs matching
              </button>
            </div>
          )}

          <RecruitmentCharts
            charts={bundle.charts}
            range={initialFilters.range || "30d"}
            timezone={bundle.timezone}
            onRangeChange={(range) => navigate({ tab: "overview", range })}
            onFilterByJob={(jobId) => navigate({ tab: "applications", job: jobId, stage: "all" })}
            onFilterByStage={(stage) => navigate({ tab: "applications", stage, job: "all" })}
          />
        </div>
      )}

      {/* TAB 2: JOBS & INTERNSHIPS */}
      {initialTab === "jobs" && (
        <div className="space-y-4">
          {showVacancyForm && bundle.canManage && (
            <JobFormEditor
              key={`${editingJobRecord?.id || "new"}-${editorInitialTab}`}
              initialJob={editingJobRecord}
              initialTab={editorInitialTab}
              otherJobs={bundle.jobs.map((j) => ({
                id: j.id,
                title: j.title,
                application_form_config: j.application_form_config ?? null,
              }))}
              onSave={handleSaveJobEditor}
              onCancel={() => {
                setShowVacancyForm(false);
                setEditingJobRecord(null);
              }}
              onViewApplications={(jobId) => {
                setShowVacancyForm(false);
                navigate({ tab: "applications", job: jobId, stage: "all" });
              }}
            />
          )}

          <div className="grid gap-3">
            {bundle.jobs.map((job) => (
              <article key={job.id} className="rounded-xl border bg-card p-4 shadow-xs flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold">{job.title}</h3>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      job.status === "Open"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : job.status === "Paused"
                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                          : "bg-muted text-muted-foreground"
                    }`}>
                      {job.status}
                    </span>
                    <span className="rounded-full bg-[#EAF5F3] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#007068]">
                      {job.application_count} {job.application_count === 1 ? "application" : "applications"}
                    </span>
                    {job.new_count > 0 && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-700">
                        {job.new_count} new
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[job.type, job.department, job.location, job.compensation_type].filter(Boolean).join(" · ")}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate({ tab: "applications", job: job.id, stage: "all" })}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#008C83] px-3 text-xs font-semibold text-white hover:bg-[#00756E]"
                  >
                    <Users size={13} /> View applications ({job.application_count})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/careers/${job.id}`;
                      navigator.clipboard?.writeText(url);
                      setCopiedId(job.id);
                      setTimeout(() => setCopiedId(null), 2000);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium hover:bg-muted"
                  >
                    <Copy size={13} /> {copiedId === job.id ? "Copied" : "Copy link"}
                  </button>
                  <Link
                    href={`/careers/${job.id}`}
                    target="_blank"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium hover:bg-muted"
                  >
                    <ExternalLink size={13} /> Preview
                  </Link>
                  {bundle.canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => openJobEditor(job, "details")}
                        className="min-h-[38px] rounded-lg border px-2.5 text-xs font-medium hover:bg-muted"
                      >
                        Edit job
                      </button>
                      <button
                        type="button"
                        onClick={() => openJobEditor(job, "form")}
                        className="min-h-[38px] rounded-lg border border-[#008C83]/40 bg-[#EAF5F3] px-2.5 text-xs font-semibold text-[#007068] hover:bg-[#d8eee9]"
                      >
                        Edit application form
                      </button>
                      <button
                        type="button"
                        onClick={() => openJobEditor(job, "preview")}
                        className="min-h-[38px] rounded-lg border px-2.5 text-xs font-medium hover:bg-muted"
                      >
                        Preview form
                      </button>
                      {job.status === "Open" ? (
                        <button type="button" onClick={() => handleQuickStatus(job, "Closed")} className="min-h-[38px] rounded-lg border px-2.5 text-xs font-medium hover:bg-muted">
                          Close
                        </button>
                      ) : job.status !== "Archived" ? (
                        <button type="button" onClick={() => handleQuickStatus(job, "Open")} className="min-h-[38px] rounded-lg border px-2.5 text-xs font-medium hover:bg-muted">
                          Reopen
                        </button>
                      ) : null}
                      {job.status !== "Archived" && (
                        <button type="button" onClick={() => handleQuickStatus(job, "Archived")} className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs text-muted-foreground hover:bg-muted">
                          <Archive size={13} /> Archive
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: APPLICATIONS */}
      {initialTab === "applications" && (
        <div className="space-y-4">
          {/* Server-side Search & Filters */}
          <div className="rounded-xl border bg-card p-3.5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  navigate({ tab: "applications", q: searchInput, page: 1 });
                }}
                className="flex flex-1 min-w-[200px] items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search name, email, phone, receipt…"
                    className="w-full min-h-[40px] rounded-lg border bg-background pl-8 pr-3 text-xs"
                  />
                </div>
                <button type="submit" className="min-h-[40px] rounded-lg bg-[#008C83] px-3 text-xs font-semibold text-white">
                  Search
                </button>
              </form>

              <div className="flex items-center gap-1 rounded-lg border p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  aria-pressed={viewMode === "list"}
                  className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium ${viewMode === "list" ? "bg-muted font-semibold" : ""}`}
                >
                  <List size={13} /> List
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("board")}
                  aria-pressed={viewMode === "board"}
                  className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium ${viewMode === "board" ? "bg-muted font-semibold" : ""}`}
                >
                  <LayoutGrid size={13} /> Board
                </button>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <select
                aria-label="Filter by job"
                value={initialFilters.job || "all"}
                onChange={(e) => navigate({ tab: "applications", job: e.target.value, page: 1 })}
                className="min-h-[38px] rounded-lg border bg-background px-2.5 text-xs"
              >
                <option value="all">All jobs ({bundle.kpis.totalApplications})</option>
                {bundle.jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} ({j.application_count}) [{j.status}]
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by stage"
                value={initialFilters.stage || "all"}
                onChange={(e) => navigate({ tab: "applications", stage: e.target.value, page: 1 })}
                className="min-h-[38px] rounded-lg border bg-background px-2.5 text-xs"
              >
                <option value="all">All stages</option>
                {RECRUITMENT_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {stageLabel(st)}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by role type"
                value={initialFilters.type || "all"}
                onChange={(e) => navigate({ tab: "applications", type: e.target.value, page: 1 })}
                className="min-h-[38px] rounded-lg border bg-background px-2.5 text-xs"
              >
                <option value="all">All types (Jobs &amp; Internships)</option>
                <option value="Internship">Internship</option>
                <option value="Full-time">Full-time</option>
                <option value="Part-time">Part-time</option>
                <option value="Contract">Contract</option>
              </select>

              <select
                aria-label="Filter by reviewer"
                value={initialFilters.reviewer || "all"}
                onChange={(e) => navigate({ tab: "applications", reviewer: e.target.value, page: 1 })}
                className="min-h-[38px] rounded-lg border bg-background px-2.5 text-xs"
              >
                <option value="all">All reviewers</option>
                {bundle.interviewers.map((iv) => (
                  <option key={iv.id} value={iv.id}>
                    {iv.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by minimum rating"
                value={initialFilters.rating || "all"}
                onChange={(e) => navigate({ tab: "applications", rating: e.target.value, page: 1 })}
                className="min-h-[38px] rounded-lg border bg-background px-2.5 text-xs"
              >
                <option value="all">Any rating</option>
                <option value="5">5+ stars</option>
                <option value="4">4+ stars</option>
                <option value="3">3+ stars</option>
              </select>
            </div>
          </div>

          {bundle.applications.length === 0 ? (
            <div className="rounded-xl border bg-card p-10 text-center space-y-2">
              <p className="text-sm font-semibold">No matching applications</p>
              <p className="text-xs text-muted-foreground">
                Try clearing filters or selecting &ldquo;All jobs&rdquo; to see every candidate.
              </p>
              <button
                type="button"
                onClick={() => navigate({ tab: "applications", job: "all", stage: "all", type: "all", q: "", reviewer: "all", rating: "all" })}
                className="mt-2 inline-flex min-h-[38px] items-center rounded-lg border px-3.5 text-xs font-semibold hover:bg-muted"
              >
                Reset filters
              </button>
            </div>
          ) : viewMode === "board" ? (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {ACTIVE_PIPELINE_STAGES.map((st) => {
                const col = bundle.applications.filter((a) => a.stage === st);
                return (
                  <div key={st} className="w-[260px] shrink-0 rounded-xl border bg-muted/20 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{stageLabel(st)}</span>
                      <span className="font-mono text-muted-foreground">{col.length}</span>
                    </div>
                    {col.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => navigate({ tab: "applications", app: a.id })}
                        className="block w-full rounded-lg border bg-card p-3 text-left shadow-2xs hover:border-[#008C83] space-y-1"
                      >
                        <p className="text-xs font-bold">{a.candidate_name || a.receipt_code || "Applicant"}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{a.job_title}</p>
                        {a.rating != null && (
                          <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-amber-600">
                            <Star size={10} fill="currentColor" /> {a.rating}/{a.rating_max}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block rounded-xl border bg-card overflow-x-auto shadow-xs">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/40 text-left text-muted-foreground">
                      <th className="py-3 px-4 font-semibold">Applicant</th>
                      <th className="py-3 px-3 font-semibold">Role</th>
                      <th className="py-3 px-3 font-semibold">Applied</th>
                      <th className="py-3 px-3 font-semibold">Stage</th>
                      <th className="py-3 px-3 font-semibold">Reviewer / Interview</th>
                      <th className="py-3 px-3 font-semibold">Rating</th>
                      <th className="py-3 px-4 text-right font-semibold">Quick Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.applications.map((a) => {
                      const waUrl = a.phone_e164 || a.phone_raw
                        ? buildWhatsAppUrl(
                            a.phone_e164 || a.phone_raw,
                            defaultWhatsAppMessage({
                              candidateName: a.candidate_name,
                              roleTitle: a.job_title,
                              senderName: bundle.currentUserName,
                            })
                          )
                        : null;
                      return (
                        <tr key={a.id} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => navigate({ tab: "applications", app: a.id })}
                              className="font-semibold text-foreground hover:text-[#008C83] hover:underline text-left"
                            >
                              {a.candidate_name || a.receipt_code || "Applicant"}
                            </button>
                            <div className="text-[11px] text-muted-foreground">
                              {a.candidate_email || a.phone_e164 || a.phone_raw || "No direct contact provided"}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-medium">{a.job_title}</span>
                            {a.job_type && <div className="text-[11px] text-muted-foreground">{a.job_type}</div>}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-muted-foreground">
                            {new Intl.DateTimeFormat("en-GB", {
                              timeZone: bundle.timezone,
                              dateStyle: "medium",
                            }).format(new Date(a.submitted_at))}
                          </td>
                          <td className="py-3 px-3">
                            <span className="rounded-full bg-[#EAF5F3] px-2.5 py-0.5 text-[11px] font-semibold text-[#007068]">
                              {stageLabel(a.stage)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-muted-foreground">
                            <div>{a.reviewer_name || "Unassigned"}</div>
                            {a.next_interview_at && (
                              <div className="text-[11px] text-[#008C83]">
                                {new Intl.DateTimeFormat("en-GB", {
                                  timeZone: bundle.timezone,
                                  dateStyle: "short",
                                  timeStyle: "short",
                                }).format(new Date(a.next_interview_at))}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold">
                            {a.rating != null ? `${a.rating}/${a.rating_max}` : "—"}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => navigate({ tab: "applications", app: a.id })}
                                className="rounded-lg border px-2.5 py-1.5 font-semibold hover:bg-muted"
                              >
                                Profile
                              </button>
                              {bundle.canManage && a.stage !== "shortlisted" && (
                                <button
                                  type="button"
                                  disabled={busyId === a.id}
                                  onClick={() => handleQuickShortlist(a.id)}
                                  className="rounded-lg bg-[#008C83] px-2.5 py-1.5 font-semibold text-white hover:bg-[#00756E]"
                                >
                                  Shortlist
                                </button>
                              )}
                              {waUrl && a.communication_preference !== "email" && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Open WhatsApp"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-600/30 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                >
                                  <MessageCircle size={13} />
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards (identical data source) */}
              <div className="grid gap-3 md:hidden">
                {bundle.applications.map((a) => (
                  <article key={a.id} className="rounded-xl border bg-card p-4 shadow-xs space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => navigate({ tab: "applications", app: a.id })}
                          className="text-sm font-bold text-left hover:text-[#008C83]"
                        >
                          {a.candidate_name || a.receipt_code || "Applicant"}
                        </button>
                        <p className="text-xs text-muted-foreground">{a.job_title}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#EAF5F3] px-2.5 py-0.5 text-[11px] font-semibold text-[#007068]">
                        {stageLabel(a.stage)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>{a.candidate_email || a.phone_e164 || a.phone_raw || "No direct contact"}</span>
                      <span>{a.rating != null ? `Rating ${a.rating}/${a.rating_max}` : "Unrated"}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => navigate({ tab: "applications", app: a.id })}
                        className="flex-1 min-h-[42px] rounded-lg border px-3 text-xs font-semibold"
                      >
                        Open profile
                      </button>
                      {bundle.canManage && a.stage !== "shortlisted" && (
                        <button
                          type="button"
                          onClick={() => handleQuickShortlist(a.id)}
                          className="flex-1 min-h-[42px] rounded-lg bg-[#008C83] px-3 text-xs font-semibold text-white"
                        >
                          Shortlist
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Showing {(bundle.page - 1) * bundle.pageSize + 1}–
                  {Math.min(bundle.page * bundle.pageSize, bundle.totalFiltered)} of {bundle.totalFiltered}
                </span>
                <div className="flex gap-2">
                  {bundle.page > 1 && (
                    <button
                      type="button"
                      onClick={() => navigate({ tab: "applications", page: bundle.page - 1 })}
                      className="min-h-[36px] rounded-lg border px-3 font-semibold text-foreground"
                    >
                      Previous
                    </button>
                  )}
                  {bundle.hasMore && (
                    <button
                      type="button"
                      onClick={() => navigate({ tab: "applications", page: bundle.page + 1 })}
                      className="min-h-[36px] rounded-lg border px-3 font-semibold text-foreground"
                    >
                      Next
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: INTERVIEWS */}
      {initialTab === "interviews" && (
        <div className="space-y-4">
          {bundle.interviews.length === 0 ? (
            <div className="rounded-xl border bg-card p-10 text-center text-xs text-muted-foreground">
              No interviews scheduled yet. Open any candidate profile to schedule an interview.
            </div>
          ) : (
            <div className="grid gap-3">
              {bundle.interviews.map((iv) => (
                <article key={iv.id} className="rounded-xl border bg-card p-4 shadow-xs flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold">{iv.candidate_name}</span>
                      <span className="rounded-full bg-[#EAF5F3] px-2.5 py-0.5 text-[11px] font-semibold text-[#007068]">
                        {iv.round_label}
                      </span>
                      <span className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase">
                        {iv.status}
                      </span>
                      {iv.is_today && (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                          Today
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {iv.job_title} · Interviewer: {iv.interviewer_name} ·{" "}
                      {new Intl.DateTimeFormat("en-GB", {
                        timeZone: iv.timezone || bundle.timezone,
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(iv.scheduled_start))}{" "}
                      ({iv.timezone || bundle.timezone})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate({ tab: "interviews", app: iv.application_id })}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-lg bg-[#008C83] px-4 text-xs font-semibold text-white hover:bg-[#00756E]"
                  >
                    Open Live Scorecard
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: NEEDS MATCHING (Executive Recovery Operators Only) */}
      {initialTab === "needs_matching" && bundle.isExecutive && (
        <div className="space-y-4">
          <div className="rounded-xl border bg-muted/30 p-4 text-xs text-muted-foreground space-y-1">
            <p className="font-semibold text-foreground">Restricted Legacy Application Recovery</p>
            <p>
              Records below were submitted through the legacy contact form or have a null vacancy link. Confirming a match updates the job link with an audit trail without deleting contacts, resetting decisions, overwriting notes, or resending emails. A second run creates zero duplicates.
            </p>
          </div>

          {bundle.needsMatching.length === 0 ? (
            <div className="rounded-xl border bg-card p-8 text-center text-xs text-muted-foreground">
              All legacy application records are matched and linked.
            </div>
          ) : (
            <div className="space-y-3">
              {bundle.needsMatching.map((item, idx) => {
                const key = item.applicationId || item.contactId || String(idx);
                const selectedJob = matchTargets[key] ?? item.suggestedJobId ?? "";
                const reasonVal = matchReasons[key] ?? item.matchReason;
                return (
                  <article key={key} className="rounded-xl border bg-card p-4 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold">{item.candidateName}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.candidateEmail} {item.phone ? `· ${item.phone}` : ""} · Submitted{" "}
                          {new Intl.DateTimeFormat("en-GB", { timeZone: bundle.timezone, dateStyle: "medium" }).format(
                            new Date(item.submittedAt)
                          )}
                        </p>
                        {item.serviceLabel && (
                          <p className="mt-1 text-xs font-medium text-[#007068]">Legacy label: {item.serviceLabel}</p>
                        )}
                      </div>
                      <span className="rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase">
                        {item.kind === "unlinked_application" ? "Unlinked ATS Row" : "Contact Only"}
                      </span>
                    </div>

                    <p className="text-xs text-muted-foreground">
                      <strong>Suggestion:</strong> {item.matchReason}
                    </p>

                    <div className="grid gap-2 sm:grid-cols-3">
                      <select
                        aria-label="Select target opening"
                        value={selectedJob}
                        onChange={(e) => setMatchTargets((p) => ({ ...p, [key]: e.target.value }))}
                        className="min-h-[40px] rounded-lg border bg-background px-2.5 text-xs"
                      >
                        <option value="">Select target opening…</option>
                        {bundle.jobs.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.title} ({j.status})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={reasonVal}
                        onChange={(e) => setMatchReasons((p) => ({ ...p, [key]: e.target.value }))}
                        placeholder="Audit reason…"
                        className="min-h-[40px] rounded-lg border bg-background px-3 text-xs"
                      />
                      <button
                        type="button"
                        disabled={!selectedJob || busyId === key}
                        onClick={() => handleReconcile(item, key)}
                        className="min-h-[40px] rounded-lg bg-[#008C83] px-4 text-xs font-semibold text-white hover:bg-[#00756E] disabled:opacity-50"
                      >
                        Confirm Match
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
