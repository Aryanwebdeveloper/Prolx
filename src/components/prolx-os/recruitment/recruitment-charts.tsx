"use client";

import React, { useState } from "react";
import { BarChart3, Table as TableIcon } from "lucide-react";
import { stageLabel } from "@/lib/prolx-os/recruitment";

export type RecruitmentChartsData = {
  byOpening: Array<{ jobId: string; title: string; status: string; count: number }>;
  submissionsOverTime: Array<{ date: string; count: number }>;
  stageDistribution: Array<{ stage: string; count: number }>;
  outcomes: Array<{ outcome: string; label: string; count: number }>;
};

export function RecruitmentCharts({
  charts,
  range,
  timezone,
  onRangeChange,
  onFilterByJob,
  onFilterByStage,
}: {
  charts: RecruitmentChartsData;
  range: string;
  timezone: string;
  onRangeChange: (next: string) => void;
  onFilterByJob: (jobId: string) => void;
  onFilterByStage: (stage: string) => void;
}) {
  const [showTables, setShowTables] = useState(false);

  const maxOpening = Math.max(1, ...charts.byOpening.map((o) => o.count));
  const maxStage = Math.max(1, ...charts.stageDistribution.map((s) => s.count));
  const maxTrend = Math.max(1, ...charts.submissionsOverTime.map((d) => d.count));
  const maxOutcome = Math.max(1, ...charts.outcomes.map((o) => o.count));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground">
            Trend window ({timezone}):
          </span>
          {[
            ["7d", "Last 7 days"],
            ["30d", "Last 30 days"],
            ["90d", "Last 90 days"],
            ["all", "All time"],
          ].map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => onRangeChange(val)}
              aria-pressed={range === val}
              className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-medium ${
                range === val
                  ? "border-[#008C83] bg-[#008C83] text-white"
                  : "border-border bg-card text-foreground hover:bg-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowTables((v) => !v)}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border bg-card px-3 text-xs font-medium hover:bg-muted"
        >
          {showTables ? <BarChart3 size={14} /> : <TableIcon size={14} />}
          {showTables ? "Show charts" : "Accessible table view"}
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* 1. Applications by opening */}
        <section className="rounded-xl border bg-card p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Applications by opening</h3>
            <span className="text-[11px] text-muted-foreground">Click a role to filter</span>
          </div>
          {charts.byOpening.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">No vacancies created yet.</p>
          ) : showTables ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-1.5">Opening</th>
                  <th className="py-1.5">Status</th>
                  <th className="py-1.5 text-right">Unique applications</th>
                </tr>
              </thead>
              <tbody>
                {charts.byOpening.map((row) => (
                  <tr key={row.jobId} className="border-b last:border-0">
                    <td className="py-1.5">
                      <button
                        type="button"
                        onClick={() => onFilterByJob(row.jobId)}
                        className="font-medium text-[#008C83] hover:underline text-left"
                      >
                        {row.title}
                      </button>
                    </td>
                    <td className="py-1.5 text-muted-foreground">{row.status}</td>
                    <td className="py-1.5 text-right font-mono font-semibold">{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="space-y-2">
              {charts.byOpening.map((row) => (
                <button
                  key={row.jobId}
                  type="button"
                  onClick={() => onFilterByJob(row.jobId)}
                  className="group block w-full text-left rounded-lg p-1.5 hover:bg-muted/60 transition-colors"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium truncate pr-2 group-hover:text-[#008C83]">
                      {row.title}{" "}
                      <span className="text-[10px] text-muted-foreground">({row.status})</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{row.count}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#008C83] transition-all"
                      style={{ width: `${Math.max(row.count > 0 ? 6 : 0, (row.count / maxOpening) * 100)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 2. Submissions over time */}
        <section className="rounded-xl border bg-card p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Submissions over time</h3>
            <span className="text-[11px] text-muted-foreground">Unique applications / day</span>
          </div>
          {charts.submissionsOverTime.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">
              No submissions recorded in the selected date window.
            </p>
          ) : showTables ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-1.5">Date ({timezone})</th>
                  <th className="py-1.5 text-right">Applications</th>
                </tr>
              </thead>
              <tbody>
                {charts.submissionsOverTime.map((d) => (
                  <tr key={d.date} className="border-b last:border-0">
                    <td className="py-1.5 font-mono">{d.date}</td>
                    <td className="py-1.5 text-right font-mono font-semibold">{d.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="flex items-end gap-1.5 h-36 pt-4 overflow-x-auto">
              {charts.submissionsOverTime.map((d) => (
                <div key={d.date} className="flex flex-col items-center justify-end h-full min-w-[28px] flex-1">
                  <span className="text-[10px] font-mono font-semibold mb-1">{d.count}</span>
                  <div
                    className="w-full max-w-[32px] rounded-t-md bg-[#008C83]/85"
                    style={{ height: `${Math.max(12, (d.count / maxTrend) * 100)}%` }}
                    title={`${d.date}: ${d.count} applications`}
                  />
                  <span className="mt-1 text-[9px] text-muted-foreground font-mono truncate max-w-full">
                    {d.date.slice(5)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. Current stage distribution */}
        <section className="rounded-xl border bg-card p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Current stage distribution</h3>
            <span className="text-[11px] text-muted-foreground">Click a stage to filter</span>
          </div>
          {showTables ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-1.5">Stage</th>
                  <th className="py-1.5 text-right">Candidates</th>
                </tr>
              </thead>
              <tbody>
                {charts.stageDistribution.map((row) => (
                  <tr key={row.stage} className="border-b last:border-0">
                    <td className="py-1.5">
                      <button
                        type="button"
                        onClick={() => onFilterByStage(row.stage)}
                        className="font-medium text-[#008C83] hover:underline"
                      >
                        {stageLabel(row.stage)}
                      </button>
                    </td>
                    <td className="py-1.5 text-right font-mono font-semibold">{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="space-y-1.5">
              {charts.stageDistribution
                .filter((s) => s.count > 0 || ["new", "shortlisted", "interview_scheduled", "hired"].includes(s.stage))
                .map((row) => (
                  <button
                    key={row.stage}
                    type="button"
                    onClick={() => onFilterByStage(row.stage)}
                    className="group block w-full text-left rounded-lg p-1 hover:bg-muted/60"
                  >
                    <div className="flex items-center justify-between text-xs mb-0.5">
                      <span className="group-hover:text-[#008C83] font-medium">
                        {stageLabel(row.stage)}
                      </span>
                      <span className="font-mono font-semibold">{row.count}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-600"
                        style={{ width: `${Math.max(row.count > 0 ? 6 : 0, (row.count / maxStage) * 100)}%` }}
                      />
                    </div>
                  </button>
                ))}
            </div>
          )}
        </section>

        {/* 4. Hiring outcomes */}
        <section className="rounded-xl border bg-card p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Hiring outcomes</h3>
            <span className="text-[11px] text-muted-foreground">Click an outcome to filter</span>
          </div>
          {showTables ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-1.5">Outcome</th>
                  <th className="py-1.5 text-right">Count</th>
                </tr>
              </thead>
              <tbody>
                {charts.outcomes.map((row) => (
                  <tr key={row.outcome} className="border-b last:border-0">
                    <td className="py-1.5">
                      <button
                        type="button"
                        onClick={() => onFilterByStage(row.outcome)}
                        className="font-medium text-[#008C83] hover:underline"
                      >
                        {row.label}
                      </button>
                    </td>
                    <td className="py-1.5 text-right font-mono font-semibold">{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="space-y-2">
              {charts.outcomes.map((row) => (
                <button
                  key={row.outcome}
                  type="button"
                  onClick={() => onFilterByStage(row.outcome)}
                  className="group block w-full text-left rounded-lg p-1 hover:bg-muted/60"
                >
                  <div className="flex items-center justify-between text-xs mb-0.5">
                    <span className="font-medium group-hover:text-[#008C83]">{row.label}</span>
                    <span className="font-mono font-semibold">{row.count}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        row.outcome === "hired"
                          ? "bg-emerald-600"
                          : row.outcome === "offer"
                            ? "bg-sky-600"
                            : row.outcome === "rejected"
                              ? "bg-rose-500"
                              : "bg-amber-500"
                      }`}
                      style={{ width: `${Math.max(row.count > 0 ? 6 : 0, (row.count / maxOutcome) * 100)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
