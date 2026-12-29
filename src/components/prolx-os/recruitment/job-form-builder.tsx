"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Copy,
  Edit3,
  Eye,
  GripVertical,
  Loader2,
  Monitor,
  Plus,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Undo2,
  Users,
  X,
} from "lucide-react";
import {
  buildLegacyDefaultFormConfig,
  buildSalesMarketingPreset,
  FIELD_TYPE_LABELS,
  resolveJobFormConfig,
  validateFormConfig,
  type ApplicationFieldDef,
  type ApplicationFieldType,
  type ApplicationFormConfig,
  type FieldChoice,
  type FieldVisibilityState,
} from "@/lib/prolx-os/application-form";
import DynamicApplicationForm from "./dynamic-application-form";

export type EditableJobRecord = {
  id?: string;
  title: string;
  type: string;
  department: string;
  location: string;
  compensation_type: string;
  workplace_type: string;
  description: string;
  responsibilities: string;
  requirements: string;
  application_deadline: string;
  status: "Draft" | "Open" | "Paused" | "Closed" | "Archived";
  rating_scale_max: 5 | 6;
  application_form_config?: ApplicationFormConfig | null;
  application_form_version?: number;
  application_count?: number;
};

type OtherJobSource = {
  id: string;
  title: string;
  application_form_config?: ApplicationFormConfig | null;
};

type EditorTab = "details" | "form" | "preview" | "applications";

type Props = {
  initialJob: EditableJobRecord | null;
  initialTab?: EditorTab;
  otherJobs?: OtherJobSource[];
  onSave: (payload: {
    job: EditableJobRecord;
    formConfig: ApplicationFormConfig;
    formTouched: boolean;
    expectedFormVersion: number | null;
  }) => Promise<{ ok: boolean; error?: string; stale?: boolean }>;
  onCancel: () => void;
  onViewApplications?: (jobId: string) => void;
};

const EMPTY_JOB: EditableJobRecord = {
  title: "",
  type: "Internship",
  department: "Marketing",
  location: "BIC Aust",
  compensation_type: "paid",
  workplace_type: "on_site",
  description: "",
  responsibilities: "",
  requirements: "",
  application_deadline: "",
  status: "Open",
  rating_scale_max: 5,
};

function slugKey(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 48) || `field_${Date.now()}`
  );
}

export function JobFormEditor({
  initialJob,
  initialTab = "details",
  otherJobs = [],
  onSave,
  onCancel,
  onViewApplications,
}: Props) {
  const [tab, setTab] = useState<EditorTab>(initialTab);
  const [job, setJob] = useState<EditableJobRecord>(() => ({
    ...EMPTY_JOB,
    ...(initialJob || {}),
  }));

  const resolved = useMemo(
    () => resolveJobFormConfig(initialJob?.application_form_config),
    [initialJob?.application_form_config]
  );

  const [formConfig, setFormConfig] = useState<ApplicationFormConfig>(resolved.config);
  const [isLegacyDefault, setIsLegacyDefault] = useState<boolean>(
    Boolean(initialJob?.id && resolved.isLegacyDefault)
  );
  const [formTouched, setFormTouched] = useState<boolean>(!initialJob?.id);
  const [dirty, setDirty] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string>("");
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [copySourceId, setCopySourceId] = useState<string>("");
  const [lastArchived, setLastArchived] = useState<ApplicationFieldDef | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  // Add/Edit custom field drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [fieldDraft, setFieldDraft] = useState<{
    label: string;
    type: ApplicationFieldType;
    state: FieldVisibilityState;
    hint: string;
    placeholder: string;
    choicesText: string;
    min: string;
    max: string;
  }>({
    label: "",
    type: "short_text",
    state: "optional",
    hint: "",
    placeholder: "",
    choicesText: "",
    min: "",
    max: "",
  });
  const [drawerError, setDrawerError] = useState("");

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const validation = useMemo(() => validateFormConfig(formConfig), [formConfig]);
  const activeFields = useMemo(
    () => formConfig.fields.filter((f) => !f.archived),
    [formConfig.fields]
  );

  function updateFields(updater: (fields: ApplicationFieldDef[]) => ApplicationFieldDef[]) {
    setFormConfig((prev) => ({ ...prev, fields: updater(prev.fields) }));
    setFormTouched(true);
    setIsLegacyDefault(false);
    setDirty(true);
  }

  function setFieldState(fieldId: string, nextState: FieldVisibilityState) {
    updateFields((list) =>
      list.map((f) => (f.id === fieldId ? { ...f, state: nextState } : f))
    );
  }

  function moveField(fieldId: string, delta: -1 | 1) {
    updateFields((list) => {
      const idx = list.findIndex((f) => f.id === fieldId);
      if (idx < 0) return list;
      const target = idx + delta;
      if (target < 0 || target >= list.length) return list;
      const copy = [...list];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  function reorderByIndex(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx) return;
    updateFields((list) => {
      const copy = [...list];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
  }

  function openAddFieldDrawer() {
    setEditingFieldId(null);
    setFieldDraft({
      label: "",
      type: "short_text",
      state: "optional",
      hint: "",
      placeholder: "",
      choicesText: "",
      min: "",
      max: "",
    });
    setDrawerError("");
    setDrawerOpen(true);
  }

  function openEditFieldDrawer(field: ApplicationFieldDef) {
    setEditingFieldId(field.id);
    setFieldDraft({
      label: field.label,
      type: field.type,
      state: field.state,
      hint: field.hint || "",
      placeholder: field.placeholder || "",
      choicesText: (field.choices || []).map((c) => c.label).join("\n"),
      min: field.min != null ? String(field.min) : "",
      max: field.max != null ? String(field.max) : "",
    });
    setDrawerError("");
    setDrawerOpen(true);
  }

  function saveFieldDrawer() {
    const label = fieldDraft.label.trim();
    if (!label) {
      setDrawerError("Field label is required.");
      return;
    }
    const needsChoices = ["dropdown", "radio", "multi_select"].includes(fieldDraft.type);
    const parsedChoices: FieldChoice[] = needsChoices
      ? fieldDraft.choicesText
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l, idx) => ({
            id: `ch_${idx}_${slugKey(l)}`,
            label: l,
            value: slugKey(l),
          }))
      : [];

    if (needsChoices && parsedChoices.length === 0) {
      setDrawerError("Enter at least one choice (one per line).");
      return;
    }
    const lowerChoices = parsedChoices.map((c) => c.label.toLowerCase());
    if (new Set(lowerChoices).size !== lowerChoices.length) {
      setDrawerError("Duplicate choice labels are not allowed.");
      return;
    }

    const minNum = fieldDraft.min !== "" ? Number(fieldDraft.min) : undefined;
    const maxNum = fieldDraft.max !== "" ? Number(fieldDraft.max) : undefined;
    if (minNum != null && maxNum != null && minNum > maxNum) {
      setDrawerError("Minimum bound cannot exceed maximum bound.");
      return;
    }

    if (editingFieldId) {
      updateFields((list) =>
        list.map((f) =>
          f.id === editingFieldId
            ? {
                ...f,
                label,
                type: f.isStandard ? f.type : fieldDraft.type,
                state: fieldDraft.state,
                hint: fieldDraft.hint.trim() || undefined,
                placeholder: fieldDraft.placeholder.trim() || undefined,
                choices: needsChoices ? parsedChoices : f.choices,
                min: fieldDraft.type === "number" ? minNum : undefined,
                max: fieldDraft.type === "number" ? maxNum : undefined,
              }
            : f
        )
      );
    } else {
      const newId = `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const newField: ApplicationFieldDef = {
        id: newId,
        key: slugKey(label),
        label,
        type: fieldDraft.type,
        state: fieldDraft.state,
        isStandard: false,
        hint: fieldDraft.hint.trim() || undefined,
        placeholder: fieldDraft.placeholder.trim() || undefined,
        choices: needsChoices ? parsedChoices : undefined,
        min: fieldDraft.type === "number" ? minNum : undefined,
        max: fieldDraft.type === "number" ? maxNum : undefined,
      };
      updateFields((list) => [newField, ...list]);
    }
    setDrawerOpen(false);
  }

  function duplicateField(field: ApplicationFieldDef) {
    const copyId = `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const copy: ApplicationFieldDef = {
      ...field,
      id: copyId,
      key: `${field.key}_copy`,
      label: `${field.label} (Copy)`,
      isStandard: false,
      choices: field.choices ? field.choices.map((c) => ({ ...c, id: `${c.id}_c` })) : undefined,
    };
    updateFields((list) => {
      const idx = list.findIndex((f) => f.id === field.id);
      const next = [...list];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  }

  function archiveField(field: ApplicationFieldDef) {
    setLastArchived(field);
    updateFields((list) =>
      list.map((f) => (f.id === field.id ? { ...f, archived: true, state: "hidden" } : f))
    );
  }

  function undoArchive() {
    if (!lastArchived) return;
    const restored = lastArchived;
    setLastArchived(null);
    updateFields((list) =>
      list.map((f) =>
        f.id === restored.id ? { ...f, archived: false, state: restored.state } : f
      )
    );
  }

  function applySalesMarketingPreset() {
    if (
      !confirm(
        "Load the Sales & Marketing Internship preset? You can still customize every field before saving."
      )
    ) {
      return;
    }
    setFormConfig(buildSalesMarketingPreset());
    setFormTouched(true);
    setIsLegacyDefault(false);
    setDirty(true);
  }

  function restoreDefaults() {
    if (
      !confirm(
        "Restore the standard default form (Full name, Email, Motivation required; Phone, Portfolio, CV optional)?"
      )
    ) {
      return;
    }
    setFormConfig(buildLegacyDefaultFormConfig());
    setFormTouched(true);
    setIsLegacyDefault(false);
    setDirty(true);
  }

  function copyFromOtherJob() {
    const src = otherJobs.find((j) => j.id === copySourceId);
    if (!src) return;
    const cloned = resolveJobFormConfig(src.application_form_config).config;
    // Deep independent clone so edits never mutate source job
    const independent: ApplicationFormConfig = JSON.parse(JSON.stringify(cloned));
    setFormConfig(independent);
    setFormTouched(true);
    setIsLegacyDefault(false);
    setDirty(true);
    setCopySourceId("");
  }

  async function handleSaveClick() {
    setSaveError("");
    if (job.title.trim().length < 2) {
      setTab("details");
      setSaveError("Job title must be at least 2 characters.");
      return;
    }
    if (!validation.valid) {
      setTab("form");
      setSaveError(validation.errors[0] || "Fix application form validation errors before saving.");
      return;
    }

    setSaving(true);
    const res = await onSave({
      job,
      formConfig,
      formTouched,
      expectedFormVersion: initialJob?.application_form_version ?? null,
    });
    setSaving(false);

    if (!res.ok) {
      setSaveError(res.error || "Unable to save changes. Your draft is preserved.");
      return;
    }
    setDirty(false);
  }

  function handleSafeCancel() {
    if (dirty && !confirm("You have unsaved changes. Discard your draft?")) {
      return;
    }
    onCancel();
  }

  return (
    <div className="rounded-2xl border border-[#008C83]/40 bg-card p-5 shadow-sm space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">
              {job.id ? `Edit: ${job.title || "Vacancy"}` : "Add New Job / Internship"}
            </h2>
            <span className="rounded-full border bg-muted px-2.5 py-0.5 text-[11px] font-semibold">
              {job.status}
            </span>
            {dirty && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                Unsaved changes
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Configure job details and customize which application fields are Hidden, Optional, or Required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSafeCancel}
            className="min-h-[40px] rounded-lg border px-3.5 text-xs font-semibold hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveClick}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#008C83] px-4 text-xs font-semibold text-white hover:bg-[#00756E] disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {job.id ? "Save changes" : "Save job"}
          </button>
        </div>
      </div>

      {saveError && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {saveError}
        </div>
      )}

      {/* 4 Clear Sections: Job details | Application form | Preview | Applications */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border bg-muted/30 p-1">
        {(
          [
            ["details", "1. Job details"],
            ["form", `2. Application form (${activeFields.filter((f) => f.state !== "hidden").length} visible)`],
            ["preview", "3. Preview"],
            ["applications", `4. Applications${job.id ? ` (${job.application_count ?? 0})` : ""}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
              tab === id
                ? "bg-[#008C83] text-white shadow-xs"
                : "text-muted-foreground hover:bg-background hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* SECTION 1: JOB DETAILS */}
      {tab === "details" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold">Job Title *</span>
              <input
                required
                value={job.title}
                onChange={(e) => { setJob({ ...job, title: e.target.value }); setDirty(true); }}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
                placeholder="e.g. Sales & Marketing"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Type</span>
              <select
                value={job.type}
                onChange={(e) => { setJob({ ...job, type: e.target.value }); setDirty(true); }}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              >
                <option value="Full-time">Full-time</option>
                <option value="Part-time">Part-time</option>
                <option value="Internship">Internship</option>
                <option value="Contract">Contract</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Department</span>
              <input
                value={job.department}
                onChange={(e) => { setJob({ ...job, department: e.target.value }); setDirty(true); }}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Workplace / Location</span>
              <input
                value={job.location}
                onChange={(e) => { setJob({ ...job, location: e.target.value }); setDirty(true); }}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
                placeholder="e.g. BIC Aust, Hybrid, Remote"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Paid / Unpaid status</span>
              <select
                value={job.compensation_type}
                onChange={(e) => { setJob({ ...job, compensation_type: e.target.value }); setDirty(true); }}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              >
                <option value="paid">Paid</option>
                <option value="unpaid">Unpaid</option>
                <option value="stipend">Stipend</option>
                <option value="negotiable">Negotiable</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Publication state</span>
              <select
                value={job.status}
                onChange={(e) => { setJob({ ...job, status: e.target.value as EditableJobRecord["status"] }); setDirty(true); }}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              >
                <option value="Draft">Draft</option>
                <option value="Open">Open (Published)</option>
                <option value="Paused">Paused</option>
                <option value="Closed">Closed</option>
                <option value="Archived">Archived</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Application deadline</span>
              <input
                type="date"
                value={job.application_deadline}
                onChange={(e) => { setJob({ ...job, application_deadline: e.target.value }); setDirty(true); }}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Interview star scale</span>
              <select
                value={job.rating_scale_max}
                onChange={(e) => { setJob({ ...job, rating_scale_max: Number(e.target.value) as 5 | 6 }); setDirty(true); }}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              >
                <option value={5}>5-star scale (default)</option>
                <option value={6}>6-star scale</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold">Description</span>
            <textarea
              rows={3}
              value={job.description}
              onChange={(e) => { setJob({ ...job, description: e.target.value }); setDirty(true); }}
              className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-semibold">Responsibilities (one per line)</span>
              <textarea
                rows={3}
                value={job.responsibilities}
                onChange={(e) => { setJob({ ...job, responsibilities: e.target.value }); setDirty(true); }}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Requirements / qualifications (one per line)</span>
              <textarea
                rows={3}
                value={job.requirements}
                onChange={(e) => { setJob({ ...job, requirements: e.target.value }); setDirty(true); }}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
            </label>
          </div>
        </div>
      )}

      {/* SECTION 2: APPLICATION FORM BUILDER */}
      {tab === "form" && (
        <div className="space-y-4">
          {isLegacyDefault && (
            <div className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-xs text-sky-900">
              <strong>Using previous application form:</strong> This older vacancy has no custom saved form yet. Customize any field below and click <strong>Save changes</strong> to save a dedicated form for this job without altering its status or history.
            </div>
          )}

          {/* Toolbar: Add field, Sales & Marketing preset, Copy from job, Restore defaults */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openAddFieldDrawer}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#008C83] px-3.5 text-xs font-semibold text-white hover:bg-[#00756E]"
              >
                <Plus size={14} /> Add field
              </button>
              <button
                type="button"
                onClick={applySalesMarketingPreset}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#008C83]/40 bg-[#EAF5F3] px-3 text-xs font-semibold text-[#007068] hover:bg-[#d8eee9]"
              >
                <Sparkles size={13} /> Sales &amp; Marketing preset
              </button>
              <button
                type="button"
                onClick={restoreDefaults}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border bg-background px-3 text-xs font-medium hover:bg-muted"
              >
                <RotateCcw size={13} /> Restore defaults
              </button>
              {lastArchived && (
                <button
                  type="button"
                  onClick={undoArchive}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-800"
                >
                  <Undo2 size={13} /> Undo archive ({lastArchived.label})
                </button>
              )}
            </div>

            {otherJobs.length > 0 && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Copy form from another job"
                  value={copySourceId}
                  onChange={(e) => setCopySourceId(e.target.value)}
                  className="min-h-[36px] rounded-lg border bg-background px-2.5 text-xs"
                >
                  <option value="">Copy form from another job…</option>
                  {otherJobs
                    .filter((oj) => oj.id !== job.id)
                    .map((oj) => (
                      <option key={oj.id} value={oj.id}>
                        {oj.title}
                      </option>
                    ))}
                </select>
                {copySourceId && (
                  <button
                    type="button"
                    onClick={copyFromOtherJob}
                    className="min-h-[36px] rounded-lg bg-[#101B1D] px-3 text-xs font-semibold text-white"
                  >
                    Copy
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Validation errors & non-blocking owner warnings */}
          {validation.errors.length > 0 && (
            <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-700 space-y-1">
              {validation.errors.map((e, i) => (
                <p key={i}>• {e}</p>
              ))}
            </div>
          )}
          {validation.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle size={14} className="text-amber-700" /> Communication channel notice (non-blocking):
              </div>
              {validation.warnings.map((w, i) => (
                <p key={i}>• {w}</p>
              ))}
            </div>
          )}

          {/* Field List with Mutually Exclusive Hidden | Optional | Required + Order + Edit */}
          <div className="space-y-2">
            {activeFields.map((field, idx) => (
              <div
                key={field.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx != null) reorderByIndex(dragIdx, idx);
                  setDragIdx(null);
                }}
                className={`rounded-xl border p-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between transition-colors ${
                  field.state === "hidden" ? "bg-muted/25 opacity-75" : "bg-background"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <GripVertical size={15} className="shrink-0 text-muted-foreground cursor-grab" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold truncate">{field.label}</span>
                      <span className="rounded-md border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {FIELD_TYPE_LABELS[field.type]}
                      </span>
                      {!field.isStandard && (
                        <span className="rounded-md bg-[#EAF5F3] px-1.5 py-0.5 text-[10px] font-semibold text-[#007068]">
                          Custom
                        </span>
                      )}
                    </div>
                    {field.choices && field.choices.length > 0 && (
                      <p className="text-[11px] text-muted-foreground truncate">
                        Choices: {field.choices.map((c) => c.label).join(", ")}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Mutually exclusive Hidden / Optional / Required selector */}
                  <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="group" aria-label={`Visibility for ${field.label}`}>
                    {(["hidden", "optional", "required"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        aria-pressed={field.state === st}
                        onClick={() => setFieldState(field.id, st)}
                        className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-semibold capitalize transition-colors ${
                          field.state === st
                            ? st === "required"
                              ? "bg-[#008C83] text-white"
                              : st === "optional"
                                ? "bg-sky-700 text-white"
                                : "bg-slate-700 text-white"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>

                  {/* Order & Edit controls */}
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Move ${field.label} up`}
                      disabled={idx === 0}
                      onClick={() => moveField(field.id, -1)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border hover:bg-muted disabled:opacity-30"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${field.label} down`}
                      disabled={idx === activeFields.length - 1}
                      onClick={() => moveField(field.id, 1)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border hover:bg-muted disabled:opacity-30"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${field.label}`}
                      onClick={() => openEditFieldDrawer(field)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border hover:bg-muted"
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Duplicate ${field.label}`}
                      onClick={() => duplicateField(field)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border hover:bg-muted"
                    >
                      <Copy size={13} />
                    </button>
                    {!field.isStandard && (
                      <button
                        type="button"
                        aria-label={`Archive ${field.label}`}
                        onClick={() => archiveField(field)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border text-red-600 hover:bg-red-50"
                      >
                        <Archive size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 3: LIVE DESKTOP / MOBILE PREVIEW (NON-SUBMITTING) */}
      {tab === "preview" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
              <Eye size={14} /> Live applicant view (exact same renderer as /careers/[id])
            </span>
            <div className="inline-flex rounded-lg border p-0.5">
              <button
                type="button"
                onClick={() => setPreviewDevice("desktop")}
                className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold ${previewDevice === "desktop" ? "bg-muted" : ""}`}
              >
                <Monitor size={13} /> Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice("mobile")}
                className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold ${previewDevice === "mobile" ? "bg-muted" : ""}`}
              >
                <Smartphone size={13} /> Mobile (390px)
              </button>
            </div>
          </div>

          <div className={`mx-auto transition-all ${previewDevice === "mobile" ? "max-w-[390px]" : "max-w-3xl"}`}>
            <DynamicApplicationForm
              jobId={job.id || "preview"}
              jobTitle={job.title || "Untitled Position"}
              department={job.department}
              workplace={job.location}
              type={job.type}
              formConfig={formConfig}
              formVersion={initialJob?.application_form_version ?? 1}
              previewMode
            />
          </div>
        </div>
      )}

      {/* SECTION 4: APPLICATIONS */}
      {tab === "applications" && (
        <div className="rounded-xl border bg-muted/20 p-6 text-center space-y-3">
          {job.id ? (
            <>
              <p className="text-sm font-semibold">
                {job.application_count ?? 0} application(s) submitted for {job.title}
              </p>
              <p className="text-xs text-muted-foreground">
                Open the Recruitment Applications view filtered directly to this vacancy.
              </p>
              {onViewApplications ? (
                <button
                  type="button"
                  onClick={() => onViewApplications(job.id as string)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#008C83] px-4 text-xs font-semibold text-white hover:bg-[#00756E]"
                >
                  <Users size={14} /> View applications ({job.application_count ?? 0})
                </button>
              ) : (
                <a
                  href={`/dashboard/workspaces/executive?section=recruitment&tab=applications&job=${job.id}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#008C83] px-4 text-xs font-semibold text-white hover:bg-[#00756E]"
                >
                  <Users size={14} /> Open in Recruitment → Applications
                </a>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Submissions will appear here once this vacancy is saved and published.
            </p>
          )}
        </div>
      )}

      {/* ADD / EDIT FIELD MODAL DRAWER */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border bg-card p-5 shadow-xl space-y-3.5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingFieldId ? "Edit Field" : "Add Custom Field"}
              </h3>
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold">Question / Field label *</span>
              <input
                type="text"
                value={fieldDraft.label}
                onChange={(e) => setFieldDraft({ ...fieldDraft, label: e.target.value })}
                placeholder="e.g. Can you work on-site in Havelian?"
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs font-semibold">Field type</span>
                <select
                  value={fieldDraft.type}
                  onChange={(e) => setFieldDraft({ ...fieldDraft, type: e.target.value as ApplicationFieldType })}
                  className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs"
                >
                  {(Object.entries(FIELD_TYPE_LABELS) as [ApplicationFieldType, string][]).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-semibold">State</span>
                <select
                  value={fieldDraft.state}
                  onChange={(e) => setFieldDraft({ ...fieldDraft, state: e.target.value as FieldVisibilityState })}
                  className="w-full min-h-[40px] rounded-lg border bg-background px-2.5 text-xs"
                >
                  <option value="required">Required</option>
                  <option value="optional">Optional</option>
                  <option value="hidden">Hidden</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold">Help text / hint (optional)</span>
              <input
                type="text"
                value={fieldDraft.hint}
                onChange={(e) => setFieldDraft({ ...fieldDraft, hint: e.target.value })}
                className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
              />
            </label>

            {!["checkbox", "file", "radio", "multi_select", "dropdown"].includes(fieldDraft.type) && (
              <label className="block space-y-1">
                <span className="text-xs font-semibold">Placeholder (optional)</span>
                <input
                  type="text"
                  value={fieldDraft.placeholder}
                  onChange={(e) => setFieldDraft({ ...fieldDraft, placeholder: e.target.value })}
                  className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs"
                />
              </label>
            )}

            {["dropdown", "radio", "multi_select"].includes(fieldDraft.type) && (
              <label className="block space-y-1">
                <span className="text-xs font-semibold">Allowed choices (one per line) *</span>
                <textarea
                  rows={4}
                  value={fieldDraft.choicesText}
                  onChange={(e) => setFieldDraft({ ...fieldDraft, choicesText: e.target.value })}
                  placeholder={"Yes\nNo\nLet's discuss"}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
                />
              </label>
            )}

            {fieldDraft.type === "number" && (
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-xs font-semibold">Min value</span>
                  <input type="number" value={fieldDraft.min} onChange={(e) => setFieldDraft({ ...fieldDraft, min: e.target.value })} className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs" />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold">Max value</span>
                  <input type="number" value={fieldDraft.max} onChange={(e) => setFieldDraft({ ...fieldDraft, max: e.target.value })} className="w-full min-h-[40px] rounded-lg border bg-background px-3 text-xs" />
                </label>
              </div>
            )}

            {drawerError && (
              <p role="alert" className="text-xs font-medium text-red-600">{drawerError}</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDrawerOpen(false)} className="min-h-[40px] rounded-lg border px-4 text-xs font-semibold">
                Cancel
              </button>
              <button type="button" onClick={saveFieldDrawer} className="min-h-[40px] rounded-lg bg-[#008C83] px-4 text-xs font-semibold text-white hover:bg-[#00756E]">
                {editingFieldId ? "Update Field" : "Add Field"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
