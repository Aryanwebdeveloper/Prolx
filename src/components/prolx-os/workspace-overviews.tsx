import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  CheckSquare,
  CreditCard,
  FileCheck2,
  FolderKanban,
  LifeBuoy,
  Receipt,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { AnalyticsCharts, type AnalyticsBundle } from "@/components/prolx-os/analytics-charts";
import { ErrorState, MetricCard, PageHeader, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { workspacePath, type Workspace, type WorkspaceGrant } from "@/lib/prolx-os/workspaces";

const fmtAmount = new Intl.NumberFormat("en-PK", { minimumFractionDigits: 0, maximumFractionDigits: 0 });

export async function renderWorkspaceOverview({
  workspace,
  grant,
  supabase,
  path,
}: {
  workspace: Workspace;
  grant: WorkspaceGrant;
  supabase: SupabaseClient;
  path: string;
}) {
  const scope = { p_org: grant.organization_id, p_workspace: workspace };
  const deptScope = { ...scope, p_department: grant.department_id };

  const analyticsRes = await supabase.rpc("prolx_analytics_bundle", deptScope);
  const bundle = (analyticsRes.data ?? null) as AnalyticsBundle | null;

  if (workspace === "hr") {
    const [accountsRes, leaveRes, appsRes, corrRes] = await Promise.all([
      supabase.rpc("prolx_accounts", { ...scope, p_offset: 0, p_search: "" }),
      supabase.rpc("prolx_leave_requests", { ...scope, p_offset: 0 }),
      supabase.rpc("prolx_applications", { ...scope, p_offset: 0 }),
      supabase.rpc("prolx_attendance_corrections", { ...scope, p_offset: 0 }),
    ]);

    if (accountsRes.error && leaveRes.error) {
      return <ErrorState title="HR overview could not be loaded" retryHref={path} diagnosticCode={accountsRes.error.code} />;
    }

    const employees = ((accountsRes.data ?? []) as { status: string; role: string }[]).filter(
      (a) => a.status === "active" && a.role !== "client"
    );
    const pendingLeave = ((leaveRes.data ?? []) as { status: string }[]).filter((r) => r.status === "pending").length;
    const activeApps = ((appsRes.data ?? []) as { stage: string }[]).filter(
      (a) => !["hired", "rejected"].includes(a.stage)
    ).length;
    const pendingCorr = ((corrRes.data ?? []) as { status: string }[]).filter((c) => c.status === "pending").length;

    return (
      <div className="space-y-6">
        <PageHeader
          title="HR Command Center"
          description="People operations, attendance compliance, leave approvals, and talent pipeline."
          actions={
            <>
              <Button asChild variant="outline" size="sm">
                <Link href={workspacePath(grant, "schedules")}>
                  <Calendar size={14} className="mr-1.5" aria-hidden="true" />
                  Add Holiday
                </Link>
              </Button>
              <Button asChild size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
                <Link href={workspacePath(grant, "directory")}>
                  <Users size={14} className="mr-1.5" aria-hidden="true" />
                  Employee Directory
                </Link>
              </Button>
            </>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Active employees" value={employees.length} icon={Users} accent="hr" href={workspacePath(grant, "directory")} />
          <MetricCard label="Pending leave" value={pendingLeave} icon={Calendar} accent="warning" href={workspacePath(grant, "leave")} />
          <MetricCard label="Pending corrections" value={pendingCorr} icon={FileCheck2} accent="attendance" href={workspacePath(grant, "corrections")} />
          <MetricCard label="Active candidates" value={activeApps} icon={UserPlus} accent="projects" href={`${workspacePath(grant, "recruitment")}&tab=applications`} />
        </div>

        {bundle && <AnalyticsCharts bundle={{ attendanceSummary: bundle.attendanceSummary }} />}
      </div>
    );
  }

  if (workspace === "management" || workspace === "team") {
    const [projectsRes, tasksRes] = await Promise.all([
      supabase.rpc("prolx_projects", { ...deptScope, p_search: "", p_offset: 0 }),
      supabase.rpc("prolx_tasks", { ...deptScope, p_search: "", p_offset: 0 }),
    ]);

    if (projectsRes.error && tasksRes.error) {
      return <ErrorState title="Operations overview could not be loaded" retryHref={path} diagnosticCode={projectsRes.error.code} />;
    }

    const projects = (projectsRes.data ?? []) as { id: string; name: string; status: string; task_count: number; completed_tasks: number }[];
    const tasks = (tasksRes.data ?? []) as { id: string; status: string }[];
    const activeProjects = projects.filter((p) => p.status === "active").length;
    const reviewTasks = tasks.filter((t) => t.status === "review").length;
    const openTasks = tasks.filter((t) => t.status !== "done").length;

    return (
      <div className="space-y-6">
        <PageHeader
          title={workspace === "team" ? "Team Lead Overview" : "Corporate Operations Overview"}
          description={workspace === "team" ? "Department-scoped delivery, tasks, and team progress." : "Cross-department project delivery, milestones, and workload."}
          actions={
            <Button asChild size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
              <Link href={workspacePath(grant, "tasks")}>
                <CheckSquare size={14} className="mr-1.5" aria-hidden="true" />
                Manage Tasks
              </Link>
            </Button>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Total projects" value={projects.length} icon={FolderKanban} accent="projects" href={workspacePath(grant, "projects")} />
          <MetricCard label="Active projects" value={activeProjects} icon={Briefcase} accent="attendance" href={workspacePath(grant, "projects")} />
          <MetricCard label="Open tasks" value={openTasks} icon={CheckSquare} accent="brand" href={workspacePath(grant, "tasks")} />
          <MetricCard label="Awaiting review" value={reviewTasks} icon={UserCheck} accent="warning" href={workspacePath(grant, "tasks")} />
        </div>

        {bundle && <AnalyticsCharts bundle={{ projectStatus: bundle.projectStatus, taskStatus: bundle.taskStatus }} />}
      </div>
    );
  }

  if (workspace === "sales") {
    const [leadsRes, dealsRes] = await Promise.all([
      supabase.rpc("prolx_leads", { ...scope, p_search: "", p_offset: 0 }),
      supabase.rpc("prolx_deals", { ...scope, p_offset: 0 }),
    ]);

    if (leadsRes.error && dealsRes.error) {
      return <ErrorState title="Sales overview could not be loaded" retryHref={path} diagnosticCode={leadsRes.error.code} />;
    }

    const leads = (leadsRes.data ?? []) as { stage: string }[];
    const deals = (dealsRes.data ?? []) as { stage: string; amount: number }[];
    const openLeads = leads.filter((l) => ["new", "qualified", "proposal"].includes(l.stage)).length;
    const activeDeals = deals.filter((d) => !["closed_won", "closed_lost"].includes(d.stage));
    const pipelineVal = activeDeals.reduce((sum, d) => sum + Number(d.amount || 0), 0);
    const wonDeals = deals.filter((d) => d.stage === "closed_won").length;

    return (
      <div className="space-y-6">
        <PageHeader
          title="Sales & CRM Overview"
          description="Lead qualification, active pipeline value, and deal conversion."
          actions={
            <Button asChild size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
              <Link href={workspacePath(grant, "leads")}>
                <TrendingUp size={14} className="mr-1.5" aria-hidden="true" />
                Open Pipeline
              </Link>
            </Button>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Open leads" value={openLeads} icon={BarChart3} accent="brand" href={workspacePath(grant, "leads")} />
          <MetricCard label="Active deals" value={activeDeals.length} icon={Building2} accent="projects" href={workspacePath(grant, "deals")} />
          <MetricCard label="Pipeline value (PKR)" value={fmtAmount.format(pipelineVal)} icon={Wallet} accent="finance" href={workspacePath(grant, "deals")} />
          <MetricCard label="Closed won" value={wonDeals} icon={TrendingUp} accent="attendance" href={workspacePath(grant, "deals")} />
        </div>

        {bundle && <AnalyticsCharts bundle={{ leadPipeline: bundle.leadPipeline }} />}
      </div>
    );
  }

  if (workspace === "finance") {
    const [invRes, expRes] = await Promise.all([
      supabase.rpc("prolx_invoices", { ...scope, p_search: "", p_offset: 0 }),
      supabase.rpc("prolx_expenses", { ...scope, p_offset: 0 }),
    ]);

    if (invRes.error && expRes.error) {
      return <ErrorState title="Finance overview could not be loaded" retryHref={path} diagnosticCode={invRes.error.code} />;
    }

    const invoices = (invRes.data ?? []) as { status: string; total: number }[];
    const expenses = (expRes.data ?? []) as { amount_pkr: number }[];
    const received = invoices.filter((i) => i.status === "paid").reduce((s, i) => s + Number(i.total || 0), 0);
    const outstanding = invoices.filter((i) => ["sent", "overdue"].includes(i.status)).reduce((s, i) => s + Number(i.total || 0), 0);
    const totalExp = expenses.reduce((s, e) => s + Number(e.amount_pkr || 0), 0);

    return (
      <div className="space-y-6">
        <PageHeader
          title="Finance & Accounts Overview"
          description="Invoiced revenue, receivables, approved expenses, and payroll."
          actions={
            <Button asChild size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
              <Link href={workspacePath(grant, "invoices")}>
                <Receipt size={14} className="mr-1.5" aria-hidden="true" />
                Manage Invoices
              </Link>
            </Button>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Received (PKR)" value={fmtAmount.format(received)} icon={Wallet} accent="attendance" href={workspacePath(grant, "invoices")} />
          <MetricCard label="Outstanding (PKR)" value={fmtAmount.format(outstanding)} icon={Receipt} accent="warning" href={workspacePath(grant, "invoices")} />
          <MetricCard label="Expenses (PKR)" value={fmtAmount.format(totalExp)} icon={CreditCard} accent="danger" href={workspacePath(grant, "expenses")} />
          <MetricCard label="Total invoices" value={invoices.length} icon={BarChart3} accent="finance" href={workspacePath(grant, "invoices")} />
        </div>

        {bundle && <AnalyticsCharts bundle={{ financeMonthly: bundle.financeMonthly }} />}
      </div>
    );
  }

  // Client Portal Overview
  const [projRes, invRes, ticketsRes] = await Promise.all([
    supabase.rpc("prolx_projects", { ...deptScope, p_search: "", p_offset: 0 }),
    supabase.rpc("prolx_invoices", { ...scope, p_search: "", p_offset: 0 }),
    supabase.rpc("prolx_tickets", { ...scope, p_offset: 0 }),
  ]);

  if (projRes.error && invRes.error) {
    return <ErrorState title="Client portal could not be loaded" retryHref={path} diagnosticCode={projRes.error.code} />;
  }

  const projects = (projRes.data ?? []) as { id: string; name: string; status: string; completed_tasks: number; task_count: number }[];
  const invoices = (invRes.data ?? []) as { id: string; status: string; total: number }[];
  const tickets = (ticketsRes.data ?? []) as { status: string }[];
  const outstandingCount = invoices.filter((i) => ["sent", "overdue"].includes(i.status)).length;
  const openTickets = tickets.filter((t) => t.status !== "closed").length;

  return (
    <div className="space-y-5 pb-[env(safe-area-inset-bottom)] [overflow-wrap:anywhere] [&_a]:min-h-11">
      <PageHeader
        title="Client Portal"
        description="Track your active projects, deliverables, invoices, and support requests."
        actions={
          <Button asChild size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
            <Link href={workspacePath(grant, "tickets")}>
              <LifeBuoy size={14} className="mr-1.5" aria-hidden="true" />
              Request Support
            </Link>
          </Button>
        }
      />

      {(projRes.error||invRes.error||ticketsRes.error)&&<ErrorState title="Some portal information could not load" retryHref={path}/>}<nav aria-label="Next steps" className="flex flex-wrap gap-3 sm:hidden">{outstandingCount>0&&<Link className="rounded-lg bg-primary text-primary-foreground px-3 py-3" href={workspacePath(grant,"invoices")}>Review unpaid invoices</Link>}<Link className="rounded-lg border px-3 py-3" href={workspacePath(grant,"projects")}>View projects</Link><Link className="rounded-lg border px-3 py-3" href={workspacePath(grant,"messages")}>Messages</Link></nav><div className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4 [&>*]:min-w-0">
        <MetricCard label="Your projects" value={projRes.error?"—":projects.length} icon={FolderKanban} accent="projects" href={workspacePath(grant, "projects")} />
        <MetricCard label="Invoices" value={invRes.error?"—":invoices.length} icon={Receipt} accent="finance" href={workspacePath(grant, "invoices")} />
        <MetricCard label="Awaiting payment" value={invRes.error?"—":outstandingCount} icon={CreditCard} accent="warning" href={workspacePath(grant, "invoices")} />
        <MetricCard label="Open tickets" value={ticketsRes.error?"—":openTickets} icon={LifeBuoy} accent="comms" href={workspacePath(grant, "tickets")} />
      </div>

      {projects.length > 0 && (
        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-4 text-base font-semibold">Project Progress</h2>
          <div className="divide-y rounded-lg border">
            {projects.slice(0, 5).map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-medium text-foreground">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.completed_tasks} of {p.task_count} deliverables completed</p>
                </div>
                <StatusBadge status={p.status} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

