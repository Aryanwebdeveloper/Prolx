import type { SupabaseClient } from "@supabase/supabase-js";
import { getConversationsAction } from "@/app/dashboard/workspaces/messaging-actions";
import AnnouncementsManagerPanel from "@/components/admin/announcements-manager-panel";
import { DepartmentsDirectory, type DepartmentSummary } from "@/components/prolx-os/departments-directory";
import { MessagingCenter } from "@/components/prolx-os/messaging-center";
import { Choice, Field, labelStatus, Panel, Records } from "@/components/prolx-os/records";
import { StatusBadge } from "@/components/prolx-os/ui-primitives";
import { WorkCalendar, type CalendarHoliday, type CalendarSchedule } from "@/components/prolx-os/work-calendar";
import {
  OrganizationSetupChecklist,
  SmartOfficeCreator,
  type WorkLocationRequestRow,
} from "@/components/prolx-os/work-location-manager";
import { WorkspaceForm } from "@/components/prolx-os/workspace-controls";
import type { Section } from "@/components/prolx-os/workspace-shell";
import type { Workspace, WorkspaceGrant } from "@/lib/prolx-os/workspaces";

type Option = { value: string; label: string };
const options = (values: readonly string[]) => values.map((value) => ({ value, label: labelStatus(value) }));
const fmtAmount = new Intl.NumberFormat("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function renderExtendedSection({
  section,
  workspace,
  grant,
  supabase,
  path,
  page,
  query,
  departmentOptions,
  employeeOptions,
  projectOptions,
}: {
  section: Section;
  workspace: Workspace;
  grant: WorkspaceGrant;
  supabase: SupabaseClient;
  path: string;
  page: number;
  query: string;
  departmentOptions: Option[];
  employeeOptions: Option[];
  projectOptions: Option[];
}) {
  const scope = { p_org: grant.organization_id, p_workspace: workspace };
  const departmentScope = { ...scope, p_department: grant.department_id };
  const managers = ["executive", "management", "team"].includes(workspace);

  if (section === "organization") {
    const [officesRes, teamsRes, schedulesRes, wfhRes, deptsRes, empsRes, projsRes, tasksRes, allTeamsRes, membershipsRes] = await Promise.all([
      supabase.rpc("prolx_offices", scope),
      supabase.rpc("prolx_teams", departmentScope),
      supabase.rpc("prolx_work_schedules", scope),
      ["executive", "hr"].includes(workspace)
        ? supabase.rpc("prolx_work_location_requests", scope)
        : Promise.resolve({ data: [], error: null }),
      supabase.from("departments").select("id, name, code, description, is_primary, icon, accent_color, head_id, corporate_manager_id").eq("organization_id", grant.organization_id).is("archived_at", null).order("is_primary", { ascending: false }).order("name"),
      supabase.from("employees").select("profile_id, department_id, designation, employment_status, profiles!employees_profile_id_fkey(id, full_name, avatar_url)").eq("organization_id", grant.organization_id),
      supabase.from("projects").select("id, department_id, status").eq("organization_id", grant.organization_id),
      supabase.from("tasks").select("id, project_id, status").eq("organization_id", grant.organization_id),
      supabase.from("teams").select("id, name, department_id, lead_id").eq("organization_id", grant.organization_id).is("archived_at", null).order("name"),
      supabase.from("team_memberships").select("team_id, profile_id"),
    ]);
    const offices = (officesRes.data ?? []) as { id: string; name: string; address: string | null; entry_radius_m: number; exit_radius_m: number; active: boolean }[];
    const teams = (teamsRes.data ?? []) as { id: string; name: string; department_name: string; lead_name: string | null; member_count: number }[];
    const schedules = (schedulesRes.data ?? []) as { id: string }[];
    const wfhRequests = (wfhRes.data ?? []) as WorkLocationRequestRow[];
    const canManageOrg = workspace === "executive" || workspace === "hr";

    const empList = (empsRes.data ?? []) as any[];
    const empNameMap = new Map(empList.map((e) => [e.profile_id, e.profiles?.full_name || "Employee"]));
    const projList = (projsRes.data ?? []) as any[];
    const taskList = (tasksRes.data ?? []) as any[];
    const rawTeams = (allTeamsRes.data ?? []) as any[];
    const memList = (membershipsRes.data ?? []) as any[];

    const deptSummaries: DepartmentSummary[] = ((deptsRes.data ?? []) as any[]).map((d) => {
      const dMembers = empList
        .filter((e) => e.department_id === d.id && e.employment_status === "active")
        .map((e) => ({
          id: e.profile_id,
          full_name: e.profiles?.full_name || "Employee",
          avatar_url: e.profiles?.avatar_url || null,
          designation: e.designation || null,
        }));
      const dProjIds = new Set(projList.filter((p) => p.department_id === d.id).map((p) => p.id));
      const dTasks = taskList.filter((t) => dProjIds.has(t.project_id));
      const dTeams = rawTeams
        .filter((t) => t.department_id === d.id)
        .map((t) => ({
          id: t.id,
          name: t.name,
          lead_id: t.lead_id,
          lead_name: t.lead_id ? empNameMap.get(t.lead_id) ?? null : null,
          member_count: memList.filter((m) => m.team_id === t.id).length,
        }));
      return {
        id: d.id,
        name: d.name,
        code: d.code,
        description: d.description,
        is_primary: Boolean(d.is_primary),
        icon: d.icon,
        accent_color: d.accent_color,
        head_id: d.head_id,
        head_name: d.head_id ? empNameMap.get(d.head_id) ?? null : null,
        corporate_manager_id: d.corporate_manager_id,
        corporate_manager_name: d.corporate_manager_id ? empNameMap.get(d.corporate_manager_id) ?? null : null,
        employee_count: dMembers.length,
        active_projects: projList.filter((p) => p.department_id === d.id && p.status === "active").length,
        pending_tasks: dTasks.filter((t) => t.status !== "done").length,
        completed_tasks: dTasks.filter((t) => t.status === "done").length,
        members: dMembers,
        teams: dTeams,
      };
    });

    return (
      <>
        <DepartmentsDirectory
          grant={grant}
          departments={deptSummaries}
          employees={employeeOptions.map((e) => ({ id: e.value, full_name: e.label }))}
          canManage={canManageOrg}
        />
        <OrganizationSetupChecklist
          departmentsCount={departmentOptions.length}
          officesCount={offices.length}
          teamsCount={teams.length}
          schedulesCount={schedules.length}
          assignedEmployeesCount={employeeOptions.length}
        />
        {canManageOrg && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Add office location &amp; geofence" description="Capture GPS coordinates or enter manually with entry/exit boundaries.">
              <SmartOfficeCreator grant={grant} />
            </Panel>
          </div>
        )}
        <Records
          title="Offices & geofence configuration"
          headers={["Office", "Address", "Entry / Exit radius", "Status"]}
          path={path} page={page} hasMore={false} error={!!officesRes.error} exportFilename="offices"
          rows={offices.map((o) => ({ id: o.id, cells: [o.name, o.address, `${o.entry_radius_m}m / ${o.exit_radius_m}m`, o.active ? "Active" : "Inactive"] }))}
        />
        <Records
          title="Teams & reporting structure"
          headers={["Team", "Department", "Team lead", "Members"]}
          path={path} page={page} hasMore={false} error={!!teamsRes.error} exportFilename="teams"
          rows={teams.map((t) => ({ id: t.id, cells: [t.name, t.department_name, t.lead_name, t.member_count] }))}
        />
        {canManageOrg && (
          <Records
            title="Work From Home & remote location requests"
            headers={["Employee", "Location", "Type", "Dates", "Status", "Action"]}
            path={path} page={page} hasMore={false} error={!!wfhRes.error}
            emptyTitle="No location requests"
            emptyDescription="Staff requests for WFH, client visits, or remote locations appear here for HR approval."
            rows={wfhRequests.map((r) => ({
              id: r.id,
              cells: [
                r.employee,
                r.name,
                labelStatus(r.location_type),
                `${r.starts_on}${r.ends_on ? ` → ${r.ends_on}` : ""}`,
                <StatusBadge key={r.id} status={r.status} />,
                r.status === "pending" ? (
                  <WorkspaceForm key={`wfh-${r.id}`} grant={grant} intent="work-location-review" label="Save" fields={{ id: r.id }} compact>
                    <Choice label="Decision" name="status" options={options(["approved", "rejected"])} />
                  </WorkspaceForm>
                ) : r.status === "approved" ? (
                  <WorkspaceForm key={`wfh-rev-${r.id}`} grant={grant} intent="work-location-review" label="Revoke" fields={{ id: r.id, status: "revoked" }} compact />
                ) : null,
              ],
            }))}
          />
        )}
      </>
    );
  }

  if (section === "schedules") {
    const [schedulesRes, holidaysRes] = await Promise.all([
      supabase.rpc("prolx_work_schedules", scope),
      supabase.rpc("prolx_holidays", scope),
    ]);
    const schedules = (schedulesRes.data ?? []) as CalendarSchedule[];
    const holidays = (holidaysRes.data ?? []) as CalendarHoliday[];
    const canEdit = workspace === "executive" || workspace === "hr";
    return (
      <>
        <WorkCalendar holidays={holidays} schedules={schedules} />
        {canEdit && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Add work schedule">
              <WorkspaceForm grant={grant} intent="schedule" label="Create schedule">
                <Field label="Schedule name" name="name" required />
                <Field label="Start time" name="startTime" type="time" value="09:00" required />
                <Field label="End time" name="endTime" type="time" value="18:00" required />
                <Field label="Grace period (min)" name="grace" type="number" value="15" required />
                <Choice label="Type" name="scheduleType" options={options(["fixed", "flexible", "remote", "shift"])} />
              </WorkspaceForm>
            </Panel>
            <Panel title="Add holiday">
              <WorkspaceForm grant={grant} intent="holiday" label="Create holiday">
                <Field label="Holiday title" name="name" required />
                <Choice label="Type" name="holidayType" options={options(["company", "public", "national", "religious", "office_closure"])} />
                <Field label="Start date" name="from" type="date" required />
                <Field label="End date (optional)" name="to" type="date" />
              </WorkspaceForm>
            </Panel>
          </div>
        )}
        <Records
          title="Work schedules"
          headers={["Schedule", "Hours", "Grace (min)", "Type"]}
          path={path} page={page} hasMore={false} error={!!schedulesRes.error} exportFilename="work-schedules"
          rows={schedules.map((s) => ({ id: s.id, cells: [s.name, `${s.start_time} – ${s.end_time}`, s.grace_minutes, labelStatus(s.schedule_type)] }))}
        />
        <Records
          title="Holiday calendar"
          headers={["Holiday", "Type", "From", "Through", "Paid"]}
          path={path} page={page} hasMore={false} error={!!holidaysRes.error} exportFilename="holidays"
          rows={holidays.map((h) => ({ id: h.id, cells: [h.title, labelStatus(h.holiday_type), h.starts_on, h.ends_on, h.is_paid ? "Yes" : "No"] }))}
        />
      </>
    );
  }

  if (section === "corrections") {
    const { data, error } = await supabase.rpc("prolx_attendance_corrections", { ...scope, p_offset: (page - 1) * 25 });
    const rows = (data ?? []) as { id: string; employee: string; business_date: string; reason: string; status: string; is_own: boolean }[];
    const canReview = workspace === "executive" || workspace === "hr";
    return (
      <>
        {workspace === "staff" && (
          <Panel title="Request attendance correction" description="Provide a clear reason (at least 10 characters) for HR review.">
            <WorkspaceForm grant={grant} intent="correction-request" label="Submit correction">
              <Field label="Business date" name="date" type="date" required />
              <Field label="Proposed check-in" name="checkIn" type="time" value="09:00" required />
              <Field label="Proposed check-out" name="checkOut" type="time" value="18:00" />
              <Field label="Reason (min 10 chars)" name="reason" minLength={10} placeholder="Explain why this record needs adjustment..." required />
            </WorkspaceForm>
          </Panel>
        )}
        <Records
          title="Attendance correction requests"
          headers={["Employee", "Date", "Reason", "Status", ...(canReview ? ["Action"] : [])]}
          path={path} page={page} hasMore={rows.length > 25} error={!!error} exportFilename="attendance-corrections"
          rows={rows.slice(0, 25).map((r) => ({
            id: r.id,
            cells: [
              r.employee,
              r.business_date,
              r.reason,
              labelStatus(r.status),
              ...(canReview
                ? [
                  r.status === "pending" && !r.is_own ? (
                    <WorkspaceForm grant={grant} intent="correction-review" label="Review" fields={{ id: r.id }} compact>
                      <Choice label="Decision" name="status" options={options(["approved", "rejected"])} />
                    </WorkspaceForm>
                  ) : null,
                ]
                : []),
            ],
          }))}
        />
      </>
    );
  }

  if (section === "recruitment") {
    const { data, error } = await supabase.rpc("prolx_applications", { ...scope, p_offset: (page - 1) * 25 });
    const apps = (data ?? []) as { id: string; job_title: string; candidate_name: string; candidate_email: string; portfolio_url: string | null; stage: string }[];
    return (
      <Records
        title="Applicant tracking system (ATS)"
        headers={["Candidate", "Email", "Vacancy", "Portfolio", "Stage", "Move stage"]}
        path={path} page={page} hasMore={apps.length > 25} error={!!error} exportFilename="recruitment-applications"
        rows={apps.slice(0, 25).map((a) => ({
          id: a.id,
          cells: [
            a.candidate_name,
            a.candidate_email,
            a.job_title,
            a.portfolio_url || "—",
            labelStatus(a.stage),
            <WorkspaceForm grant={grant} intent="application-stage" label="Update" fields={{ id: a.id }} compact>
              <Choice label="Stage" name="stage" options={options(["applied", "screening", "shortlisted", "interview", "evaluation", "offer", "hired", "rejected"])} value={a.stage} />
            </WorkspaceForm>,
          ],
        }))}
      />
    );
  }

  if (section === "onboarding") {
    const [onboardRes, offboardRes] = await Promise.all([
      supabase.rpc("prolx_onboarding_items", scope),
      supabase.rpc("prolx_offboarding_records", scope),
    ]);
    const items = (onboardRes.data ?? []) as { id: string; employee: string; item_title: string; category: string; completed: boolean }[];
    const offboardings = (offboardRes.data ?? []) as { id: string; employee: string; resignation_date: string; last_working_day: string; clearance_status: string; settlement_status: string }[];
    return (
      <>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Assign onboarding checklist item">
            {employeeOptions.length > 0 ? (
              <WorkspaceForm grant={grant} intent="onboarding-item" label="Add checklist item">
                <Choice label="Employee" name="profile" options={employeeOptions} />
                <Field label="Checklist item" name="title" required />
                <Choice label="Category" name="category" options={options(["account", "documents", "policy", "department", "equipment", "general"])} />
              </WorkspaceForm>
            ) : <p className="text-sm text-muted-foreground">No active employees found.</p>}
          </Panel>
          <Panel title="Initiate employee offboarding">
            {employeeOptions.length > 0 ? (
              <WorkspaceForm grant={grant} intent="offboarding" label="Record offboarding">
                <Choice label="Employee" name="profile" options={employeeOptions} />
                <Field label="Resignation date" name="resignDate" type="date" required />
                <Field label="Last working day" name="lastDay" type="date" required />
                <Field label="Notes" name="notes" />
              </WorkspaceForm>
            ) : <p className="text-sm text-muted-foreground">No active employees found.</p>}
          </Panel>
        </div>
        <Records
          title="Onboarding checklists"
          headers={["Employee", "Item", "Category", "Status", "Action"]}
          path={path} page={page} hasMore={false} error={!!onboardRes.error} exportFilename="onboarding"
          rows={items.map((i) => ({
            id: i.id,
            cells: [
              i.employee,
              i.item_title,
              labelStatus(i.category),
              i.completed ? "Completed" : "Pending",
              <WorkspaceForm grant={grant} intent="onboarding-toggle" label={i.completed ? "Reopen" : "Complete"} fields={{ id: i.id, completed: i.completed ? "false" : "true" }} compact />,
            ],
          }))}
        />
        <Records
          title="Offboarding & clearance"
          headers={["Employee", "Resignation", "Last day", "Clearance", "Settlement"]}
          path={path} page={page} hasMore={false} error={!!offboardRes.error} exportFilename="offboarding"
          rows={offboardings.map((o) => ({ id: o.id, cells: [o.employee, o.resignation_date, o.last_working_day, labelStatus(o.clearance_status), labelStatus(o.settlement_status)] }))}
        />
      </>
    );
  }

  if (section === "assets") {
    const { data, error } = await supabase.rpc("prolx_assets", scope);
    const assets = (data ?? []) as { id: string; asset_tag: string; name: string; category: string; assignee_name: string | null; status: string }[];
    return (
      <>
        <Panel title="Register office asset">
          <WorkspaceForm grant={grant} intent="asset" label="Save asset">
            <Field label="Asset tag" name="tag" required />
            <Field label="Asset name" name="name" required />
            <Choice label="Category" name="category" options={options(["hardware", "furniture", "access_card", "software", "other"])} />
            {employeeOptions.length > 0 && <Choice label="Assign to employee" name="assignee" options={employeeOptions} optional="Unassigned" />}
          </WorkspaceForm>
        </Panel>
        <Records
          title="Office asset inventory"
          headers={["Tag", "Asset", "Category", "Assigned to", "Status"]}
          path={path} page={page} hasMore={false} error={!!error} exportFilename="office-assets"
          rows={assets.map((a) => ({ id: a.id, cells: [a.asset_tag, a.name, labelStatus(a.category), a.assignee_name, labelStatus(a.status)] }))}
        />
      </>
    );
  }

  if (section === "milestones") {
    const [msRes, risksRes] = await Promise.all([
      supabase.rpc("prolx_milestones", departmentScope),
      managers ? supabase.rpc("prolx_risks", departmentScope) : Promise.resolve({ data: [], error: null }),
    ]);
    const milestones = (msRes.data ?? []) as { id: string; project_name: string; title: string; due_date: string | null; status: string; client_approved: boolean }[];
    const risks = (risksRes.data ?? []) as { id: string; project_name: string; title: string; severity: string; mitigation: string | null; status: string }[];
    const canApproveClient = workspace === "client";
    return (
      <>
        {managers && projectOptions.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Create project milestone">
              <WorkspaceForm grant={grant} intent="milestone" label="Create milestone">
                <Choice label="Project" name="project" options={projectOptions} />
                <Field label="Milestone title" name="title" required />
                <Field label="Acceptance criteria" name="criteria" />
                <Field label="Due date" name="due" type="date" />
              </WorkspaceForm>
            </Panel>
            <Panel title="Log project risk / blocker">
              <WorkspaceForm grant={grant} intent="risk" label="Log risk">
                <Choice label="Project" name="project" options={projectOptions} />
                <Field label="Risk title" name="title" required />
                <Choice label="Severity" name="severity" options={options(["low", "medium", "high", "critical"])} />
                <Field label="Mitigation plan" name="mitigation" />
              </WorkspaceForm>
            </Panel>
          </div>
        )}
        <Records
          title="Project milestones"
          headers={["Project", "Milestone", "Due date", "Status", "Client approved", ...(managers || canApproveClient ? ["Action"] : [])]}
          path={path} page={page} hasMore={false} error={!!msRes.error} exportFilename="milestones"
          rows={milestones.map((m) => ({
            id: m.id,
            cells: [
              m.project_name,
              m.title,
              m.due_date,
              labelStatus(m.status),
              m.client_approved ? "Yes" : "No",
              ...(managers || canApproveClient
                ? [
                  <WorkspaceForm grant={grant} intent="milestone-status" label="Update" fields={{ id: m.id }} compact>
                    <Choice
                      label="Status"
                      name="status"
                      options={options(canApproveClient ? ["approved", "revision_requested"] : ["pending", "in_progress", "ready_for_review", "approved"])}
                    />
                  </WorkspaceForm>,
                ]
                : []),
            ],
          }))}
        />
        {managers && (
          <Records
            title="Project risks & blockers"
            headers={["Project", "Risk", "Severity", "Mitigation", "Status"]}
            path={path} page={page} hasMore={false} error={!!risksRes.error} exportFilename="project-risks"
            rows={risks.map((r) => ({ id: r.id, cells: [r.project_name, r.title, labelStatus(r.severity), r.mitigation, labelStatus(r.status)] }))}
          />
        )}
      </>
    );
  }

  if (section === "timesheets") {
    const { data, error } = await supabase.rpc("prolx_timesheets", departmentScope);
    const entries = (data ?? []) as { id: string; employee: string; project_name: string; work_date: string; hours: number; billable: boolean; description: string; status: string }[];
    return (
      <>
        {workspace === "staff" && projectOptions.length > 0 && (
          <Panel title="Log project timesheet">
            <WorkspaceForm grant={grant} intent="timesheet" label="Submit hours">
              <Choice label="Project" name="project" options={projectOptions} />
              <Field label="Date" name="date" type="date" required />
              <Field label="Hours" name="hours" type="number" step="0.25" required />
              <Choice label="Billable" name="billable" options={[{ value: "true", label: "Billable" }, { value: "false", label: "Non-billable" }]} />
              <Field label="Work description" name="description" required />
            </WorkspaceForm>
          </Panel>
        )}
        <Records
          title="Project timesheets"
          headers={["Date", "Employee", "Project", "Hours", "Billable", "Description", "Status"]}
          path={path} page={page} hasMore={false} error={!!error} exportFilename="timesheets"
          rows={entries.map((e) => ({ id: e.id, cells: [e.work_date, e.employee, e.project_name, e.hours, e.billable ? "Yes" : "No", e.description, labelStatus(e.status)] }))}
        />
      </>
    );
  }

  if (section === "standups") {
    const { data, error } = await supabase.rpc("prolx_standups", departmentScope);
    const standups = (data ?? []) as { id: string; employee: string; standup_date: string; yesterday_work: string; today_plan: string; blockers: string | null; needs_help: boolean }[];
    return (
      <>
        {workspace === "staff" && (
          <Panel title="Submit today's stand-up">
            <WorkspaceForm grant={grant} intent="standup" label="Save stand-up">
              <Field label="Yesterday's completed work" name="yesterday" required />
              <Field label="Today's planned work" name="today" required />
              <Field label="Blockers (optional)" name="blockers" />
              <Choice label="Need assistance?" name="needsHelp" options={[{ value: "false", label: "No" }, { value: "true", label: "Yes" }]} />
            </WorkspaceForm>
          </Panel>
        )}
        <Records
          title="Daily stand-up reports"
          headers={["Date", "Employee", "Yesterday", "Today", "Blockers", "Needs help"]}
          path={path} page={page} hasMore={false} error={!!error} exportFilename="daily-standups"
          rows={standups.map((s) => ({ id: s.id, cells: [s.standup_date, s.employee, s.yesterday_work, s.today_plan, s.blockers, s.needs_help ? "Yes" : "No"] }))}
        />
      </>
    );
  }

  if (section === "performance") {
    const { data, error } = await supabase.rpc("prolx_performance_reviews", departmentScope);
    const reviews = (data ?? []) as { id: string; employee: string; period_label: string; task_delivery_score: number; quality_score: number; deadline_score: number; overall_score: number; feedback: string | null; status: string }[];
    const canEvaluate = ["executive", "hr", "management", "team"].includes(workspace);
    return (
      <>
        {canEvaluate && employeeOptions.length > 0 && (
          <Panel title="Submit employee performance evaluation (Weighted: 30/30/20/10/10)">
            <WorkspaceForm grant={grant} intent="performance-review" label="Publish evaluation">
              <Choice label="Employee" name="profile" options={employeeOptions} />
              <Field label="Period (e.g. Nov 2026)" name="period" required />
              <Field label="Task delivery (30%)" name="delivery" type="number" value="85" required />
              <Field label="Quality (30%)" name="quality" type="number" value="85" required />
              <Field label="Deadlines (20%)" name="deadline" type="number" value="85" required />
              <Field label="Collaboration (10%)" name="collab" type="number" value="85" required />
              <Field label="Attendance (10%)" name="attendance" type="number" value="90" required />
              <Field label="Manager feedback" name="feedback" />
            </WorkspaceForm>
          </Panel>
        )}
        <Records
          title="Performance evaluations"
          headers={["Employee", "Period", "Delivery", "Quality", "Deadlines", "Overall", "Feedback"]}
          path={path} page={page} hasMore={false} error={!!error} exportFilename="performance-reviews"
          rows={reviews.map((r) => ({ id: r.id, cells: [r.employee, r.period_label, r.task_delivery_score, r.quality_score, r.deadline_score, `${r.overall_score}%`, r.feedback] }))}
        />
      </>
    );
  }

  if (section === "deals") {
    const [companiesRes, dealsRes] = await Promise.all([
      supabase.rpc("prolx_client_companies", scope),
      supabase.rpc("prolx_deals", scope),
    ]);
    const companies = (companiesRes.data ?? []) as { id: string; name: string; industry: string | null; country: string | null; primary_contact_name: string | null }[];
    const deals = (dealsRes.data ?? []) as { id: string; title: string; company_name: string | null; value: number; currency: string; stage: string; expected_close: string | null; project_id: string | null }[];
    const companyOptions = companies.map((c) => ({ value: c.id, label: c.name }));
    return (
      <>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Add client company">
            <WorkspaceForm grant={grant} intent="client-company" label="Create company">
              <Field label="Company name" name="name" required />
              <Field label="Industry" name="industry" />
              <Field label="Country" name="country" />
              <Field label="Primary contact" name="contactName" />
              <Field label="Contact email" name="contactEmail" type="email" />
            </WorkspaceForm>
          </Panel>
          <Panel title="Create sales deal">
            <WorkspaceForm grant={grant} intent="deal" label="Create deal">
              <Field label="Deal title" name="title" required />
              {companyOptions.length > 0 && <Choice label="Client company" name="company" options={companyOptions} optional="No company linked" />}
              <Field label="Deal value" name="value" type="number" step="0.01" required />
              <Choice label="Currency" name="currency" options={options(["PKR", "USD", "EUR", "GBP"])} />
              <Field label="Expected close" name="closeDate" type="date" />
            </WorkspaceForm>
          </Panel>
        </div>
        <Records
          title="Deals pipeline (Closed Won can auto-create a project)"
          headers={["Deal", "Company", "Value", "Stage", "Expected close", "Project linked", "Action"]}
          path={path} page={page} hasMore={false} error={!!dealsRes.error} exportFilename="sales-deals"
          rows={deals.map((d) => ({
            id: d.id,
            cells: [
              d.title,
              d.company_name,
              `${d.currency} ${fmtAmount.format(d.value)}`,
              labelStatus(d.stage),
              d.expected_close,
              d.project_id ? "Created" : "—",
              <WorkspaceForm grant={grant} intent="deal-stage" label="Update" fields={{ id: d.id }} compact>
                <Choice label="Stage" name="stage" options={options(["discovery", "proposal", "negotiation", "closed_won", "closed_lost"])} value={d.stage} />
                {departmentOptions.length > 0 && <Choice label="Department (on Closed Won)" name="departmentId" options={departmentOptions} optional="Skip project" />}
              </WorkspaceForm>,
            ],
          }))}
        />
      </>
    );
  }

  if (section === "expenses") {
    const { data, error } = await supabase.rpc("prolx_expenses", scope);
    const expenses = (data ?? []) as { id: string; category: string; title: string; amount: number; currency: string; pkr_equivalent: number; incurred_on: string; status: string }[];
    return (
      <>
        {(workspace === "executive" || workspace === "finance") && (
          <Panel title="Record expense (multi-currency)">
            <WorkspaceForm grant={grant} intent="expense" label="Save expense">
              <Choice label="Category" name="category" options={options(["rent", "utilities", "internet", "salaries", "subscriptions", "hosting", "equipment", "marketing", "project", "reimbursement", "other"])} />
              <Field label="Title" name="title" required />
              <Field label="Amount" name="amount" type="number" step="0.01" required />
              <Choice label="Currency" name="currency" options={options(["PKR", "USD", "EUR", "GBP"])} />
              <Field label="PKR exchange rate" name="rate" type="number" step="0.0001" value="1" required />
              <Field label="Date" name="date" type="date" />
            </WorkspaceForm>
          </Panel>
        )}
        <Records
          title="Company expenses"
          headers={["Date", "Category", "Title", "Original amount", "PKR equivalent", "Status"]}
          path={path} page={page} hasMore={false} error={!!error} exportFilename="expenses"
          rows={expenses.map((e) => ({ id: e.id, cells: [e.incurred_on, labelStatus(e.category), e.title, `${e.currency} ${fmtAmount.format(e.amount)}`, `PKR ${fmtAmount.format(e.pkr_equivalent)}`, labelStatus(e.status)] }))}
        />
      </>
    );
  }

  if (section === "payroll") {
    const { data, error } = await supabase.rpc("prolx_payslips", scope);
    const slips = (data ?? []) as { id: string; period_label: string; employee: string; base_salary: number; allowances: number; overtime_pay: number; deductions: number; net_pay: number; currency: string; status: string }[];
    const canRunPayroll = workspace === "executive" || workspace === "finance";
    return (
      <>
        {canRunPayroll && employeeOptions.length > 0 && (
          <Panel title="Generate / update payroll entry">
            <WorkspaceForm grant={grant} intent="payroll" label="Save payslip">
              <Field label="Period label (e.g. Nov 2026)" name="period" required />
              <Field label="Period start" name="start" type="date" required />
              <Field label="Period end" name="end" type="date" required />
              <Choice label="Employee" name="profile" options={employeeOptions} />
              <Field label="Base salary (PKR)" name="base" type="number" step="0.01" required />
              <Field label="Allowances (PKR)" name="allowances" type="number" step="0.01" value="0" required />
              <Field label="Overtime pay (PKR)" name="overtime" type="number" step="0.01" value="0" required />
              <Field label="Deductions (PKR)" name="deductions" type="number" step="0.01" value="0" required />
            </WorkspaceForm>
          </Panel>
        )}
        <Records
          title={workspace === "staff" ? "My payslips" : "Payroll & payslips"}
          headers={["Period", "Employee", "Base", "Allowances", "Overtime", "Deductions", "Net pay", "Status"]}
          path={path} page={page} hasMore={false} error={!!error} exportFilename="payslips"
          rows={slips.map((s) => ({
            id: s.id,
            cells: [
              s.period_label,
              s.employee,
              fmtAmount.format(s.base_salary),
              fmtAmount.format(s.allowances),
              fmtAmount.format(s.overtime_pay),
              fmtAmount.format(s.deductions),
              `${s.currency} ${fmtAmount.format(s.net_pay)}`,
              labelStatus(s.status),
            ],
          }))}
        />
      </>
    );
  }

  if (section === "tickets") {
    const [ticketsRes, crRes] = await Promise.all([
      supabase.rpc("prolx_support_tickets", scope),
      supabase.rpc("prolx_change_requests", scope),
    ]);
    const tickets = (ticketsRes.data ?? []) as { id: string; requester: string; category: string; priority: string; subject: string; status: string }[];
    const changes = (crRes.data ?? []) as { id: string; project_name: string; requester: string; title: string; status: string }[];
    return (
      <>
        {workspace === "client" && projectOptions.length > 0 && (
          <Panel title="Submit project change request">
            <WorkspaceForm grant={grant} intent="change-request" label="Submit change request">
              <Choice label="Project" name="project" options={projectOptions} />
              <Field label="Title" name="title" required />
              <Field label="Description & scope impact" name="description" required />
            </WorkspaceForm>
          </Panel>
        )}
        <Records
          title="Support tickets"
          headers={["Requester", "Category", "Priority", "Subject", "Status"]}
          path={path} page={page} hasMore={false} error={!!ticketsRes.error} exportFilename="support-tickets"
          rows={tickets.map((t) => ({ id: t.id, cells: [t.requester, labelStatus(t.category), labelStatus(t.priority), t.subject, labelStatus(t.status)] }))}
        />
        <Records
          title="Client change requests"
          headers={["Project", "Requester", "Title", "Status"]}
          path={path} page={page} hasMore={false} error={!!crRes.error} exportFilename="change-requests"
          rows={changes.map((c) => ({ id: c.id, cells: [c.project_name, c.requester, c.title, labelStatus(c.status)] }))}
        />
      </>
    );
  }

  if (section === "messages") {
    const [{ data: authData }, convRes] = await Promise.all([
      supabase.auth.getUser(),
      getConversationsAction(grant.organization_id),
    ]);
    return (
      <div className="space-y-6">
        <MessagingCenter
          grant={grant}
          currentUserId={authData.user?.id ?? ""}
          initialConversations={convRes.conversations}
          departments={departmentOptions.map((d) => ({ id: d.value, name: d.label }))}
          projects={projectOptions.map((p) => ({ id: p.value, name: p.label }))}
        />
        {["executive", "hr"].includes(grant.workspace) && (
          <AnnouncementsManagerPanel />
        )}
      </div>
    );
  }

  return null;
}

