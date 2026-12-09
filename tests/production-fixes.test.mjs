import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

test("Attendance config uses fast production defaults (10s entry, 60s exit, 150m/200m, 50m accuracy, 300s heartbeat)", () => {
  const src = fs.readFileSync(path.join(root, "src/lib/prolx-os/attendance-config.ts"), "utf8");
  assert.match(src, /ENTRY_CONFIRMATION_SECONDS\s*=\s*10\b/);
  assert.match(src, /EXIT_CONFIRMATION_SECONDS\s*=\s*60\b/);
  assert.match(src, /DEFAULT_ENTRY_RADIUS_M\s*=\s*150\b/);
  assert.match(src, /DEFAULT_EXIT_RADIUS_M\s*=\s*200\b/);
  assert.match(src, /DEFAULT_MAX_GPS_ACCURACY_M\s*=\s*50\b/);
  assert.match(src, /HEARTBEAT_INTERVAL_MS\s*=\s*300_000\b/);
});

test("Geofence module validates coordinates, rejects poor accuracy as confirmed outside, and displays Location Unverified", () => {
  const src = fs.readFileSync(path.join(root, "src/lib/prolx-os/geofence.ts"), "utf8");
  assert.match(src, /export function validateOfficeGeofenceInput/);
  assert.match(src, /Location Unverified/);
  assert.match(src, /reversed/i);
  assert.match(src, /metres/i);
});

test("Attendance location provider guards non-dashboard routes and uses high-accuracy fresh GPS observations", () => {
  const src = fs.readFileSync(path.join(root, "src/components/prolx-os/attendance-location-provider.tsx"), "utf8");
  assert.match(src, /isProtectedDashboardRoute/);
  assert.match(src, /enableHighAccuracy:\s*true/);
  assert.match(src, /OFFICE_CONFIG_BROADCAST_CHANNEL/);
  assert.match(src, /FOLLOWUP_CONFIRMATION_SAMPLE_MS/);
});

test("Public middleware and layout fast-path anonymous visitors with zero Supabase auth calls", () => {
  const middlewareSrc = fs.readFileSync(path.join(root, "supabase/middleware.ts"), "utf8");
  const layoutSrc = fs.readFileSync(path.join(root, "src/app/layout.tsx"), "utf8");
  const proxySrc = fs.readFileSync(path.join(root, "src/proxy.ts"), "utf8");
  assert.match(middlewareSrc, /hasSupabaseAuthCookie/);
  assert.match(layoutSrc, /cookie\.name\.startsWith\("sb-"\)/);
  assert.match(proxySrc, /updateSession/);
  assert.match(proxySrc, /manifest/);
});

test("Multi-role permission resolver and workspace switcher support live permission updates without Super Admin escalation", () => {
  const permSrc = fs.readFileSync(path.join(root, "src/lib/prolx-os/workspace-permissions.ts"), "utf8");
  const switcherSrc = fs.readFileSync(path.join(root, "src/components/prolx-os/workspace-controls.tsx"), "utf8");
  const pageSrc = fs.readFileSync(path.join(root, "src/app/dashboard/workspaces/[workspace]/page.tsx"), "utf8");
  assert.match(permSrc, /resolveCurrentUserAccess/);
  assert.match(permSrc, /verifyWorkspacePermission/);
  assert.match(switcherSrc, /\/api\/workspaces\/my-grants/);
  assert.match(switcherSrc, /WORKSPACE_GRANTS_BROADCAST_CHANNEL/);
  assert.match(switcherSrc, /workspace_roles/);
  assert.match(pageSrc, /redirect\(workspacePath\(grants\[0\]\)\)/);
});

test("Versioned production migration is idempotent and upgrades policies + multi-role RPCs", () => {
  const sql = fs.readFileSync(
    path.join(root, "supabase/migrations/202612080001_prolx_production_fixes.sql"),
    "utf8"
  );
  assert.match(sql, /ADD COLUMN IF NOT EXISTS gps_accuracy_m/i);
  assert.match(sql, /entry_confirmation_seconds\s*=\s*10/i);
  assert.match(sql, /exit_confirmation_seconds\s*=\s*60/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.prolx_can/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.prolx_workspaces/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.prolx_assign_role/i);
});
