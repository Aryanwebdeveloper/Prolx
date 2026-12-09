import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, XCircle } from "lucide-react";
import type { OrgReadinessStatus, OrgSetupCheckItem } from "@/app/dashboard/workspaces/org-actions";
import { workspacePath, type WorkspaceGrant } from "@/lib/prolx-os/workspaces";

const STATUS_STYLES: Record<OrgReadinessStatus, { badge: string; Icon: typeof CheckCircle2 }> = {
  Complete: {
    badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    Icon: CheckCircle2,
  },
  "Partially Configured": {
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    Icon: Clock,
  },
  "Action Required": {
    badge: "bg-red-100 text-red-800 border-red-200",
    Icon: AlertCircle,
  },
  "Not Configured": {
    badge: "bg-slate-100 text-slate-700 border-slate-200",
    Icon: XCircle,
  },
};

export function OrganizationSetupReadiness({
  grant,
  overallStatus,
  checks,
  legacyPreview,
}: {
  grant: WorkspaceGrant;
  overallStatus: OrgReadinessStatus;
  checks: OrgSetupCheckItem[];
  legacyPreview?: {
    legacyDepartmentId: string;
    legacyDepartmentName: string;
    suggestedPrimaryName: string;
    employeeCount: number;
    teamCount: number;
  }[];
}) {
  const overall = STATUS_STYLES[overallStatus];
  const OverallIcon = overall.Icon;

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Organization Setup Status</h3>
          <p className="text-xs text-muted-foreground">
            Live readiness across departments, heads, teams, member assignments, offices, schedules, and role grants.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${overall.badge}`}
        >
          <OverallIcon className="h-3.5 w-3.5" />
          {overallStatus}
        </span>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {checks.map((item) => {
          const st = STATUS_STYLES[item.status];
          const Icon = st.Icon;
          return (
            <div key={item.key} className="flex flex-col justify-between rounded-xl border p-3 text-xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{item.label}</span>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.badge}`}
                  >
                    <Icon className="h-3 w-3" />
                    {item.status}
                  </span>
                </div>
                <p className="mt-1 text-muted-foreground">{item.summary}</p>
              </div>
              {item.actionSection && item.actionLabel && item.status !== "Complete" && (
                <Link
                  href={workspacePath(grant, item.actionSection)}
                  className="mt-2 inline-block text-[11px] font-semibold text-[#008C83] hover:underline"
                >
                  {item.actionLabel} →
                </Link>
              )}
            </div>
          );
        })}
      </div>

      {legacyPreview && legacyPreview.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs">
          <p className="font-semibold text-amber-950">
            Legacy Department Consolidation Preview (Read-Only — No Departments Deleted)
          </p>
          <p className="mt-0.5 text-amber-900/80">
            The following legacy departments overlap the four primary Prolx departments. Review before manually reassigning:
          </p>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {legacyPreview.map((item) => (
              <div
                key={item.legacyDepartmentId}
                className="flex items-center justify-between rounded-lg border border-amber-200/80 bg-white px-2.5 py-1.5"
              >
                <span className="font-medium text-foreground">
                  {item.legacyDepartmentName} ({item.employeeCount} emp, {item.teamCount} teams)
                </span>
                <span className="text-[11px] text-[#008C83] font-semibold">
                  → {item.suggestedPrimaryName}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
