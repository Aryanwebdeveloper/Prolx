"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ChartDatum = { name: string; value: number };
export type FinanceMonthDatum = { month: string; revenue: number; expenses: number };

export type AnalyticsBundle = {
  projectStatus?: ChartDatum[];
  taskStatus?: ChartDatum[];
  leadPipeline?: ChartDatum[];
  financeMonthly?: FinanceMonthDatum[];
  attendanceSummary?: ChartDatum[];
};

const COLORS = ["#059669", "#0ea5e9", "#f59e0b", "#6366f1", "#ef4444", "#64748b"];

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex h-52 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
      {label}
    </div>
  );
}

export function AnalyticsCharts({ bundle }: { bundle: AnalyticsBundle }) {
  const finance = bundle.financeMonthly ?? [];
  const projects = bundle.projectStatus ?? [];
  const tasks = bundle.taskStatus ?? [];
  const leads = bundle.leadPipeline ?? [];
  const attendance = bundle.attendanceSummary ?? [];

  const hasFinance = finance.some((m) => Number(m.revenue) > 0 || Number(m.expenses) > 0);

  return (
    <div className="mt-6 grid gap-5 lg:grid-cols-2">
      {bundle.financeMonthly !== undefined && (
        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-1 text-base font-semibold">Revenue vs. Expenses (6 Months · PKR)</h2>
          <p className="mb-4 text-xs text-muted-foreground">Derived from paid invoices and approved expenses.</p>
          {hasFinance ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={finance}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#059669" strokeWidth={2} />
                  <Line type="monotone" dataKey="expenses" name="Expenses" stroke="#ef4444" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart label="No paid invoices or approved expenses recorded in the last 6 months." />
          )}
        </section>
      )}

      {bundle.projectStatus !== undefined && (
        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-1 text-base font-semibold">Project Status Distribution</h2>
          <p className="mb-4 text-xs text-muted-foreground">Live count across authorized operational projects.</p>
          {projects.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={projects} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={82} paddingAngle={3}>
                    {projects.map((entry, idx) => (
                      <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart label="No operational projects recorded yet." />
          )}
        </section>
      )}

      {bundle.taskStatus !== undefined && (
        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-1 text-base font-semibold">Task Delivery Breakdown</h2>
          <p className="mb-4 text-xs text-muted-foreground">Current task counts by workflow state.</p>
          {tasks.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tasks}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="value" name="Tasks" fill="#059669" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart label="No tasks recorded yet." />
          )}
        </section>
      )}

      {bundle.leadPipeline !== undefined && leads.length > 0 && (
        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-1 text-base font-semibold">Sales Pipeline Funnel</h2>
          <p className="mb-4 text-xs text-muted-foreground">Leads grouped by current pipeline stage.</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leads} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} width={85} />
                <Tooltip />
                <Bar dataKey="value" name="Leads" fill="#0ea5e9" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {bundle.attendanceSummary !== undefined && attendance.length > 0 && (
        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-1 text-base font-semibold">30-Day Attendance Classification</h2>
          <p className="mb-4 text-xs text-muted-foreground">Authoritative attendance records over the past 30 days.</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={attendance}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="value" name="Records" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}

