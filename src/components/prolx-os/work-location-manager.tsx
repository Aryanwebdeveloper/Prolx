"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, Compass, Home, LocateFixed, MapPin, ShieldAlert } from "lucide-react";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import { Choice, Field, labelStatus } from "@/components/prolx-os/records";
import { StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export type WorkLocationRequestRow = {
  id: string;
  profile_id: string;
  employee: string;
  location_type: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  starts_on: string;
  ends_on: string | null;
  reason: string;
  status: string;
  review_note: string | null;
  created_at: string;
};

const initialState: MutationState = {};

export function SmartOfficeCreator({ grant }: { grant: WorkspaceGrant }) {
  const [state, action, pending] = useActionState(mutateWorkspace, initialState);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [entryRadius, setEntryRadius] = useState(150);
  const [exitRadius, setExitRadius] = useState(200);

  function captureGps() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoStatus("Browser geolocation is unavailable. Enter coordinates manually below.");
      return;
    }
    setGeoStatus("Capturing GPS coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        const acc = Math.round(pos.coords.accuracy);
        setAccuracy(acc);
        setGeoStatus(
          acc <= 50
            ? `Coordinates captured (±${acc}m accuracy — high precision).`
            : `Coordinates captured (±${acc}m accuracy — consider moving outdoors or verifying manually).`
        );
      },
      (err) => {
        setGeoStatus(`GPS unavailable (${err.message}). Enter coordinates manually below.`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  const radiusInvalid = exitRadius <= entryRadius;

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 sm:items-end">
      <input type="hidden" name="org" value={grant.organization_id} />
      <input type="hidden" name="workspace" value={grant.workspace} />
      <input type="hidden" name="department" value={grant.department_id ?? ""} />
      <input type="hidden" name="intent" value="office" />

      <Field label="Office / location name" name="name" required placeholder="e.g. Prolx HQ Islamabad" />
      <Field label="Street address" name="address" placeholder="Floor, building, city" />

      <div className="col-span-full flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Compass size={15} className="text-[#008C83]" aria-hidden="true" />
          <span>{geoStatus || "Capture current device GPS or enter coordinates manually."}</span>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={captureGps}>
          <LocateFixed size={14} className="mr-1.5" aria-hidden="true" />
          Use Current Location
        </Button>
      </div>

      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        <span>Latitude</span>
        <Input
          name="lat"
          type="number"
          step="0.000001"
          value={lat}
          onChange={(e) => setLat(e.target.value)}
          placeholder="33.684420"
          className="h-10 bg-background"
        />
      </label>

      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        <span>Longitude</span>
        <Input
          name="lng"
          type="number"
          step="0.000001"
          value={lng}
          onChange={(e) => setLng(e.target.value)}
          placeholder="73.047885"
          className="h-10 bg-background"
        />
      </label>

      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        <span>Entry radius (metres) *</span>
        <Input
          name="entryRadius"
          type="number"
          min={25}
          max={1000}
          value={entryRadius}
          onChange={(e) => setEntryRadius(Number(e.target.value) || 150)}
          required
          className="h-10 bg-background"
        />
      </label>

      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        <span>Exit radius (metres) *</span>
        <Input
          name="exitRadius"
          type="number"
          min={50}
          max={1500}
          value={exitRadius}
          onChange={(e) => setExitRadius(Number(e.target.value) || 200)}
          required
          className="h-10 bg-background"
        />
      </label>

      {accuracy !== null && (
        <p className="col-span-full text-xs text-muted-foreground">
          Last GPS accuracy: ±{accuracy}m · Geofence band: {entryRadius}m entry / {exitRadius}m exit
        </p>
      )}
      {radiusInvalid && (
        <p className="col-span-full flex items-center gap-1.5 text-xs text-red-600">
          <ShieldAlert size={13} /> Exit radius must be greater than entry radius to prevent GPS bounce.
        </p>
      )}

      <div className="col-span-full">
        <Button type="submit" disabled={pending || radiusInvalid} className="bg-[#008C83] text-white hover:bg-[#00756E]">
          {pending ? "Saving..." : "Save & Activate Location"}
        </Button>
      </div>
      {state.error && <p role="alert" className="col-span-full text-sm text-destructive">{state.error}</p>}
      {state.success && <p role="status" className="col-span-full text-sm text-emerald-700 dark:text-emerald-300">{state.success}</p>}
    </form>
  );
}

export function MyWorkLocationsPanel({
  grant,
  requests,
}: {
  grant: WorkspaceGrant;
  requests: WorkLocationRequestRow[];
}) {
  const [state, action, pending] = useActionState(mutateWorkspace, initialState);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [accuracy, setAccuracy] = useState("");
  const [geoMsg, setGeoMsg] = useState<string | null>(null);

  function captureHomeGps() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoMsg("Geolocation is unavailable in this browser.");
      return;
    }
    setGeoMsg("Capturing coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setAccuracy(String(Math.round(pos.coords.accuracy)));
        setGeoMsg(`Location captured (±${Math.round(pos.coords.accuracy)}m). Only HR/Admin can view private home coordinates.`);
      },
      (err) => setGeoMsg(`GPS unavailable (${err.message}). You may still submit with address & reason.`),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Home size={18} className="text-[#008C83]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-foreground">My Work Locations &amp; WFH Requests</h2>
            <p className="text-xs text-muted-foreground">
              Request approval for Work From Home, client visits, or temporary remote locations. Private coordinates are restricted to HR.
            </p>
          </div>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={captureHomeGps}>
          <LocateFixed size={14} className="mr-1.5" aria-hidden="true" />
          Capture Current GPS
        </Button>
      </div>

      {geoMsg && <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{geoMsg}</p>}

      <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:items-end">
        <input type="hidden" name="org" value={grant.organization_id} />
        <input type="hidden" name="workspace" value={grant.workspace} />
        <input type="hidden" name="department" value={grant.department_id ?? ""} />
        <input type="hidden" name="intent" value="work-location-request" />
        <input type="hidden" name="lat" value={lat} />
        <input type="hidden" name="lng" value={lng} />
        <input type="hidden" name="accuracy" value={accuracy} />

        <Choice
          label="Location type"
          name="locationType"
          options={[
            { value: "home", label: "Work From Home (WFH)" },
            { value: "secondary", label: "Secondary Work Location" },
            { value: "temporary_remote", label: "Temporary Remote" },
            { value: "client_site", label: "Client Site Visit" },
            { value: "field_work", label: "Approved Field Work" },
          ]}
        />
        <Field label="Descriptive name" name="name" required placeholder="e.g. Home Office - Rawalpindi" />
        <Field label="Address / Area (private to HR)" name="address" placeholder="Street / Sector / City" />
        <Field label="Start date" name="from" type="date" required />
        <Field label="End date (optional)" name="to" type="date" />
        <Field label="Reason" name="reason" required minLength={5} placeholder="Reason for remote / WFH request" />

        <div className="col-span-full">
          <Button type="submit" disabled={pending} size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
            {pending ? "Submitting..." : "Submit Location Request"}
          </Button>
        </div>
        {state.error && <p role="alert" className="col-span-full text-sm text-destructive">{state.error}</p>}
        {state.success && <p role="status" className="col-span-full text-sm text-emerald-700 dark:text-emerald-300">{state.success}</p>}
      </form>

      {requests.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Location</th>
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Type</th>
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Dates</th>
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Status</th>
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Review note</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-medium text-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin size={12} className="text-[#008C83]" />
                      {r.name}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{labelStatus(r.location_type)}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.starts_on}{r.ends_on ? ` → ${r.ends_on}` : " (Ongoing)"}</td>
                  <td className="px-3 py-2"><StatusBadge status={r.status} /></td>
                  <td className="px-3 py-2 text-muted-foreground">{r.review_note || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function OrganizationSetupChecklist({
  departmentsCount,
  officesCount,
  teamsCount,
  schedulesCount,
  assignedEmployeesCount,
}: {
  departmentsCount: number;
  officesCount: number;
  teamsCount: number;
  schedulesCount: number;
  assignedEmployeesCount: number;
}) {
  const items = [
    { label: "Departments configured", done: departmentsCount > 0, detail: `${departmentsCount} active` },
    { label: "Office locations & geofences", done: officesCount > 0, detail: `${officesCount} configured` },
    { label: "Teams & leads", done: teamsCount > 0, detail: `${teamsCount} active` },
    { label: "Work schedules", done: schedulesCount > 0, detail: `${schedulesCount} configured` },
    { label: "Employees assigned to departments", done: assignedEmployeesCount > 0, detail: `${assignedEmployeesCount} assigned` },
  ];
  const completed = items.filter((i) => i.done).length;

  return (
    <section className="mb-5 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-foreground">Organization Setup Status</h2>
          <p className="text-xs text-muted-foreground">Live configuration checklist from your organization database.</p>
        </div>
        <span className="rounded-full bg-[#008C83]/10 px-3 py-1 text-xs font-semibold text-[#008C83]">
          {completed} / {items.length} Complete
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {items.map((item) => (
          <div key={item.label} className="flex items-start gap-2 rounded-lg border bg-muted/20 p-3 text-xs">
            <CheckCircle2
              size={15}
              className={item.done ? "mt-0.5 shrink-0 text-emerald-600" : "mt-0.5 shrink-0 text-muted-foreground/40"}
            />
            <div>
              <p className="font-medium text-foreground">{item.label}</p>
              <p className="text-muted-foreground">{item.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

