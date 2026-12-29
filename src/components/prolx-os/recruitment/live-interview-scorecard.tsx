"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Save,
  Star,
  X,
} from "lucide-react";
import { saveScorecardAction } from "@/app/recruitment-actions";
import {
  defaultCriteriaForRole,
  SALES_MARKETING_EXAMPLE_PROMPT,
  type ScorecardCriterionDef,
} from "@/lib/prolx-os/recruitment";
import type { Workspace } from "@/lib/prolx-os/workspaces";

export type ScorecardRecord = {
  id: string;
  round_number: number;
  interviewer_id: string;
  status: "draft" | "submitted";
  score_value: number | null;
  score_max: 5 | 6;
  recommendation: "hire" | "hold" | "next_round" | "do_not_hire" | null;
  criteria_scores: Array<{ key: string; label: string; rating: number | null; note: string }>;
  responsibilities_discussed: string | null;
  evidence_from_answers: string | null;
  strengths: string | null;
  skill_gaps: string | null;
  availability: string | null;
  proposed_duties: string | null;
  follow_up_question: string | null;
  next_action: string | null;
  follow_up_date: string | null;
  private_notes: string | null;
  version: number;
  updated_at: string;
};

type Props = {
  orgId: string;
  workspace: Workspace;
  applicationId: string;
  interviewId?: string | null;
  candidateName: string;
  candidateMotivation: string | null;
  jobTitle: string;
  jobDepartment: string | null;
  jobResponsibilities: string | null;
  jobRatingScaleMax: 5 | 6;
  jobCustomCriteria?: unknown;
  currentUserId: string;
  existingScorecards: ScorecardRecord[];
  onReloadRequest?: () => void;
};

export function LiveInterviewScorecard({
  orgId,
  workspace,
  applicationId,
  interviewId = null,
  candidateName,
  candidateMotivation,
  jobTitle,
  jobDepartment,
  jobResponsibilities,
  jobRatingScaleMax,
  jobCustomCriteria,
  currentUserId,
  existingScorecards,
  onReloadRequest,
}: Props) {
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const criteriaDefs: ScorecardCriterionDef[] = defaultCriteriaForRole(
    jobTitle,
    jobDepartment,
    jobCustomCriteria
  );

  const myCard = existingScorecards.find(
    (s) => s.round_number === roundNumber && s.interviewer_id === currentUserId
  );

  const scoreMax: 5 | 6 = (myCard?.score_max === 6 ? 6 : myCard?.score_max === 5 ? 5 : jobRatingScaleMax) as 5 | 6;
  const isSalesMarketing = /sales|marketing|growth|social/i.test(`${jobTitle} ${jobDepartment || ""}`);

  const [scoreValue, setScoreValue] = useState<number | null>(myCard?.score_value ?? null);
  const [recommendation, setRecommendation] = useState<
    "hire" | "hold" | "next_round" | "do_not_hire" | null
  >(myCard?.recommendation ?? null);
  const [criteriaScores, setCriteriaScores] = useState(() =>
    criteriaDefs.map((c) => {
      const found = myCard?.criteria_scores?.find((x) => x.key === c.key);
      return { key: c.key, label: c.label, rating: found?.rating ?? null, note: found?.note ?? "" };
    })
  );
  const [responsibilitiesDiscussed, setResponsibilitiesDiscussed] = useState(
    myCard?.responsibilities_discussed ?? ""
  );
  const [evidenceFromAnswers, setEvidenceFromAnswers] = useState(
    myCard?.evidence_from_answers ?? ""
  );
  const [strengths, setStrengths] = useState(myCard?.strengths ?? "");
  const [skillGaps, setSkillGaps] = useState(myCard?.skill_gaps ?? "");
  const [availability, setAvailability] = useState(myCard?.availability ?? "");
  const [proposedDuties, setProposedDuties] = useState(myCard?.proposed_duties ?? "");
  const [followUpQuestion, setFollowUpQuestion] = useState(myCard?.follow_up_question ?? "");
  const [nextAction, setNextAction] = useState(myCard?.next_action ?? "");
  const [followUpDate, setFollowUpDate] = useState(myCard?.follow_up_date ?? "");
  const [privateNotes, setPrivateNotes] = useState(myCard?.private_notes ?? "");
  const [version, setVersion] = useState<number | null>(myCard?.version ?? null);

  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved" | "failed" | "stale">(
    "idle"
  );
  const [savedAt, setSavedAt] = useState<string | null>(myCard?.updated_at ?? null);
  const [saveError, setSaveError] = useState<string>("");

  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync when switching rounds
  useEffect(() => {
    const card = existingScorecards.find(
      (s) => s.round_number === roundNumber && s.interviewer_id === currentUserId
    );
    setScoreValue(card?.score_value ?? null);
    setRecommendation(card?.recommendation ?? null);
    setCriteriaScores(
      criteriaDefs.map((c) => {
        const found = card?.criteria_scores?.find((x) => x.key === c.key);
        return { key: c.key, label: c.label, rating: found?.rating ?? null, note: found?.note ?? "" };
      })
    );
    setResponsibilitiesDiscussed(card?.responsibilities_discussed ?? "");
    setEvidenceFromAnswers(card?.evidence_from_answers ?? "");
    setStrengths(card?.strengths ?? "");
    setSkillGaps(card?.skill_gaps ?? "");
    setAvailability(card?.availability ?? "");
    setProposedDuties(card?.proposed_duties ?? "");
    setFollowUpQuestion(card?.follow_up_question ?? "");
    setNextAction(card?.next_action ?? "");
    setFollowUpDate(card?.follow_up_date ?? "");
    setPrivateNotes(card?.private_notes ?? "");
    setVersion(card?.version ?? null);
    setSavedAt(card?.updated_at ?? null);
    setSaveState("idle");
    setSaveError("");
    dirtyRef.current = false;
  }, [roundNumber, existingScorecards, currentUserId]);

  const persistNow = useCallback(
    async (status: "draft" | "submitted" = "draft") => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setSaveState("saving");
      setSaveError("");
      try {
        const res = await saveScorecardAction(orgId, workspace, {
          applicationId,
          interviewId,
          roundNumber,
          status,
          scoreValue,
          scoreMax,
          recommendation,
          criteriaScores,
          responsibilitiesDiscussed,
          evidenceFromAnswers,
          strengths,
          skillGaps,
          availability,
          proposedDuties,
          followUpQuestion,
          nextAction,
          followUpDate: followUpDate || null,
          privateNotes,
          expectedVersion: version,
        });

        if (!res.ok) {
          if (res.stale) {
            setSaveState("stale");
            setSaveError(res.error || "Scorecard changed in another session.");
          } else {
            setSaveState("failed");
            setSaveError(res.error || "Save failed. Please retry.");
          }
          return;
        }

        if (res.data) {
          setVersion(res.data.version);
          setSavedAt(res.data.saved_at);
        }
        dirtyRef.current = false;
        setSaveState("saved");
      } catch {
        setSaveState("failed");
        setSaveError("Network interruption while saving draft. Click Retry to save.");
      }
    },
    [
      orgId,
      workspace,
      applicationId,
      interviewId,
      roundNumber,
      scoreValue,
      scoreMax,
      recommendation,
      criteriaScores,
      responsibilitiesDiscussed,
      evidenceFromAnswers,
      strengths,
      skillGaps,
      availability,
      proposedDuties,
      followUpQuestion,
      nextAction,
      followUpDate,
      privateNotes,
      version,
    ]
  );

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    setSaveState("dirty");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      persistNow("draft");
    }, 1200);
  }, [persistNow]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const responsibilityLines = (jobResponsibilities || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const otherReviewersCards = existingScorecards.filter(
    (s) => s.interviewer_id !== currentUserId
  );

  return (
    <div className="space-y-4">
      {/* Sticky / Visible Save Bar */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card/95 px-3.5 py-2.5 backdrop-blur-sm shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-semibold text-muted-foreground">
            Round:
            <select
              value={roundNumber}
              onChange={(e) => setRoundNumber(Number(e.target.value))}
              className="ml-1.5 rounded-lg border bg-background px-2 py-1 text-xs font-medium text-foreground"
            >
              {[1, 2, 3, 4].map((r) => (
                <option key={r} value={r}>
                  Round {r}
                </option>
              ))}
            </select>
          </label>
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 text-xs"
          >
            {saveState === "saving" && (
              <>
                <Loader2 size={13} className="animate-spin text-[#008C83]" />
                <span className="text-muted-foreground">Saving…</span>
              </>
            )}
            {saveState === "saved" && savedAt && (
              <>
                <CheckCircle2 size={13} className="text-emerald-600" />
                <span className="text-emerald-700 dark:text-emerald-400">
                  Saved{" "}
                  {new Intl.DateTimeFormat("en-GB", {
                    timeZone: "Asia/Karachi",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date(savedAt))}{" "}
                  PKT
                </span>
              </>
            )}
            {saveState === "dirty" && (
              <span className="text-amber-700 dark:text-amber-400">Unsaved changes…</span>
            )}
            {saveState === "failed" && (
              <span className="inline-flex items-center gap-1 text-red-600">
                <AlertTriangle size={13} /> Save failed
              </span>
            )}
            {saveState === "stale" && (
              <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                <AlertTriangle size={13} /> Concurrent edit detected
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {saveState === "stale" && onReloadRequest && (
            <button
              type="button"
              onClick={onReloadRequest}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <RefreshCw size={13} /> Reload latest
            </button>
          )}
          {saveState === "failed" && (
            <button
              type="button"
              onClick={() => persistNow("draft")}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700"
            >
              <RefreshCw size={13} /> Retry
            </button>
          )}
          <button
            type="button"
            onClick={() => persistNow("draft")}
            disabled={saveState === "saving"}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#008C83] px-3 text-xs font-semibold text-white hover:bg-[#00756E] disabled:opacity-50"
          >
            <Save size={13} /> Save now
          </button>
        </div>
      </div>

      {saveError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
          {saveError}
        </div>
      )}

      {/* Side-by-side layout on desktop, single column on mobile */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Compact Reference Column: Vacancy Responsibilities vs Candidate Experience */}
        <aside className="space-y-3 lg:col-span-4">
          <div className="rounded-xl border bg-muted/30 p-3.5 space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Vacancy Responsibilities ({jobTitle})
            </h4>
            {responsibilityLines.length > 0 ? (
              <ul className="space-y-1 text-xs text-foreground list-disc pl-4">
                {responsibilityLines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                No explicit responsibilities listed on this vacancy yet.
              </p>
            )}
          </div>

          <div className="rounded-xl border bg-muted/30 p-3.5 space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Candidate Experience ({candidateName})
            </h4>
            <p className="whitespace-pre-line text-xs leading-relaxed text-foreground">
              {candidateMotivation || "No motivation summary provided."}
            </p>
          </div>

          {isSalesMarketing && (
            <div className="rounded-xl border border-[#bfe0da] bg-[#EAF5F3] p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#007068]">
                Suggested Discovery Prompt
              </span>
              <p className="text-xs font-medium text-[#101B1D]">
                “{SALES_MARKETING_EXAMPLE_PROMPT}”
              </p>
            </div>
          )}
        </aside>

        {/* Editable Scorecard Column */}
        <div className="space-y-4 lg:col-span-8">
          {/* Overall Rating (5 or 6 stars, explicit denominator, start unrated, clearable) */}
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold">Overall Interview Rating</h4>
                <p className="text-xs text-muted-foreground">
                  Human-entered descriptive rating. Never auto-ranks, rejects, or hires.
                </p>
              </div>
              <span className="font-mono text-sm font-bold text-[#008C83]">
                {scoreValue != null ? `${scoreValue}/${scoreMax}` : `Unrated (0/${scoreMax})`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={`Overall rating out of ${scoreMax}`}>
              {Array.from({ length: scoreMax }, (_, idx) => {
                const val = idx + 1;
                const active = scoreValue != null && val <= scoreValue;
                return (
                  <button
                    key={val}
                    type="button"
                    role="radio"
                    aria-checked={scoreValue === val}
                    aria-label={`Rate ${val} out of ${scoreMax}`}
                    onClick={() => {
                      setScoreValue(val);
                      markDirty();
                    }}
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-[#008C83] ${
                      active
                        ? "border-amber-400 bg-amber-50 text-amber-500"
                        : "border-border bg-background text-muted-foreground hover:border-amber-300"
                    }`}
                  >
                    <Star size={19} fill={active ? "currentColor" : "none"} />
                  </button>
                );
              })}
              {scoreValue != null && (
                <button
                  type="button"
                  onClick={() => {
                    setScoreValue(null);
                    markDirty();
                  }}
                  className="ml-2 inline-flex min-h-[40px] items-center gap-1 rounded-lg border px-2.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  <X size={13} /> Clear
                </button>
              )}
            </div>

            {/* Reviewer Recommendation (separate from final hiring decision) */}
            <div className="pt-2 border-t">
              <span className="block text-xs font-semibold text-muted-foreground mb-2">
                Reviewer recommendation (advisory — separate from final hiring decision)
              </span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["hire", "Hire"],
                    ["next_round", "Next round"],
                    ["hold", "Hold"],
                    ["do_not_hire", "Do not hire"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={recommendation === val}
                    onClick={() => {
                      setRecommendation(recommendation === val ? null : val);
                      markDirty();
                    }}
                    className={`min-h-[40px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      recommendation === val
                        ? "border-[#008C83] bg-[#008C83] text-white"
                        : "border-border bg-background text-foreground hover:bg-muted"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Role-Specific Criteria */}
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <h4 className="text-sm font-semibold">Role Criteria</h4>
            <div className="space-y-3">
              {criteriaScores.map((crit, idx) => (
                <div key={crit.key} className="rounded-lg border bg-muted/20 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{crit.label}</span>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: scoreMax }, (_, sIdx) => {
                        const val = sIdx + 1;
                        const active = crit.rating != null && val <= crit.rating;
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-label={`${crit.label}: ${val} of ${scoreMax}`}
                            onClick={() => {
                              setCriteriaScores((prev) =>
                                prev.map((c, i) => (i === idx ? { ...c, rating: val } : c))
                              );
                              markDirty();
                            }}
                            className={`h-8 w-8 rounded-md text-xs font-semibold border ${
                              active
                                ? "border-[#008C83] bg-[#008C83] text-white"
                                : "border-border bg-background text-muted-foreground"
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                      {crit.rating != null && (
                        <button
                          type="button"
                          onClick={() => {
                            setCriteriaScores((prev) =>
                              prev.map((c, i) => (i === idx ? { ...c, rating: null } : c))
                            );
                            markDirty();
                          }}
                          className="ml-1 text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={crit.note}
                    placeholder={`Evidence for ${crit.label.toLowerCase()}…`}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCriteriaScores((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, note: val } : c))
                      );
                      markDirty();
                    }}
                    onBlur={() => dirtyRef.current && persistNow("draft")}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Structured Interview Notes */}
          <div className="rounded-xl border bg-card p-4 grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold">Responsibilities discussed</span>
              <textarea
                rows={2}
                value={responsibilitiesDiscussed}
                onChange={(e) => { setResponsibilitiesDiscussed(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
                placeholder="Which core duties were walked through?"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold">Evidence from answers</span>
              <textarea
                rows={3}
                value={evidenceFromAnswers}
                onChange={(e) => { setEvidenceFromAnswers(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
                placeholder="Concrete examples, numbers, or work samples shared by the candidate…"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Strengths</span>
              <textarea
                rows={2}
                value={strengths}
                onChange={(e) => { setStrengths(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Skill gaps / risks</span>
              <textarea
                rows={2}
                value={skillGaps}
                onChange={(e) => { setSkillGaps(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Availability / notice period</span>
              <input
                type="text"
                value={availability}
                onChange={(e) => { setAvailability(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
                placeholder="e.g. Immediate, 2 weeks"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Follow-up date</span>
              <input
                type="date"
                value={followUpDate}
                onChange={(e) => { setFollowUpDate(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Proposed duties</span>
              <input
                type="text"
                value={proposedDuties}
                onChange={(e) => { setProposedDuties(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Follow-up question</span>
              <input
                type="text"
                value={followUpQuestion}
                onChange={(e) => { setFollowUpQuestion(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold">Next action</span>
              <input
                type="text"
                value={nextAction}
                onChange={(e) => { setNextAction(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
                placeholder="e.g. Share short outreach task, schedule round 2 with founder"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold">Private interviewer notes (never included in candidate emails)</span>
              <textarea
                rows={3}
                value={privateNotes}
                onChange={(e) => { setPrivateNotes(e.target.value); markDirty(); }}
                onBlur={() => dirtyRef.current && persistNow("draft")}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
            </label>
          </div>

          {otherReviewersCards.length > 0 && (
            <div className="rounded-xl border bg-muted/20 p-4 space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Other Reviewer Scorecards ({otherReviewersCards.length})
              </h4>
              {otherReviewersCards.map((c) => (
                <div key={c.id} className="rounded-lg border bg-card p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Round {c.round_number}</span>
                    <span className="font-mono font-semibold text-[#008C83]">
                      {c.score_value != null ? `${c.score_value}/${c.score_max}` : "Unrated"}
                    </span>
                  </div>
                  {c.recommendation && (
                    <p className="text-muted-foreground">Recommendation: {c.recommendation}</p>
                  )}
                  {c.strengths && <p>Strengths: {c.strengths}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
