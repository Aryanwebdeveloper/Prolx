"use client";

import { useActionState, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from "lucide-react";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import { EmptyState, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export type LegacyAttendanceQueueRow = {
  id: string;
  profile_id: string;
  employee: string;
  business_date: string;
  check_in: string;
  tracking_status: string | null;
  status: string | null;
  notes: string | null;
};

const initialState: MutationState = {};

function formatTime(iso: string) {
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function LegacyReconciliationQueue({
  grant,
  rows,
}: {
  grant: WorkspaceGrant;
  rows: LegacyAttendanceQueueRow[];
}) {
  const [selected, setSelected] = useState<LegacyAttendanceQueueRow | null>(null);
  const [actionMode, setActionMode] = useState<"set_checkout" | "close_invalid">("close_invalid");
  const [checkoutTime, setCheckoutTime] = useState("18:00");
  const [state, formAction, pending] = useActionState(mutateWorkspace, initialState);

  useEffect(() => {
    if (state.success) {
      const t = setTimeout(() => setSelected(null), 1000);
      return () => clearTimeout(t);
    }
  }, [state.success]);

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={CheckCircle2}
        title="No open historical sessions"
        description="All historical attendance sessions have been reconciled."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <div className="text-xs sm:text-sm">
          <p className="font-semibold">Historical Attendance Reconciliation Queue ({rows.length})</p>
          <p className="mt-0.5 opacity-90">
            These historical sessions were left open without a check-out timestamp. Review original check-in data and either record a verified check-out or close the invalid session without fabricating work hours.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b bg-muted/40">
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Employee</th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Business Date</th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Original Check-in</th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Review State</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-muted/25">
                <td className="px-4 py-3 font-medium">{row.employee}</td>
                <td className="px-4 py-3 font-mono text-xs">{row.business_date}</td>
                <td className="px-4 py-3 text-xs">{formatTime(row.check_in)}</td>
                <td className="px-4 py-3">
                  <StatusBadge status="needs_reconciliation" label={row.tracking_status || "Needs Reconciliation"} />
                </td>
                <td className="px-4 py-3 text-right">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelected(row);
                      setActionMode("close_invalid");
                    }}
                  >
                    <Clock size={14} className="mr-1.5 text-[#008C83]" aria-hidden="true" />
                    Reconcile
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Sheet open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle>Reconcile Historical Session</SheetTitle>
                <SheetDescription>
                  Preserve original records while resolving an open historical attendance entry.
                </SheetDescription>
              </SheetHeader>

              <form action={formAction} className="mt-6 space-y-4">
                <input type="hidden" name="org" value={grant.organization_id} />
                <input type="hidden" name="workspace" value={grant.workspace} />
                <input type="hidden" name="intent" value="reconcile-legacy" />
                <input type="hidden" name="id" value={selected.id} />
                <input type="hidden" name="reconcileAction" value={actionMode} />
                <input
                  type="hidden"
                  name="checkOut"
                  value={actionMode === "set_checkout" ? `${selected.business_date}T${checkoutTime}:00+05:00` : ""}
                />

                <div className="rounded-lg border bg-muted/30 p-3.5 text-xs space-y-1">
                  <p><strong>Employee:</strong> {selected.employee}</p>
                  <p><strong>Business date:</strong> {selected.business_date}</p>
                  <p><strong>Recorded check-in:</strong> {formatTime(selected.check_in)}</p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Resolution</p>
                  <button
                    type="button"
                    onClick={() => setActionMode("close_invalid")}
                    className={`w-full rounded-lg border p-3 text-left text-xs ${actionMode === "close_invalid" ? "border-[#008C83] bg-[#008C83]/10" : ""}`}
                  >
                    <p className="font-semibold text-foreground">Close invalid open session</p>
                    <p className="mt-0.5 text-muted-foreground">Marks session reconciled without fabricating a checkout time (0 min).</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionMode("set_checkout")}
                    className={`w-full rounded-lg border p-3 text-left text-xs ${actionMode === "set_checkout" ? "border-[#008C83] bg-[#008C83]/10" : ""}`}
                  >
                    <p className="font-semibold text-foreground">Record verified checkout time</p>
                    <p className="mt-0.5 text-muted-foreground">Sets a verified checkout time on {selected.business_date} and computes minutes.</p>
                  </button>
                </div>

                {actionMode === "set_checkout" && (
                  <label className="grid gap-1.5 text-sm font-medium">
                    <span>Verified check-out time (PKT)</span>
                    <Input
                      type="time"
                      required
                      value={checkoutTime}
                      onChange={(e) => setCheckoutTime(e.target.value)}
                    />
                  </label>
                )}

                <label className="grid gap-1.5 text-sm font-medium">
                  <span>Audit reason (min 5 characters) <span className="text-red-500">*</span></span>
                  <Textarea
                    name="reason"
                    required
                    minLength={5}
                    maxLength={500}
                    rows={3}
                    placeholder="Document why this historical session was closed or corrected..."
                  />
                </label>

                {state.error && (
                  <p role="alert" className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                    <AlertTriangle size={14} aria-hidden="true" />
                    {state.error}
                  </p>
                )}
                {state.success && (
                  <p role="status" className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    Historical session reconciled.
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setSelected(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={pending} className="bg-[#008C83] text-white hover:bg-[#00756E]">
                    {pending ? "Saving..." : "Confirm Reconciliation"}
                  </Button>
                </div>
              </form>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

