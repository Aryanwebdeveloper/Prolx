"use client";

import { useState, useEffect } from "react";
import { PlusCircle, Users, Archive } from "lucide-react";
import { getCareerJobs, deleteCareerJob } from "@/app/careers-actions";
import { saveCmsCareerJobAction } from "@/app/recruitment-actions";
import { JobFormEditor, type EditableJobRecord } from "@/components/prolx-os/recruitment/job-form-builder";

export default function CareersManagerPanel() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>("");
  const [showEditor, setShowEditor] = useState(false);
  const [editorTab, setEditorTab] = useState<"details" | "form" | "preview" | "applications">("details");
  const [editingJob, setEditingJob] = useState<EditableJobRecord | null>(null);

  const loadData = async () => {
    setLoading(true);
    setLoadError("");
    const { data, error } = await getCareerJobs();
    if (error) {
      setLoadError(error.message || "Unable to load career vacancies.");
    } else {
      setItems(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  function openEditor(item: any | null, tab: "details" | "form" | "preview" = "details") {
    if (!item) {
      setEditingJob(null);
    } else {
      setEditingJob({
        id: item.id,
        title: item.title || "",
        type: item.type || "Full-time",
        department: item.department || "",
        location: item.location || "",
        compensation_type: item.compensation_type || "negotiable",
        workplace_type: item.workplace_type || "on_site",
        description: item.description || "",
        responsibilities: item.responsibilities || "",
        requirements: Array.isArray(item.requirements)
          ? item.requirements.join("\n")
          : item.requirements || "",
        application_deadline: item.application_deadline
          ? String(item.application_deadline).slice(0, 10)
          : "",
        status: item.status || "Open",
        rating_scale_max: item.rating_scale_max === 6 ? 6 : 5,
        application_form_config: item.application_form_config ?? null,
        application_form_version: item.application_form_version ?? 1,
      });
    }
    setEditorTab(tab);
    setShowEditor(true);
  }

  const handleArchive = async (id: string) => {
    if (!confirm("Archive this job listing? Existing application history will be preserved.")) return;
    await deleteCareerJob(id);
    loadData();
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-bold text-[#0F172A] text-xl">Careers Manager</h2>
            <p className="text-sm text-[#64748B] mt-1">
              Manage job openings and customize application form fields. Review submissions in{" "}
              <a
                href="/dashboard/workspaces/executive?section=recruitment&tab=applications"
                className="font-semibold text-[#0D9488] underline"
              >
                Recruitment → Applications
              </a>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={() => openEditor(null, "details")}
            className="flex items-center gap-2 px-4 py-2.5 bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold rounded-xl transition-all"
          >
            <PlusCircle size={16} />
            Add Job
          </button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      )}

      {showEditor && (
        <JobFormEditor
          key={`${editingJob?.id || "new"}-${editorTab}`}
          initialJob={editingJob}
          initialTab={editorTab}
          otherJobs={items.map((j) => ({
            id: j.id,
            title: j.title,
            application_form_config: j.application_form_config ?? null,
          }))}
          onSave={async ({ job, formConfig, formTouched, expectedFormVersion }) => {
            const res = await saveCmsCareerJobAction({
              id: job.id,
              title: job.title,
              type: job.type,
              department: job.department,
              location: job.location,
              compensation_type: job.compensation_type,
              workplace_type: job.workplace_type,
              description: job.description,
              responsibilities: job.responsibilities,
              requirements: job.requirements,
              application_deadline: job.application_deadline
                ? new Date(`${job.application_deadline}T23:59:59+05:00`).toISOString()
                : null,
              status: job.status,
              rating_scale_max: job.rating_scale_max,
              application_form_config: formConfig,
              formTouched,
              expectedFormVersion,
            });
            if (!res.ok) {
              return { ok: false, error: res.error || "Unable to save vacancy." };
            }
            setShowEditor(false);
            setEditingJob(null);
            await loadData();
            return { ok: true };
          }}
          onCancel={() => {
            setShowEditor(false);
            setEditingJob(null);
          }}
        />
      )}

      <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-gray-500">Loading...</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-[#64748B] uppercase tracking-wider">Position</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-[#64748B] uppercase tracking-wider">Department</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-[#64748B] uppercase tracking-wider">Location</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-[#64748B] uppercase tracking-wider">Status</th>
                  <th className="text-right py-3 px-4 text-xs font-semibold text-[#64748B] uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => (
                  <tr key={item.id || i} className="border-b border-[#F8FAFC] hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 text-[#0F172A] font-medium">
                      <div>{item.title}</div>
                      <div className="text-xs text-[#64748B]">{item.type}</div>
                    </td>
                    <td className="py-3 px-4 text-[#64748B]">{item.department}</td>
                    <td className="py-3 px-4 text-[#64748B]">{item.location}</td>
                    <td className="py-3 px-4 text-[#64748B]">{item.status}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditor(item, "details")}
                          className="rounded-lg border px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                        >
                          Edit job
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditor(item, "form")}
                          className="rounded-lg border border-[#0D9488]/40 bg-[#F0FDFA] px-2.5 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]"
                        >
                          Edit application form
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditor(item, "preview")}
                          className="rounded-lg border px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                        >
                          Preview form
                        </button>
                        <a
                          href={`/dashboard/workspaces/executive?section=recruitment&tab=applications&job=${item.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F766E]"
                        >
                          <Users size={12} /> View applications
                        </a>
                        {item.status !== "Archived" && (
                          <button
                            type="button"
                            onClick={() => handleArchive(item.id)}
                            aria-label="Archive job"
                            className="p-1.5 rounded-lg hover:bg-red-50 text-[#EF4444]"
                          >
                            <Archive size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center py-6 text-gray-500">
                      No jobs found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
