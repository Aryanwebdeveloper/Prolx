import Link from "next/link";
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileEdit,
  FolderKanban,
  MessageSquare,
  Sparkles,
  UserCheck,
} from "lucide-react";
import {
  AttendanceCommandCenter,
  type OpenBreakState,
  type TodayAttendanceState,
  type UnresolvedSessionItem,
} from "@/components/prolx-os/attendance-command-center";
import type { OfficeGeofence } from "@/components/prolx-os/offline-attendance-panel";
import { EmptyState, MetricCard, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { WeeklyHoursChart, type WeeklyHourPoint } from "@/components/prolx-os/weekly-hours-chart";
import { Button } from "@/components/ui/button";
import { workspacePath, type WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export type StaffOverviewPayload = {
  today: TodayAttendanceState;
  openBreak: OpenBreakState;
  unresolvedLegacyCount: number;
  weeklyHours: WeeklyHourPoint[];
  monthlyStats: {
    presentDays: number;
    lateDays: number;
    absentDays: number;
    totalMinutes: number;
  };
  leaveBalances: {
    id: string;
    name: string;
    tracks_balance: boolean;
    available_hours: number;
  }[];
  upcomingHolidays: {
    id: string;
    title: string;
    starts_on: string;
    ends_on: string;
    holiday_type: string;
  }[];
  tasks: {
    id: string;
    title: string;
    status: string;
    due_date: string | null;
    project: string;
  }[];
  unreadNotifications: number;
  schedule: {
    name: string;
    start_time: string;
    end_time: string;
    schedule_type: string;
    daily_minutes?: number | null;
    unpaid_break_minutes?: number | null;
  } | null;
  policy?: Record<string, unknown> | null;
  approvedWorkLocations?: import("@/lib/prolx-os/attendance-types").AuthorizedWorkLocation[];
  todayApprovedLeaveHours?: number;
};

export function StaffOverview({
  grant,
  userName,
  overview,
  offices,
  assignedOfficeId = null,
  unresolvedSessions,
}: {
  grant: WorkspaceGrant;
  userName: string;
  overview: StaffOverviewPayload;
  offices: OfficeGeofence[];
  assignedOfficeId?: string | null;
  unresolvedSessions: UnresolvedSessionItem[];
}) {
  const todayFormatted = new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date());

  const totalHoursMonth = (overview.monthlyStats.totalMinutes / 60).toFixed(1);

  return (
    <div className="space-y-6">
      {/* Personalized Welcome Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#008C83]">Employee Workspace</p>
          <h1 className="[overflow-wrap:anywhere] mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Welcome back, {userName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {todayFormatted}
            {overview.schedule ? ` · ${overview.schedule.name} (${overview.schedule.start_time.slice(0, 5)} – ${overview.schedule.end_time.slice(0, 5)})` : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 [&_a]:min-h-11">
          <Button asChild variant="outline" size="sm">
            <Link href={workspacePath(grant, "leave")}>
              <Calendar size={14} className="mr-1.5" aria-hidden="true" />
              Request Leave
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={workspacePath(grant, "standups")}>
              <Sparkles size={14} className="mr-1.5" aria-hidden="true" />
              Daily Stand-up
            </Link>
          </Button>
          <Button asChild size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
            <Link href={workspacePath(grant, "tasks")}>
              <CheckSquare size={14} className="mr-1.5" aria-hidden="true" />
              My Tasks
            </Link>
          </Button>
        </div>
      </div>

      {/* Attendance Command Card */}
      <AttendanceCommandCenter
        grant={grant}
        today={overview.today}
        openBreak={overview.openBreak}
        offices={offices}
        assignedOfficeId={assignedOfficeId}
        approvedWorkLocations={overview.approvedWorkLocations}
        policy={overview.policy as any}
        schedule={overview.schedule}
        unresolvedSessions={unresolvedSessions}
        todayApprovedLeaveHours={overview.todayApprovedLeaveHours}
      />

      {/* Monthly Summary Metrics */}
      <div className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4 [&>*]:min-w-0 [&_*]:break-words">
        <MetricCard
          label="Present this month"
          value={overview.monthlyStats.presentDays}
          icon={UserCheck}
          accent="attendance"
          subtitle="Recorded present & half days"
          href={workspacePath(grant, "attendance")}
        />
        <MetricCard
          label="Hours logged (month)"
          value={`${totalHoursMonth} h`}
          icon={Clock}
          accent="brand"
          subtitle={`${overview.monthlyStats.lateDays} late arrival(s)`}
          href={workspacePath(grant, "attendance")}
        />
        <MetricCard
          label="Active tasks"
          value={overview.tasks.length}
          icon={CheckSquare}
          accent="projects"
          subtitle="Assigned & in progress"
          href={workspacePath(grant, "tasks")}
        />
        <MetricCard
          label="Unread alerts"
          value={overview.unreadNotifications}
          icon={MessageSquare}
          accent="comms"
          subtitle="Notifications & messages"
          href={workspacePath(grant, "messages")}
        />
      </div>

      {/* 2/3 Main Work + 1/3 Secondary Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main 2/3 Column */}
        <div className="space-y-6 lg:col-span-2">
          {/* Weekly Working Hours Chart */}
          <section className="rounded-xl border bg-card p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">Weekly Working Hours</h2>
                <p className="text-xs text-muted-foreground">Last 7 days recorded attendance</p>
              </div>
              <Link href={workspacePath(grant, "attendance")} className="text-xs font-medium text-[#008C83] hover:underline">
                Full history →
              </Link>
            </div>
            <WeeklyHoursChart data={overview.weeklyHours} />
          </section>

          {/* Assigned Tasks */}
          <section className="rounded-xl border bg-card p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">My Assigned Tasks</h2>
                <p className="text-xs text-muted-foreground">Tasks currently assigned to you</p>
              </div>
              <Link href={workspacePath(grant, "tasks")} className="text-xs font-medium text-[#008C83] hover:underline">
                View all tasks →
              </Link>
            </div>

            {overview.tasks.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="All caught up"
                description="You have no pending tasks assigned right now."
              />
            ) : (
              <div className="divide-y rounded-lg border">
                {overview.tasks.map((task) => (
                  <div key={task.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <FolderKanban size={12} aria-hidden="true" />
                        <span>{task.project}</span>
                        {task.due_date && <span>· Due {task.due_date}</span>}
                      </p>
                    </div>
                    <StatusBadge status={task.status} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Secondary 1/3 Column */}
        <div className="space-y-6">
          {/* Leave Balances */}
          <section className="rounded-xl border bg-card p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">Leave Balances</h2>
              <Link href={workspacePath(grant, "leave")} className="text-xs font-medium text-[#008C83] hover:underline">
                Apply →
              </Link>
            </div>
            {overview.leaveBalances.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tracked leave balances configured.</p>
            ) : (
              <div className="space-y-2.5">
                {overview.leaveBalances.slice(0, 5).map((lb) => (
                  <div key={lb.id} className="flex items-center justify-between rounded-lg border bg-muted/25 px-3 py-2.5 text-sm">
                    <span className="font-medium text-foreground">{lb.name}</span>
                    <span className="font-mono text-xs font-semibold text-[#008C83]">{lb.available_hours} hrs</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Upcoming Holidays */}
          <section className="rounded-xl border bg-card p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">Upcoming Holidays</h2>
              <Link href={workspacePath(grant, "schedules")} className="text-xs font-medium text-[#008C83] hover:underline">
                Calendar →
              </Link>
            </div>
            {overview.upcomingHolidays.length === 0 ? (
              <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <CalendarDays size={16} aria-hidden="true" />
                <span>No upcoming holidays scheduled.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {overview.upcomingHolidays.map((h) => (
                  <div key={h.id} className="flex items-start justify-between gap-2 rounded-lg border bg-muted/25 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{h.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {h.starts_on === h.ends_on ? h.starts_on : `${h.starts_on} – ${h.ends_on}`}
                      </p>
                    </div>
                    <StatusBadge status="holiday" label={h.holiday_type} />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Quick Links */}
          <section className="rounded-xl border bg-card p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold text-foreground">Quick Links</h2>
            <div className="grid grid-cols-2 gap-2 text-sm [&_a]:min-h-11 pb-[env(safe-area-inset-bottom)]">
              <Link href={workspacePath(grant, "timesheets")} className="flex items-center gap-2 rounded-lg border p-2.5 font-medium hover:bg-muted">
                <Clock size={14} className="text-[#008C83]" aria-hidden="true" />
                Timesheets
              </Link>
              <Link href={workspacePath(grant, "payroll")} className="flex items-center gap-2 rounded-lg border p-2.5 font-medium hover:bg-muted">
                <FileEdit size={14} className="text-[#008C83]" aria-hidden="true" />
                Payslips
              </Link>
              <Link href={workspacePath(grant, "profile")} className="flex items-center gap-2 rounded-lg border p-2.5 font-medium hover:bg-muted">
                <UserCheck size={14} className="text-[#008C83]" aria-hidden="true" />
                Certificates
              </Link>
              <Link href={workspacePath(grant, "messages")} className="flex items-center gap-2 rounded-lg border p-2.5 font-medium hover:bg-muted">
                <MessageSquare size={14} className="text-[#008C83]" aria-hidden="true" />
                Messages
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

