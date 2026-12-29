import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  Calendar,
  CheckSquare,
  FolderKanban,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { buildRecruitmentPath } from "@/lib/prolx-os/recruitment";
import { getRecruitmentWorkspaceBundleAction } from "@/app/recruitment-actions";
import { createClient } from "@/../supabase/server";
import { AccessManager, type AccessAccount, type RoleAssignmentRow } from "@/components/prolx-os/access-manager";
import { PeopleManagement } from "@/components/prolx-os/people-management";
import { getPeopleDirectoryAction, getPeopleStatsAction } from "@/app/dashboard/workspaces/people-actions";
import { AnalyticsCharts, type AnalyticsBundle } from "@/components/prolx-os/analytics-charts";
import {
  AttendancePolicyAndResetPanel,
  HrManualAttendancePanel,
  type AttendancePolicyConfig,
} from "@/components/prolx-os/attendance-admin-controls";
import {
  AttendanceCommandCenter,
  type OpenBreakState,
  type TodayAttendanceState,
  type UnresolvedSessionItem,
} from "@/components/prolx-os/attendance-command-center";
import { AttendanceTimeline } from "@/components/prolx-os/attendance-timeline";
import { HrLiveAttendanceBoard, type LiveAttendancePayload } from "@/components/prolx-os/hr-live-attendance";
import { CmsHub } from "@/components/prolx-os/cms-hub";
import { DocumentsHub } from "@/components/prolx-os/documents-hub";
import { LeaveEmployeeDashboard } from "@/components/prolx-os/leave-employee-dashboard";
import { LeaveHrDashboard } from "@/components/prolx-os/leave-hr-dashboard";
import type { LeaveDashboardPayload } from "@/lib/prolx-os/leave";
import { EmployeeDirectory } from "@/components/prolx-os/employee-directory";
import { MyWorkLocationsPanel, type WorkLocationRequestRow } from "@/components/prolx-os/work-location-manager";
import { LegacyReconciliationQueue, type LegacyAttendanceQueueRow } from "@/components/prolx-os/legacy-reconciliation";
import type { NotificationItem } from "@/components/prolx-os/notification-center";
import type { OfficeGeofence } from "@/components/prolx-os/offline-attendance-panel";
import { ProfileSection, type UserCertificateRow, type UserIssuedLetterRow } from "@/components/prolx-os/profile-section";
import { Choice, Field, labelStatus, Panel, Records } from "@/components/prolx-os/records";
import { StaffOverview, type StaffOverviewPayload } from "@/components/prolx-os/staff-overview";
import { ErrorState, MetricCard, PageHeader, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { WorkspaceForm } from "@/components/prolx-os/workspace-controls";
import { renderWorkspaceOverview } from "@/components/prolx-os/workspace-overviews";
import { WorkspaceShell, type Section } from "@/components/prolx-os/workspace-shell";
import { Button } from "@/components/ui/button";
import {
  invoiceTransitions,
  isWorkspace,
  leadStages,
  projectStatuses,
  taskTransitions,
  workspacePath,
  type InvoiceStatus,
  type Workspace,
  type WorkspaceGrant,
} from "@/lib/prolx-os/workspaces";
import { renderExtendedSection } from "./extended-sections";
import { resolveCurrentUserAccess } from "@/lib/prolx-os/workspace-permissions";

const workspaceSections: Record<Workspace, readonly Section[]> = {
  executive: [
    "overview", "organization", "directory", "access", "projects", "milestones", "tasks",
    "standups", "timesheets", "attendance", "corrections", "schedules", "leave",
    "recruitment", "onboarding", "performance", "assets", "leads", "deals",
    "invoices", "expenses", "payroll", "tickets", "messages", "documents", "cms", "audit", "jobs", "profile",
  ],
  hr: ["overview", "directory", "organization", "attendance", "corrections", "schedules", "leave", "recruitment", "onboarding", "performance", "assets", "documents", "messages", "profile"],
  management: ["overview", "projects", "milestones", "tasks", "standups", "timesheets", "organization", "performance", "tickets", "messages", "profile"],
  team: ["overview", "tasks", "projects", "milestones", "standups", "timesheets", "performance", "messages", "profile"],
  staff: ["overview", "attendance", "corrections", "tasks", "projects", "standups", "timesheets", "leave", "schedules", "performance", "payroll", "messages", "profile"],
  client: ["overview", "projects", "milestones", "invoices", "tickets", "messages", "profile"],
  sales: ["overview", "leads", "deals", "messages", "profile"],
  finance: ["overview", "invoices", "expenses", "payroll", "timesheets", "messages", "profile"],
};

type Account = AccessAccount;
type Project = { id: string; name: string; department: string; status: string; due_date: string | null; task_count: number; completed_tasks: number };
type Attendance = { id: string; employee: string; business_date: string; check_in: string | null; check_out: string | null; engine_version: number; on_break: boolean; recorded_minutes: number | null };
type Task = { id: string; title: string; project: string; assignee: string; status: string; due_date: string | null };
type Lead = { id: string; name: string; email: string; source: string | null; stage: string };
type Invoice = { id: string; client: string | null; status: InvoiceStatus; issue_date: string; due_date: string | null; total: number };
type LeaveType = { id: string; name: string; tracks_balance: boolean; available_hours: number | null };
type LeaveRequest = { id: string; employee: string | null; is_own: boolean; leave_type: string; starts_on: string; ends_on: string; hours: number; status: string };

const options = (values: readonly string[]) => values.map((value) => ({ value, label: labelStatus(value) }));
const timeFormat = new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" });
const formatTime = (time: string | null) => (time ? timeFormat.format(new Date(time)) : null);
const fmtAmount = new Intl.NumberFormat("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<{
    org?: string;
    department?: string;
    section?: string;
    q?: string;
    page?: string;
    tab?: string;
    job?: string;
    stage?: string;
    type?: string;
    reviewer?: string;
    rating?: string;
    range?: string;
    app?: string;
  }>;
}) {
  const [{ workspace }, requested] = await Promise.all([params, searchParams]);
  if (!isWorkspace(workspace)) notFound();

  const supabase = await createClient();
  const access = await resolveCurrentUserAccess();
  if (!access) redirect("/sign-in");
  if (access.profile?.status !== "active") redirect("/dashboard");
  const assignedOfficeId = access.assignedOfficeId;
  const isSuperAdmin = access.isSuperAdmin;

  const user = { id: access.userId, email: access.email ?? undefined };
  const profileResult = { data: access.profile };
  const grants = access.grants;

  const selectedGrant =
    grants.find(
      (item) =>
        item.workspace === workspace &&
        (requested.org === undefined || item.organization_id === requested.org) &&
        (requested.department !== undefined ? item.department_id === requested.department : item.department_id === null)
    ) ??
    grants.find(
      (item) =>
        item.workspace === workspace &&
        (requested.org === undefined || item.organization_id === requested.org)
    );
  if (!selectedGrant) {
    if (grants.length > 0) {
      redirect(workspacePath(grants[0]));
    }
    redirect("/dashboard");
  }
  const grant: WorkspaceGrant = selectedGrant;

  const sections = workspaceSections[workspace];
  const section = sections.find((item) => item === requested.section) ?? sections[0];
  const path = workspacePath(grant, section);
  const query = typeof requested.q === "string" ? requested.q.trim().slice(0, 100) : "";
  const page = typeof requested.page === "string" && /^\d{1,5}$/.test(requested.page) ? Math.max(1, Number(requested.page)) : 1;
  const scope = { p_org: grant.organization_id, p_workspace: workspace };
  const scopedPage = { ...scope, p_offset: (page - 1) * 25, p_search: query };
  const departmentScope = { ...scope, p_department: grant.department_id };

  const [resultDepartments, notificationsResult] = await Promise.all([
    supabase.from("departments").select("id, name, organization_id").is("archived_at", null).order("name"),
    supabase.rpc("prolx_notifications", { p_org: grant.organization_id }),
  ]);

  const notifications = (notificationsResult.data ?? []) as NotificationItem[];
  const departments = (resultDepartments.data ?? []).filter(
    (item) => item.organization_id === grant.organization_id && (workspace !== "team" || grant.department_id === item.id)
  );
  const departmentNames: Record<string, string> = Object.fromEntries(
    (resultDepartments.data ?? []).map((item) => [item.id, item.name])
  );
  const departmentOptions = departments.map((item) => ({ value: item.id, label: item.name }));
  const managers = ["executive", "management", "team"].includes(workspace);
  const userName = profileResult.data?.full_name || user.email?.split("@")[0] || "Team Member";

  async function contents() {
    if (section === "overview") {
      if (workspace === "executive") {
        const [{ data, error }, analyticsRes, recRes] = await Promise.all([
          supabase.rpc("prolx_executive_metrics", { p_org: scope.p_org }),
          supabase.rpc("prolx_analytics_bundle", departmentScope),
          getRecruitmentWorkspaceBundleAction(grant.organization_id, "executive"),
        ]);
        const newApplicationsCount = recRes.data?.kpis.newApplications ?? 0;
        const totalApplicationsCount = recRes.data?.kpis.totalApplications ?? 0;
        if (error || !data) {
          return (
            <ErrorState
              title="Executive metrics could not be loaded"
              description="Unable to retrieve organization KPIs right now."
              retryHref={path}
              diagnosticCode={error?.code}
            />
          );
        }
        return (
          <div className="space-y-6">
            <PageHeader
              title="Executive Command Center"
              description="Organization-wide operations, workforce attendance, delivery pipeline, and financial health."
              actions={
                <>
                  {profileResult.data?.role === "admin" && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={workspacePath(grant, "cms")}>Website CMS &amp; Accounts</Link>
                    </Button>
                  )}
                  <Button asChild size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
                    <Link href={workspacePath(grant, "access")}>
                      <ShieldCheck size={14} className="mr-1.5" aria-hidden="true" />
                      Manage Access
                    </Link>
                  </Button>
                </>
              }
            />

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="New applications"
                value={newApplicationsCount}
                subtitle={`${totalApplicationsCount} total`}
                icon={UserPlus}
                accent="brand"
                href={buildRecruitmentPath(grant, { tab: "applications", stage: newApplicationsCount > 0 ? "new" : "all" })}
              />
              <MetricCard label="Active employees" value={data.activeEmployees} icon={Users} accent="hr" href={workspacePath(grant, "directory")} />
              <MetricCard label="Open projects" value={data.openProjects} icon={FolderKanban} accent="projects" href={workspacePath(grant, "projects")} />
              <MetricCard label="Overdue tasks" value={data.overdueTasks} icon={CheckSquare} accent="danger" href={workspacePath(grant, "tasks")} />
              <MetricCard label="Open leads" value={data.openLeads} icon={BarChart3} accent="brand" href={workspacePath(grant, "leads")} />
              <MetricCard label="Pending leave" value={data.pendingLeave} icon={Calendar} accent="warning" href={workspacePath(grant, "leave")} />
              <MetricCard label="Attendance exceptions" value={data.needsAttendanceReview} icon={AlertTriangle} accent="attendance" href={workspacePath(grant, "attendance")} />
            </div>

            {analyticsRes.data && <AnalyticsCharts bundle={analyticsRes.data as AnalyticsBundle} />}
          </div>
        );
      }

      if (workspace === "staff") {
        const [overviewRes, officesDirectRes, officesRpcRes, unresolvedRes] = await Promise.all([
          supabase.rpc("prolx_staff_overview", { p_org: grant.organization_id }),
          supabase
            .from("offices")
            .select("id, name, address, latitude, longitude, entry_radius_m, exit_radius_m, gps_accuracy_m, active")
            .eq("organization_id", grant.organization_id)
            .eq("active", true)
            .order("name"),
          supabase.rpc("prolx_offices", scope),
          supabase.rpc("prolx_legacy_attendance_queue", { ...scope, p_offset: 0 }),
        ]);
        const resolvedOffices = ((officesDirectRes.data && officesDirectRes.data.length > 0
          ? officesDirectRes.data
          : officesRpcRes.data) ?? []) as OfficeGeofence[];

        if (overviewRes.error || !overviewRes.data) {
          // Graceful fallback if 202612030016 migration is not yet applied on live DB
          const [{ data: attRows, error: attErr }] = await Promise.all([
            supabase.rpc("prolx_attendance", { ...scope, p_offset: 0 }),
          ]);
          if (attErr) {
            return (
              <ErrorState
                title="Staff overview unavailable"
                description="We could not load your personal workspace data."
                retryHref={path}
                diagnosticCode={overviewRes.error?.code ?? attErr.code}
              />
            );
          }
          const rows = (attRows ?? []) as Attendance[];
          const todayIso = new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Karachi"});
          const todayRow = rows.find(r=>r.engine_version===2&&r.check_in&&!r.check_out)??rows.find((r) => r.business_date === todayIso) ?? null;
          const fallbackOverview: StaffOverviewPayload = {
            today: todayRow
              ? {
                id: todayRow.id,
                date: todayRow.business_date,
                check_in: todayRow.check_in,
                check_out: todayRow.check_out,
                status: "present",
                tracking_status: null,
                engine_version: todayRow.engine_version,
                recorded_minutes: todayRow.recorded_minutes ?? 0,
              }
              : null,
            openBreak: todayRow?.on_break ? { id: todayRow.id, break_type: "personal", started_at: todayRow.check_in ?? new Date().toISOString() } : null,
            unresolvedLegacyCount: rows.filter((r) => r.engine_version === 1 && r.check_in && !r.check_out).length,
            weeklyHours: [],
            monthlyStats: { presentDays: 0, lateDays: 0, absentDays: 0, totalMinutes: 0 },
            leaveBalances: [],
            upcomingHolidays: [],
            tasks: [],
            unreadNotifications: notifications.filter((n) => !n.is_read).length,
            schedule: null,
          };
          return (
            <StaffOverview
              grant={grant}
              userName={userName}
              overview={fallbackOverview}
              offices={resolvedOffices}
              assignedOfficeId={assignedOfficeId}
              unresolvedSessions={[]}
            />
          );
        }

        return (
          <StaffOverview
            grant={grant}
            userName={userName}
            overview={overviewRes.data as StaffOverviewPayload}
            offices={resolvedOffices}
            assignedOfficeId={assignedOfficeId}
            unresolvedSessions={(unresolvedRes.data ?? []) as UnresolvedSessionItem[]}
          />
        );
      }

      return renderWorkspaceOverview({ workspace: grant.workspace, grant, supabase, path });
    }

    if (section === "profile") {
      const [empRes, certsRes, lettersRes, profExtraRes] = await Promise.all([
        supabase.from("employees").select("department_id, designation, employee_code").eq("profile_id", user!.id).maybeSingle(),
        supabase.from("certificates").select("id, title, recipient_name, issue_date, expiry_date, status, category").eq("user_id", user!.id).order("issue_date", { ascending: false }),
        supabase.from("company_letters").select("id, subject, letter_type, category, recipient_name, recipient_email, content, approval_status, issued_at, verification_token, branding_snapshot").eq("recipient_id", user!.id).in("approval_status", ["issued", "revoked", "superseded"]).order("issued_at", { ascending: false }),
        supabase.from("profiles").select("employee_id").eq("id", user!.id).maybeSingle(),
      ]);
      return (
        <>
          <PageHeader title="Profile & Documents" description="Your Prolx Limited identity, role details, issued letters, and credentials." />
          <ProfileSection
            fullName={profileResult.data?.full_name ?? null}
            email={user!.email ?? null}
            avatarUrl={profileResult.data?.avatar_url ?? null}
            role={profileResult.data?.role ?? workspace}
            status={profileResult.data?.status ?? "active"}
            departmentName={empRes.data?.department_id ? departmentNames[empRes.data.department_id] : null}
            designation={empRes.data?.designation ?? null}
            employeeCode={empRes.data?.employee_code ?? profExtraRes.data?.employee_id ?? null}
            certificates={(certsRes.data ?? []) as UserCertificateRow[]}
            issuedLetters={(lettersRes.data ?? []) as UserIssuedLetterRow[]}
          />
        </>
      );
    }

    if (section === "jobs") {
      const [{ data, error }, attMetricsRes] = await Promise.all([
        supabase
          .from("job_runs")
          .select("id, job_name, status, started_at, finished_at, processed_count, error_code")
          .order("started_at", { ascending: false })
          .order("id", { ascending: false })
          .range((page - 1) * 25, page * 25),
        supabase.rpc("prolx_system_attendance_metrics", { p_org: grant.organization_id }),
      ]);
      const attMetrics = (attMetricsRes.data ?? {}) as {
        active_sessions?: number;
        stale_verifications?: number;
        unverified_sessions?: number;
        recent_events_1h?: number;
        quarantined_events?: number;
        open_intervals?: number;
      };
      return (
        <>
          <PageHeader title="System & Background Jobs" description="Database health, attendance engine telemetry, scheduled automation status, and manual job triggers." />
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border bg-card p-3.5 shadow-sm">
              <p className="text-[11px] text-muted-foreground">Active Sessions</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{attMetrics.active_sessions ?? 0}</p>
            </div>
            <div className="rounded-xl border bg-card p-3.5 shadow-sm">
              <p className="text-[11px] text-muted-foreground">Open Intervals</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{attMetrics.open_intervals ?? 0}</p>
            </div>
            <div className="rounded-xl border bg-card p-3.5 shadow-sm">
              <p className="text-[11px] text-muted-foreground">Events (1h)</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{attMetrics.recent_events_1h ?? 0}</p>
            </div>
            <div className="rounded-xl border bg-card p-3.5 shadow-sm">
              <p className="text-[11px] text-muted-foreground">Stale Evidence</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-amber-600">{attMetrics.stale_verifications ?? 0}</p>
            </div>
            <div className="rounded-xl border bg-card p-3.5 shadow-sm">
              <p className="text-[11px] text-muted-foreground">Unverified Sessions</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-amber-600">{attMetrics.unverified_sessions ?? 0}</p>
            </div>
            <div className="rounded-xl border bg-card p-3.5 shadow-sm">
              <p className="text-[11px] text-muted-foreground">Quarantined Events</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{attMetrics.quarantined_events ?? 0}</p>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="System health & integrations">
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-muted-foreground">Database</dt><dd className="font-medium text-emerald-700 dark:text-emerald-300">Connected (Supabase RLS)</dd></div>
                <div><dt className="text-muted-foreground">Transactional email</dt><dd className="font-medium">{process.env.RESEND_API_KEY ? "Resend configured" : "Not configured"}</dd></div>
                <div><dt className="text-muted-foreground">Cron secret</dt><dd className="font-medium">{process.env.CRON_SECRET ? "Protected" : "Unset"}</dd></div>
                <div><dt className="text-muted-foreground">Business timezone</dt><dd className="font-medium">Asia/Karachi</dd></div>
              </dl>
            </Panel>
            <Panel title="Run background job manually">
              <WorkspaceForm grant={grant} intent="trigger-job" label="Run job now">
                <Choice label="Job" name="job" options={[{ value: "attendance-sweep", label: "Attendance exception sweep" }, { value: "publish-blog", label: "Publish scheduled blog posts" }, { value: "absence-check", label: "Daily absence reconciliation" }, { value: "leave-renewal", label: "Monthly leave renewal & auto-allocation" }]} />
              </WorkspaceForm>
            </Panel>
          </div>
          <Records
            title="Execution history"
            headers={["Job", "Status", "Started", "Finished", "Processed", "Error code"]}
            error={!!error}
            path={path}
            page={page}
            hasMore={(data?.length ?? 0) > 25}
            exportFilename="job-runs"
            rows={(data ?? []).slice(0, 25).map((row) => ({
              id: String(row.id),
              cells: [row.job_name, <StatusBadge key={row.id} status={row.status} />, formatTime(row.started_at), formatTime(row.finished_at), row.processed_count, row.error_code],
            }))}
          />
        </>
      );
    }

    if (section === "leave") {
      const personal = workspace === "staff";
      const isLeaveAdmin = workspace === "executive" || workspace === "hr";
      const [leaveRes, scheduleRes] = await Promise.all([
        supabase.rpc("prolx_leave_dashboard_data", { ...scope, p_year: new Date().getFullYear() }),
        supabase.from("work_schedules").select("working_days, daily_minutes").eq("organization_id", grant.organization_id).eq("is_default", true).maybeSingle(),
      ]);

      const workingDays = (scheduleRes.data?.working_days as number[] | null) ?? [1, 2, 3, 4, 5];
      const dailyMinutes = (scheduleRes.data?.daily_minutes as number | null) ?? 480;

      const describeLeaveError = () => {
        const code = leaveRes.error?.code;
        const msg = leaveRes.error?.message || "";
        if (!isLeaveAdmin) {
          if (code === "42501") return "You do not have permission to access this leave workspace.";
          return "Your leave records are temporarily unavailable. Please try again or contact HR.";
        }
        if (code === "42703") return `Database column mismatch (${msg || "42703"}). Apply the latest runtime fix migration (202612030024_prolx_leave_v2_runtime_fix.sql).`;
        if (code === "42P01") return `Missing leave database table (${msg || "42P01"}). Verify Leave Management 2.0 migrations.`;
        if (code === "42883" || code === "PGRST202") return `Leave RPC function missing or not yet in API schema cache (${code}).`;
        if (code === "42501") return `Insufficient privilege for Leave Management (${msg || "42501"}).`;
        return msg || "Leave Management data could not be loaded from Supabase.";
      };

      return (
        <>
          <PageHeader
            title="Leave Management"
            description={
              personal
                ? "View your leave entitlement ledger, automatic schedule calculations, and applications."
                : "HR Leave Command Center: policies, allocations, approvals, balances, and compliance."
            }
          />
          {leaveRes.error || !leaveRes.data ? (
            <ErrorState
              title="Leave Management 2.0 could not be loaded"
              description={describeLeaveError()}
              retryHref={path}
              diagnosticCode={leaveRes.error?.code}
            />
          ) : personal ? (
            <LeaveEmployeeDashboard
              orgId={grant.organization_id}
              data={leaveRes.data as LeaveDashboardPayload}
              workingDays={workingDays}
              dailyMinutes={dailyMinutes}
            />
          ) : (
            <LeaveHrDashboard
              orgId={grant.organization_id}
              workspace={workspace}
              data={leaveRes.data as LeaveDashboardPayload}
              dailyMinutes={dailyMinutes}
            />
          )}
        </>
      );
    }

    if (section === "access") {
      redirect(workspacePath(grant, "directory"));
    }

    if (section === "directory") {
      const [dirRes, statsRes, teamsRes, officesRes, schedulesRes, managersRes] = await Promise.all([
        getPeopleDirectoryAction({ orgId: grant.organization_id, workspace, tab: "active", search: query, page }),
        getPeopleStatsAction(grant.organization_id, workspace),
        supabase.from("teams").select("id, name, department_id").eq("organization_id", grant.organization_id).is("archived_at", null).order("name"),
        supabase.from("offices").select("id, name").eq("organization_id", grant.organization_id).eq("active", true).order("name"),
        supabase.from("work_schedules").select("id, name").eq("organization_id", grant.organization_id).order("name"),
        supabase.from("profiles").select("id, full_name").eq("status", "active").neq("role", "client").order("full_name"),
      ]);
      return (
        <div className="space-y-6">
          <PageHeader
            title="People Management"
            description="Centralized user lifecycle, employee directory, department assignments, multi-role access, and public team profiles."
          />
          <PeopleManagement
            grant={grant}
            currentUserId={user!.id}
            canGrantWorkspaces={isSuperAdmin}
            initialRows={dirRes.rows}
            initialTotalCount={dirRes.totalCount}
            initialStats={statsRes.data ?? null}
            departments={departments.map((d) => ({ id: d.id, name: d.name }))}
            teams={(teamsRes.data ?? []) as { id: string; name: string; department_id: string }[]}
            managers={(managersRes.data ?? []).map((m) => ({ id: m.id, full_name: m.full_name || "Employee" }))}
            offices={(officesRes.data ?? []) as { id: string; name: string }[]}
            schedules={(schedulesRes.data ?? []) as { id: string; name: string }[]}
          />
        </div>
      );
    }

    if (section === "projects" || section === "tasks") {
      const projectQuery = supabase.rpc("prolx_projects", { ...scopedPage, p_department: grant.department_id });
      if (section === "projects") {
        const { data, error } = await projectQuery;
        const projects = (data ?? []) as Project[];
        const clientsResult = managers && workspace !== "team" ? await supabase.rpc("prolx_invoice_clients", { ...scope, p_search: "" }) : null;
        const clients = (clientsResult?.data ?? []) as { id: string; full_name: string | null; email: string | null }[];
        return (
          <>
            <PageHeader title="Projects" description="Active deliverables, progress tracking, and client visibility." />
            {managers && (
              <Panel title="New project">
                {departmentOptions.length ? (
                  <WorkspaceForm grant={grant} intent="project" label="Create project">
                    <Field label="Project name" name="name" required />
                    <Choice label="Department" name="destination" options={departmentOptions} value={grant.department_id ?? undefined} />
                    <Field label="Due date" name="due" type="date" />
                    {clients.length > 0 && <Choice label="Client visibility" name="client" optional="Internal only" options={clients.map((account) => ({ value: account.id, label: account.full_name || account.email || "Client" }))} />}
                  </WorkspaceForm>
                ) : (
                  <p className="text-sm text-muted-foreground">A department is required to create a project.</p>
                )}
              </Panel>
            )}
            <Records
              title="Project register"
              headers={["Project", "Department", "Status", "Due date", "Tasks completed", ...(managers ? ["Action"] : [])]}
              path={path}
              page={page}
              query={query}
              hasMore={projects.length > 25}
              error={!!error}
              rows={projects.slice(0, 25).map((row) => ({
                id: row.id,
                cells: [
                  row.name,
                  row.department,
                  <StatusBadge key={row.id} status={row.status} />,
                  row.due_date,
                  `${row.completed_tasks} / ${row.task_count}`,
                  ...(managers
                    ? [
                      <WorkspaceForm key={`f-${row.id}`} grant={grant} intent="project-status" label="Update" fields={{ id: row.id, before: row.status }} compact>
                        <Choice label="New status" name="status" options={options(projectStatuses.filter((state) => state !== row.status))} />
                      </WorkspaceForm>,
                    ]
                    : []),
                ],
              }))}
            />
          </>
        );
      }

      const [taskResult, availableProjects, assigneeResult] = await Promise.all([
        supabase.rpc("prolx_tasks", { ...scopedPage, p_department: grant.department_id }),
        managers ? supabase.rpc("prolx_projects", { ...departmentScope, p_search: "", p_offset: 0 }) : null,
        managers ? supabase.rpc("prolx_task_assignees", departmentScope) : null,
      ]);
      const tasks = (taskResult.data ?? []) as Task[];
      const projects = ((availableProjects?.data ?? []) as Project[]).filter((item) => item.status !== "complete");
      const assignees = (assigneeResult?.data ?? []) as { id: string; full_name: string; department_id: string }[];
      return (
        <>
          <PageHeader title="Tasks" description="Track task execution, review handoffs, and delivery deadlines." />
          {managers && (
            <Panel title="Assign a task">
              {projects.length && assignees.length ? (
                <WorkspaceForm grant={grant} intent="task" label="Create task">
                  <Field label="Task title" name="name" required />
                  <Choice label="Project" name="project" options={projects.map((item) => ({ value: item.id, label: `${item.name} · ${item.department}` }))} />
                  <Choice label="Employee in department" name="profile" options={assignees.map((item) => ({ value: item.id, label: `${item.full_name} · ${departmentNames[item.department_id] || "Department"}` }))} />
                  <Field label="Due date" name="due" type="date" />
                </WorkspaceForm>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <div>
                    <p className="font-medium">Task assignment prerequisites are missing:</p>
                    <ul className="mt-1 list-disc pl-5 text-xs">
                      {projects.length === 0 && <li>No open projects exist in this scope.</li>}
                      {assignees.length === 0 && <li>No active employees are assigned to a department yet.</li>}
                    </ul>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {projects.length === 0 && (
                      <Button asChild size="sm" variant="outline">
                        <Link href={workspacePath(grant, "projects")}>Create project</Link>
                      </Button>
                    )}
                    {assignees.length === 0 && ["executive", "hr"].includes(workspace) && (
                      <Button asChild size="sm" variant="outline">
                        <Link href={workspacePath(grant, "directory")}>Assign departments</Link>
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </Panel>
          )}
          <Records
            title="Task list"
            headers={["Task", "Project", "Assignee", "Status", "Due date", "Action"]}
            path={path}
            page={page}
            query={query}
            hasMore={tasks.length > 25}
            error={!!taskResult.error}
            rows={tasks.slice(0, 25).map((row) => {
              const transitions = (taskTransitions[row.status] ?? []).filter((state) => workspace !== "staff" || (state !== "done" && row.status !== "done"));
              return {
                id: row.id,
                cells: [
                  row.title,
                  row.project,
                  row.assignee,
                  <StatusBadge key={row.id} status={row.status} />,
                  row.due_date,
                  transitions.length ? (
                    <WorkspaceForm grant={grant} intent="task-status" label="Update" fields={{ id: row.id, before: row.status }} compact>
                      <Choice label="New status" name="status" options={options(transitions)} />
                    </WorkspaceForm>
                  ) : null,
                ],
              };
            })}
          />
        </>
      );
    }

    if (section === "leads") {
      const { data, error } = await supabase.rpc("prolx_leads", scopedPage);
      const leads = (data ?? []) as Lead[];
      return (
        <>
          <PageHeader title="Sales Pipeline" description="Track incoming leads, qualification stages, and deal conversions." />
          <Panel title="New lead">
            <WorkspaceForm grant={grant} intent="lead" label="Create lead">
              <Field label="Lead name" name="name" required />
              <Field label="Email" name="email" type="email" required />
              <Field label="Source" name="source" />
            </WorkspaceForm>
          </Panel>
          <Records
            title="Pipeline records"
            headers={["Lead", "Email", "Source", "Stage", "Action"]}
            path={path}
            page={page}
            query={query}
            hasMore={leads.length > 25}
            error={!!error}
            rows={leads.slice(0, 25).map((row) => ({
              id: row.id,
              cells: [
                row.name,
                row.email,
                row.source,
                <StatusBadge key={row.id} status={row.stage} />,
                <WorkspaceForm key={`f-${row.id}`} grant={grant} intent="lead-stage" label="Move" fields={{ id: row.id, before: row.stage }} compact>
                  <Choice label="New stage" name="status" options={options(leadStages.filter((value) => value !== row.stage))} />
                </WorkspaceForm>,
              ],
            }))}
          />
        </>
      );
    }

    if (section === "invoices") {
      const canBill = workspace === "finance" || workspace === "executive";
      const [{ data, error }, clients, paymentsRes] = await Promise.all([
        supabase.rpc("prolx_invoices", scopedPage),
        canBill ? supabase.rpc("prolx_invoice_clients", { ...scope, p_search: "" }) : null,
        supabase.rpc("prolx_payments", scope),
      ]);
      const invoices = (data ?? []) as Invoice[];
      const payments = (paymentsRes.data ?? []) as { id: string; invoice_id: string; amount: number; currency: string; payment_method: string; reference_no: string | null; paid_on: string }[];
      const clientOptions = ((clients?.data ?? []) as { id: string; full_name: string | null; email: string | null }[]).map((item) => ({ value: item.id, label: item.full_name || item.email || "Client" }));
      const payableInvoices = invoices.filter((inv) => inv.status === "sent" || inv.status === "overdue");
      return (
        <>
          <PageHeader title="Invoices & Receivables" description="Create draft invoices, record payments, and monitor collection status." />
          {canBill && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Create a draft invoice">
                {clients?.error ? (
                  <ErrorState title="Client options could not be loaded" retryHref={path} diagnosticCode={clients.error.code} />
                ) : clientOptions.length ? (
                  <WorkspaceForm grant={grant} intent="invoice" label="Create draft">
                    <Choice label="Client" name="client" options={clientOptions} />
                    <Field label="Description" name="name" required />
                    <Field label="Quantity" name="quantity" type="number" step="0.01" value="1" required />
                    <Field label="Unit price (PKR)" name="price" type="number" step="0.01" required />
                    <Field label="Tax (%)" name="tax" type="number" step="0.01" value="0" required />
                    <Field label="Due date" name="due" type="date" />
                  </WorkspaceForm>
                ) : (
                  <p className="text-sm text-muted-foreground">An active client account is required to create an invoice.</p>
                )}
              </Panel>
              <Panel title="Record invoice payment">
                {payableInvoices.length ? (
                  <WorkspaceForm grant={grant} intent="payment" label="Record payment">
                    <Choice label="Invoice" name="invoiceId" options={payableInvoices.map((inv) => ({ value: inv.id, label: `${inv.id} · PKR ${fmtAmount.format(inv.total)}` }))} />
                    <Field label="Amount (PKR)" name="amount" type="number" step="0.01" required />
                    <Choice label="Method" name="method" options={options(["bank_transfer", "card", "cash", "cheque", "other"])} />
                    <Field label="Reference #" name="reference" />
                    <Field label="Paid on" name="paidOn" type="date" />
                  </WorkspaceForm>
                ) : (
                  <p className="text-sm text-muted-foreground">No sent or overdue invoices awaiting payment.</p>
                )}
              </Panel>
            </div>
          )}
          <Records
            title="Invoice register"
            headers={["Invoice", "Client", "Status", "Issued", "Due", "Total (PKR)", ...(canBill ? ["Action"] : [])]}
            path={path}
            page={page}
            query={query}
            hasMore={invoices.length > 25}
            error={!!error}
            exportFilename="invoices"
            rows={invoices.slice(0, 25).map((row) => ({
              id: row.id,
              cells: [
                row.id,
                row.client,
                <StatusBadge key={row.id} status={row.status} />,
                row.issue_date,
                row.due_date,
                fmtAmount.format(row.total),
                ...(canBill
                  ? [
                    invoiceTransitions[row.status]?.length ? (
                      <WorkspaceForm grant={grant} intent="invoice-status" label="Update" fields={{ id: row.id, before: row.status }} compact>
                        <Choice label="New status" name="status" options={options(invoiceTransitions[row.status])} />
                      </WorkspaceForm>
                    ) : null,
                  ]
                  : []),
              ],
            }))}
          />
          <Records
            title="Payment ledger"
            headers={["Invoice", "Paid on", "Method", "Reference", "Amount"]}
            path={path}
            page={page}
            hasMore={false}
            error={!!paymentsRes.error}
            exportFilename="payments"
            rows={payments.map((p) => ({
              id: p.id,
              cells: [p.invoice_id, p.paid_on, labelStatus(p.payment_method), p.reference_no, `${p.currency} ${fmtAmount.format(p.amount)}`],
            }))}
          />
        </>
      );
    }

    if (section === "attendance") {
      const nowPkt = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Karachi" }));
      const canReconcile = workspace === "hr" || workspace === "executive";
      const canMonitor = canReconcile || workspace === "management" || workspace === "team";
      const [{ data, error }, officesDirectRes, officesRes, monthlyRes, queueRes, overviewRes, wfhRes, policyRes, hrAccRes, liveRes] = await Promise.all([
        supabase.rpc("prolx_attendance", { ...scope, p_offset: scopedPage.p_offset }),
        workspace === "staff"
          ? supabase
              .from("offices")
              .select("id, name, address, latitude, longitude, entry_radius_m, exit_radius_m, gps_accuracy_m, active")
              .eq("organization_id", grant.organization_id)
              .eq("active", true)
              .order("name")
          : Promise.resolve({ data: [] }),
        workspace === "staff" ? supabase.rpc("prolx_offices", scope) : Promise.resolve({ data: [] }),
        supabase.rpc("prolx_attendance_monthly_report", { ...scope, p_year: nowPkt.getFullYear(), p_month: nowPkt.getMonth() + 1 }),
        supabase.rpc("prolx_legacy_attendance_queue", { ...scope, p_offset: 0 }),
        workspace === "staff" ? supabase.rpc("prolx_staff_overview", { p_org: grant.organization_id }) : Promise.resolve({ data: null }),
        workspace === "staff" ? supabase.rpc("prolx_work_location_requests", scope) : Promise.resolve({ data: [] }),
        canReconcile ? supabase.rpc("prolx_get_attendance_policy", scope) : Promise.resolve({ data: null }),
        canReconcile ? supabase.rpc("prolx_accounts", { ...scope, p_offset: 0, p_search: "" }) : Promise.resolve({ data: [] }),
        canMonitor ? supabase.rpc("prolx_hr_live_attendance", { ...scope, p_date: null, p_department_id: null, p_search: "" }) : Promise.resolve({ data: null }),
      ]);
      const history = (data ?? []) as Attendance[];
      const offices = ((officesDirectRes.data && officesDirectRes.data.length > 0
        ? officesDirectRes.data
        : officesRes.data) ?? []) as OfficeGeofence[];
      const monthly = (monthlyRes.data ?? []) as { profile_id: string; employee: string; present_days: number; late_days: number; absent_days: number; approved_leave_hours: number; recorded_minutes: number }[];
      const queueRows = (queueRes.data ?? []) as LegacyAttendanceQueueRow[];
      const staffOverview = overviewRes.data as StaffOverviewPayload | null;
      const myWfhRequests = (wfhRes.data ?? []) as WorkLocationRequestRow[];
      const policyConfig = (policyRes.data ?? {}) as AttendancePolicyConfig;
      const hrEmployees = ((hrAccRes.data ?? []) as { id: string; full_name: string | null; email: string | null; status: string; role: string }[])
        .filter((a) => a.status === "active" && a.role !== "client")
        .map((a) => ({ value: a.id, label: a.full_name || a.email || "Employee" }));
      const liveBoardData = liveRes.data as LiveAttendancePayload | null;
      const departmentList = Object.entries(departmentNames).map(([id, name]) => ({ id, name }));

      return (
        <div className="space-y-6">
          <PageHeader
            title="Attendance"
            description={workspace === "staff" ? "Automatic geofence verification, live working hours, daily timeline, and history." : "Monitor live workforce presence, resolve exceptions, and export monthly reports."}
          />

          {workspace === "staff" && page === 1 && !error && (
            <>
              <AttendanceCommandCenter
                grant={grant}
                today={staffOverview?.today ?? null}
                openBreak={staffOverview?.openBreak ?? null}
                offices={offices}
                assignedOfficeId={assignedOfficeId}
                approvedWorkLocations={staffOverview?.approvedWorkLocations}
                policy={staffOverview?.policy as any}
                schedule={staffOverview?.schedule ?? null}
                unresolvedSessions={queueRows.map((q) => ({ id: q.id, business_date: q.business_date, check_in: q.check_in, tracking_status: q.tracking_status }))}
                todayApprovedLeaveHours={staffOverview?.todayApprovedLeaveHours}
              />
              <AttendanceTimeline grant={grant} />
              <MyWorkLocationsPanel grant={grant} requests={myWfhRequests} />
            </>
          )}

          {canMonitor && liveBoardData && (
            <HrLiveAttendanceBoard grant={grant} initialData={liveBoardData} departments={departmentList} />
          )}

          {canReconcile && (
            <HrManualAttendancePanel grant={grant} employees={hrEmployees} />
          )}

          {workspace === "executive" && (
            <AttendancePolicyAndResetPanel grant={grant} policy={policyConfig} />
          )}

          {canReconcile && queueRows.length > 0 && (
            <LegacyReconciliationQueue grant={grant} rows={queueRows} />
          )}

          <Records
            title="Attendance history · Asia/Karachi"
            headers={["Business date", "Employee", "Check-in", "Check-out", "Status", "Worked"]}
            path={path}
            page={page}
            hasMore={history.length > 25}
            error={!!error}
            exportFilename="attendance-history"
            rows={history.slice(0, 25).map((row) => {
              const statusKey = row.on_break
                ? "pending"
                : row.check_in && !row.check_out
                  ? row.engine_version === 1
                    ? "needs_reconciliation"
                    : "present"
                  : row.check_out
                    ? "checked_out"
                    : "absent";
              const hrs = row.recorded_minutes != null ? `${Math.floor(row.recorded_minutes / 60)}h ${row.recorded_minutes % 60}m` : "—";
              return {
                id: row.id,
                cells: [
                  row.business_date,
                  row.employee,
                  formatTime(row.check_in),
                  formatTime(row.check_out),
                  <StatusBadge key={row.id} status={statusKey} label={row.on_break ? "On Break" : row.check_in && !row.check_out ? (row.engine_version === 1 ? "Needs Review" : "Active") : row.check_out ? "Shift Completed" : "No Check-in"} />,
                  hrs,
                ],
              };
            })}
          />

          <Records
            title="Monthly attendance summary (current month)"
            headers={["Employee", "Present days", "Late days", "Absent days", "Approved leave (h)", "Recorded minutes"]}
            path={path}
            page={1}
            hasMore={false}
            error={!!monthlyRes.error}
            exportFilename="monthly-attendance-summary"
            rows={monthly.map((m) => ({
              id: m.profile_id,
              cells: [m.employee, m.present_days, m.late_days, m.absent_days, m.approved_leave_hours, m.recorded_minutes],
            }))}
          />
        </div>
      );
    }

    if (section === "documents") {
      return (
        <div className="space-y-6">
          <PageHeader
            title="Corporate Document Center"
            description="Generate branded A4 corporate letters & agreements, manage approvals, and verify issued credentials."
          />
          <DocumentsHub orgId={grant.organization_id} workspace={workspace} />
        </div>
      );
    }

    if (section === "cms") {
      return (
        <div className="space-y-6">
          <PageHeader
            title="Website CMS & Account Approvals"
            description="Manage pending account approvals, public services, portfolio case studies, public team, blog, and site settings."
          />
          <CmsHub />
        </div>
      );
    }

    if (section === "audit") {
      const { data, error } = await supabase
        .from("prolx_audit_logs")
        .select("id, created_at, actor_id, workspace, action, resource, resource_id")
        .eq("organization_id", grant.organization_id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range((page - 1) * 25, page * 25);
      return (
        <>
          <PageHeader title="Audit History" description="Immutable log of security-sensitive actions across all workspaces." />
          <Records
            title="Audit trail"
            headers={["When", "Actor", "Workspace", "Action", "Resource", "Record"]}
            path={path}
            page={page}
            hasMore={(data?.length ?? 0) > 25}
            error={!!error}
            exportFilename="audit-log"
            rows={(data ?? []).slice(0, 25).map((row) => ({
              id: String(row.id),
              cells: [formatTime(row.created_at), row.actor_id, labelStatus(row.workspace), <StatusBadge key={row.id} status={row.action} />, labelStatus(row.resource), row.resource_id],
            }))}
          />
        </>
      );
    }

    const needsDirectory = ["organization", "onboarding", "assets", "performance", "payroll", "messages"].includes(section);
    const needsProjects = ["milestones", "timesheets", "tickets"].includes(section);

    const [accountsRes, projectsRes] = await Promise.all([
      needsDirectory
        ? ["executive", "hr"].includes(workspace)
          ? supabase.rpc("prolx_accounts", { ...scope, p_offset: 0, p_search: "" })
          : supabase.rpc("prolx_directory_members", departmentScope)
        : Promise.resolve({ data: [] }),
      needsProjects
        ? supabase.rpc("prolx_projects", { ...departmentScope, p_offset: 0, p_search: "" })
        : Promise.resolve({ data: [] }),
    ]);

    const employeeOptions = ((accountsRes.data ?? []) as { id: string; full_name: string | null; email?: string | null; status?: string; role?: string }[])
      .filter((a) => (!a.status || a.status === "active") && a.role !== "client")
      .map((a) => ({ value: a.id, label: a.full_name || a.email || "Employee" }));
    const projectOptions = ((projectsRes.data ?? []) as Project[]).map((p) => ({ value: p.id, label: p.name }));

    return renderExtendedSection({
      section,
      workspace: grant.workspace,
      grant,
      supabase,
      path,
      page,
      query,
      departmentOptions,
      employeeOptions,
      projectOptions,
      recruitmentParams: {
        tab: requested.tab,
        job: requested.job,
        stage: requested.stage,
        type: requested.type,
        reviewer: requested.reviewer,
        rating: requested.rating,
        range: requested.range,
        app: requested.app,
      },
    });
  }

  return (
    <WorkspaceShell
      grant={grant}
      grants={grants}
      departmentNames={departmentNames}
      section={section}
      sections={sections}
      email={user.email}
      userName={userName}
      avatarUrl={profileResult.data?.avatar_url ?? null}
      notifications={notifications}
    >
      {await contents()}
    </WorkspaceShell>
  );
}
