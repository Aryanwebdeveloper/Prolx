"use client";

import { useActionState, useState } from "react";
import { Archive, CalendarCheck2, ShieldAlert, Sliders, UserCheck } from "lucide-react";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import { Choice, Field } from "@/components/prolx-os/records";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export type AttendancePolicyConfig = {
  commencement_date?: string;
  reset_generation?: number;
  auto_absence_enabled?: boolean;
  absence_grace_minutes?: number;
  late_grace_minutes?: number;
  half_day_minutes?: number;
  gps_verification_required?: boolean;
  entry_radius_m?: number;
  exit_radius_m?: number;
  locked_before_date?: string | null;
};

const initialState: MutationState = {};

export function HrManualAttendancePanel({
  grant,
  employees,
}: {
  grant: WorkspaceGrant;
  employees: { value: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(mutateWorkspace, initialState);
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
      <div className="flex items-center gap-2">
        <UserCheck size={18} className="text-[#008C83]" aria-hidden="true" />
        <div>
          <h2 className="text-base font-semibold text-foreground">HR Manual Attendance &amp; Absence Correction</h2>
          <p className="text-xs text-muted-foreground">
            Mark individual attendance, record approved WFH/field work, or override an automatic absence with audit history.
          </p>
        </div>
      </div>

      {employees.length === 0 ? (
        <p className="text-sm text-muted-foreground">No active employees found in this organization.</p>
      ) : (
        <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:items-end">
          <input type="hidden" name="org" value={grant.organization_id} />
          <input type="hidden" name="workspace" value={grant.workspace} />
          <input type="hidden" name="department" value={grant.department_id ?? ""} />
          <input type="hidden" name="intent" value="hr-mark-attendance" />

          <Choice label="Employee" name="profile" options={employees} />
          <Field label="Date" name="date" type="date" value={todayIso} required />
          <Choice
            label="Classification"
            name="status"
            options={[
              { value: "present", label: "Present" },
              { value: "late", label: "Late" },
              { value: "half_day", label: "Half Day" },
              { value: "absent", label: "Absent" },
            ]}
          />
          <Choice
            label="Work arrangement"
            name="workMode"
            options={[
              { value: "office", label: "Office" },
              { value: "wfh", label: "Work From Home" },
              { value: "field", label: "Field Work" },
              { value: "remote", label: "Approved Remote" },
            ]}
          />
          <Field label="Check-in time (PKT)" name="checkIn" type="time" value="09:00" />
          <Field label="Check-out time (PKT)" name="checkOut" type="time" value="18:00" />
          <div className="sm:col-span-2 lg:col-span-3">
            <Field label="Reason / evidence note (min 5 chars)" name="reason" required minLength={5} placeholder="e.g. Verified client-site visit / correcting auto-absence" />
          </div>

          <div className="col-span-full">
            <Button type="submit" disabled={pending} size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
              {pending ? "Saving..." : "Save Attendance Record"}
            </Button>
          </div>
          {state.error && <p role="alert" className="col-span-full text-sm text-destructive">{state.error}</p>}
          {state.success && <p role="status" className="col-span-full text-sm text-emerald-700 dark:text-emerald-300">{state.success}</p>}
        </form>
      )}
    </section>
  );
}

export function AttendancePolicyAndResetPanel({
  grant,
  policy,
}: {
  grant: WorkspaceGrant;
  policy: AttendancePolicyConfig;
}) {
  const [policyState, policyAction, policyPending] = useActionState(mutateWorkspace, initialState);
  const [resetState, resetAction, resetPending] = useActionState(mutateWorkspace, initialState);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders size={18} className="text-[#008C83]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-foreground">Attendance Settings &amp; Commencement</h2>
              <p className="text-xs text-muted-foreground">
                Generation #{policy.reset_generation ?? 1} · Commencement: {policy.commencement_date ?? "2026-12-03"} (PKT)
              </p>
            </div>
          </div>
        </div>

        <form action={policyAction} className="grid gap-3 sm:grid-cols-2 sm:items-end">
          <input type="hidden" name="org" value={grant.organization_id} />
          <input type="hidden" name="workspace" value={grant.workspace} />
          <input type="hidden" name="department" value={grant.department_id ?? ""} />
          <input type="hidden" name="intent" value="attendance-policy" />

          <Field label="Commencement date" name="commencementDate" type="date" value={policy.commencement_date ?? "2026-12-03"} required />
          <Choice
            label="Automatic absence marking"
            name="autoAbsence"
            value={String(policy.auto_absence_enabled ?? true)}
            options={[
              { value: "true", label: "Enabled" },
              { value: "false", label: "Disabled" },
            ]}
          />
          <Field label="Absence grace (min after shift)" name="absenceGrace" type="number" value={String(policy.absence_grace_minutes ?? 60)} required />
          <Field label="Late arrival grace (min)" name="lateGrace" type="number" value={String(policy.late_grace_minutes ?? 15)} required />
          <Field label="Half-day threshold (min)" name="halfDayMinutes" type="number" value={String(policy.half_day_minutes ?? 240)} required />
          <Field label="Payroll lock before date" name="lockedBefore" type="date" value={policy.locked_before_date ?? undefined} />
          <Field label="Entry geofence (m)" name="entryRadius" type="number" value={String(policy.entry_radius_m ?? 150)} required />
          <Field label="Exit geofence (m)" name="exitRadius" type="number" value={String(policy.exit_radius_m ?? 200)} required />
          <input type="hidden" name="gpsRequired" value={String(policy.gps_verification_required ?? false)} />

          <div className="col-span-full">
            <Button type="submit" disabled={policyPending} size="sm" variant="outline">
              <CalendarCheck2 size={14} className="mr-1.5" aria-hidden="true" />
              {policyPending ? "Updating..." : "Save Attendance Policy"}
            </Button>
          </div>
          {policyState.error && <p role="alert" className="col-span-full text-sm text-destructive">{policyState.error}</p>}
          {policyState.success && <p role="status" className="col-span-full text-sm text-emerald-700 dark:text-emerald-300">{policyState.success}</p>}
        </form>
      </section>

      <section className="rounded-xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm dark:border-amber-900/50 dark:bg-amber-950/20 space-y-4">
        <div className="flex items-center gap-2">
          <Archive size={18} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-foreground">Controlled Attendance Reset &amp; Archival</h2>
            <p className="text-xs text-muted-foreground">
              Safely archives legacy v1 &amp; pre-commencement records into backup storage without deleting employees, leave, or payroll.
            </p>
          </div>
        </div>

        <form action={resetAction} className="grid gap-3 sm:grid-cols-2 sm:items-end">
          <input type="hidden" name="org" value={grant.organization_id} />
          <input type="hidden" name="workspace" value={grant.workspace} />
          <input type="hidden" name="department" value={grant.department_id ?? ""} />
          <input type="hidden" name="intent" value="attendance-reset" />

          <Field label="New commencement date" name="commencementDate" type="date" value={policy.commencement_date ?? "2026-12-03"} required />
          <Choice
            label="Today's active v2 sessions"
            name="preserveToday"
            value="true"
            options={[
              { value: "true", label: "Preserve valid today check-ins" },
              { value: "false", label: "Archive all including today" },
            ]}
          />
          <div className="col-span-full">
            <label className="grid gap-1 text-xs font-medium text-foreground">
              <span>Reset authorization note</span>
              <Input name="reason" defaultValue="Fresh attendance period commencement (3 Dec 2026)" required minLength={5} className="h-9 bg-background" />
            </label>
          </div>

          <label className="col-span-full flex items-start gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={confirmReset}
              onChange={(e) => setConfirmReset(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-input"
            />
            <span>
              I confirm archiving pre-commencement &amp; legacy attendance records into <code>attendance_archive</code> and starting generation #{(policy.reset_generation ?? 1) + 1}.
            </span>
          </label>

          <div className="col-span-full">
            <Button type="submit" disabled={resetPending || !confirmReset} size="sm" variant="destructive">
              <ShieldAlert size={14} className="mr-1.5" aria-hidden="true" />
              {resetPending ? "Archiving..." : "Execute Safe Attendance Reset"}
            </Button>
          </div>
          {resetState.error && <p role="alert" className="col-span-full text-sm text-destructive">{resetState.error}</p>}
          {resetState.success && <p role="status" className="col-span-full text-sm text-emerald-700 dark:text-emerald-300">{resetState.success}</p>}
        </form>
      </section>
    </div>
  );
}

