"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Ban,
  Building2,
  CheckCircle2,
  Eye,
  Globe,
  History,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  getUserDetailAction,
  grantOrRevokeWorkspaceAction,
  initiatePasswordResetAction,
  updateAccountLifecycleAction,
  updateDepartmentAndTeamsAction,
  updateEmployeeRecordAction,
  upsertPublicTeamProfileAction,
  type PeopleDirectoryRow,
} from "@/app/dashboard/workspaces/people-actions";
import { ProfilePhotoUploader } from "@/components/prolx-os/profile-photo-cropper";
import { WORKSPACE_GRANTS_BROADCAST_CHANNEL } from "@/components/prolx-os/workspace-controls";
import { EmployeeAvatar, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  accountStatusLabels,
  formatRoleLabel,
  workspaceTitles,
  type Workspace,
  type WorkspaceGrant,
} from "@/lib/prolx-os/workspaces";
import { cn } from "@/lib/utils";

type DrawerTab = "overview" | "personal" | "employment" | "org" | "access" | "public" | "security";

const TABS: { id: DrawerTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "personal", label: "Personal Profile" },
  { id: "employment", label: "Employment" },
  { id: "org", label: "Department & Team" },
  { id: "access", label: "Roles & Access" },
  { id: "public", label: "Public Website Profile" },
  { id: "security", label: "Activity & Security" },
];

const WORKSPACE_OPTIONS: { key: Workspace; label: string; description: string }[] = [
  { key: "staff", label: "Employee / Staff", description: "Personal attendance, tasks, leave, timesheets & payslips." },
  { key: "hr", label: "Human Resources", description: "People directory, attendance, corrections, leave & recruitment." },
  { key: "management", label: "Corporate Management", description: "Cross-department projects, milestones, tasks & performance." },
  { key: "team", label: "Department Head / Team Lead", description: "Department-scoped team tasks, projects & reviews." },
  { key: "sales", label: "Sales & CRM", description: "Leads, client companies, deals & sales pipeline." },
  { key: "finance", label: "Finance & Accounts", description: "Invoices, payments, expenses & payroll." },
  { key: "executive", label: "CEO / Super Admin", description: "Full organization governance, access & system controls." },
];

export function ManageUserDrawer({
  open,
  onOpenChange,
  person,
  grant,
  currentUserId,
  canGrantWorkspaces,
  departments,
  teams,
  managers,
  offices,
  schedules,
  onMutated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  person: PeopleDirectoryRow | null;
  grant: WorkspaceGrant;
  currentUserId: string;
  canGrantWorkspaces?: boolean;
  departments: { id: string; name: string }[];
  teams: { id: string; name: string; department_id: string }[];
  managers: { id: string; full_name: string }[];
  offices: { id: string; name: string }[];
  schedules: { id: string; name: string }[];
  onMutated: () => void;
}) {
  const [tab, setTab] = useState<DrawerTab>("overview");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  // Editable form states
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [employeeCode, setEmployeeCode] = useState("");
  const [designation, setDesignation] = useState("");
  const [employmentType, setEmploymentType] = useState("full_time");
  const [employmentStatus, setEmploymentStatus] = useState("active");
  const [joiningDate, setJoiningDate] = useState("");
  const [workArrangement, setWorkArrangement] = useState<"onsite" | "hybrid" | "remote">("onsite");
  const [officeId, setOfficeId] = useState("");
  const [scheduleId, setScheduleId] = useState("");

  // Org & Teams
  const [departmentId, setDepartmentId] = useState("");
  const [managerId, setManagerId] = useState("");
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);

  // Roles & Access
  const [grantWorkspace, setGrantWorkspace] = useState<Workspace>("hr");
  const [grantDeptId, setGrantDeptId] = useState(departments[0]?.id ?? "");
  const [grantExpiry, setGrantExpiry] = useState("");

  // Public Website Profile
  const [pubStatus, setPubStatus] = useState<"draft" | "pending_review" | "published" | "hidden" | "archived">("draft");
  const [pubDesignation, setPubDesignation] = useState("");
  const [pubDeptName, setPubDeptName] = useState("");
  const [pubDeptId, setPubDeptId] = useState("");
  const [pubBio, setPubBio] = useState("");
  const [pubLinkedin, setPubLinkedin] = useState("");
  const [pubGithub, setPubGithub] = useState("");
  const [pubPortfolio, setPubPortfolio] = useState("");
  const [pubPhotoUrl, setPubPhotoUrl] = useState("");
  const [pubShowPhoto, setPubShowPhoto] = useState(true);
  const [pubShowDesignation, setPubShowDesignation] = useState(true);
  const [pubShowBio, setPubShowBio] = useState(true);
  const [pubLeadership, setPubLeadership] = useState(false);
  const [pubHomepage, setPubHomepage] = useState(false);
  const [pubOrder, setPubOrder] = useState(0);
  const [pubAutoSync, setPubAutoSync] = useState(false);

  // Lifecycle / Delete confirmation
  const [suspendReason, setSuspendReason] = useState("");
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState("");

  async function loadDetail(profileId: string) {
    setLoading(true);
    const res = await getUserDetailAction(grant.organization_id, grant.workspace, profileId);
    setLoading(false);
    if (res.error || !res.data) {
      toast.error(res.error ?? "Failed to load user details.");
      return;
    }
    const d = res.data;
    setDetail(d);
    const p = d.profile;
    const e = d.employee;
    const tm = d.publicProfile;

    setFullName(p.full_name || "");
    setPhone(p.phone || "");
    setBio(p.bio || "");
    setAvatarUrl(p.avatar_url || null);
    setEmployeeCode(e?.employee_code || p.employee_id || "");
    setDesignation(e?.designation || p.designation || "");
    setEmploymentType(e?.employment_type || "full_time");
    setEmploymentStatus(e?.employment_status || "active");
    setJoiningDate((e?.joining_date || p.joining_date || "").slice(0, 10));
    setWorkArrangement((e?.work_arrangement as "onsite" | "hybrid" | "remote") || "onsite");
    setOfficeId(e?.office_id || "");
    setScheduleId(e?.work_schedule_id || "");

    setDepartmentId(e?.department_id || "");
    setManagerId(e?.manager_id || "");
    setSelectedTeamIds((d.teamMemberships ?? []).map((m: any) => m.team_id));

    setPubStatus((tm?.publication_status as any) || "draft");
    setPubDesignation(tm?.role || e?.designation || p.designation || "");
    const deptName = departments.find((dep) => dep.id === (tm?.department_id || e?.department_id))?.name || tm?.department || "Software Development";
    setPubDeptName(deptName);
    setPubDeptId(tm?.department_id || e?.department_id || "");
    setPubBio(tm?.bio || p.bio || "");
    setPubLinkedin(tm?.linkedin_url || "");
    setPubGithub(tm?.github_url || "");
    setPubPortfolio(tm?.portfolio_url || "");
    setPubPhotoUrl(tm?.photo_url || p.avatar_url || "");
    setPubShowPhoto(tm?.show_photo ?? true);
    setPubShowDesignation(tm?.show_designation ?? true);
    setPubShowBio(tm?.show_bio ?? true);
    setPubLeadership(tm?.is_leadership ?? false);
    setPubHomepage(tm?.feature_on_homepage ?? false);
    setPubOrder(tm?.display_order ?? 0);
    setPubAutoSync(tm?.auto_sync_avatar ?? false);
  }

  useEffect(() => {
    if (open && person) {
      setTab("overview");
      setDeleteConfirmEmail("");
      setSuspendReason("");
      void loadDetail(person.id);
    }
  }, [open, person?.id]);

  if (!person) return null;

  const isExecutive = canGrantWorkspaces ?? grant.workspace === "executive";
  const isSelf = person.id === currentUserId;
  const activeGrants = (detail?.workspaceRoles ?? []).filter(
    (r: any) => !r.revoked_at && (!r.expires_at || Date.parse(r.expires_at) > Date.now())
  );

  function broadcastGrantsSync() {
    if (typeof BroadcastChannel !== "undefined") {
      try {
        const ch = new BroadcastChannel(WORKSPACE_GRANTS_BROADCAST_CHANNEL);
        ch.postMessage({ type: "grants_updated", ts: Date.now() });
        ch.close();
      } catch {
        // ignore
      }
    }
  }

  // Deduplicate effective workspaces (normalize base role + workspace_roles)
  const effectiveWorkspaces = Array.from(
    new Set([
      ...(person.status === "active" && person.role !== "client" ? ["staff"] : []),
      ...(person.status === "active" && person.role === "admin" ? ["executive", "hr", "management", "sales", "finance"] : []),
      ...(person.status === "active" && person.role === "hr_manager" ? ["hr"] : []),
      ...(person.status === "active" && person.role === "project_manager" ? ["management"] : []),
      ...(person.status === "active" && person.role === "team_lead" ? ["team"] : []),
      ...(person.status === "active" && person.role === "client" ? ["client"] : []),
      ...activeGrants.map((g: any) => g.workspace),
    ])
  );

  const missingWarnings: string[] = [];
  if (person.role !== "client") {
    if (!employeeCode) missingWarnings.push("Missing Employee ID");
    if (!departmentId) missingWarnings.push("Unassigned Department");
    if (!designation) missingWarnings.push("Missing Designation");
    if (!managerId && person.role !== "admin") missingWarnings.push("No Reporting Manager");
  }

  async function runLifecycle(action: "approve" | "reject" | "suspend" | "reactivate" | "archive" | "delete_restricted") {
    if (!person) return;
    setSaving(true);
    const res = await updateAccountLifecycleAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      profileId: person.id,
      action,
      reason: suspendReason || undefined,
      confirmEmail: deleteConfirmEmail || undefined,
    });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Updated.");
      onMutated();
      if (action === "delete_restricted") onOpenChange(false);
      else void loadDetail(person.id);
    }
  }

  async function saveEmployeeRecord() {
    if (!person) return;
    setSaving(true);
    const res = await updateEmployeeRecordAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      profileId: person.id,
      fullName,
      phone,
      bio,
      designation,
      employeeCode,
      employmentType,
      employmentStatus,
      joiningDate: joiningDate || null,
      workArrangement,
      officeId: officeId || null,
      workScheduleId: scheduleId || null,
    });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Saved.");
      onMutated();
      void loadDetail(person.id);
    }
  }

  async function saveOrgAndTeams() {
    if (!person) return;
    setSaving(true);
    const res = await updateDepartmentAndTeamsAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      profileId: person.id,
      departmentId: departmentId || null,
      managerId: managerId || null,
      teamIds: selectedTeamIds,
    });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Saved.");
      onMutated();
      void loadDetail(person.id);
    }
  }

  async function handleGrantWorkspace() {
    if (!person) return;
    setSaving(true);
    const res = await grantOrRevokeWorkspaceAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      profileId: person.id,
      action: "grant",
      targetWorkspace: grantWorkspace,
      departmentId: grantWorkspace === "team" ? grantDeptId || null : null,
      expiresAt: grantExpiry || null,
    });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Granted.");
      broadcastGrantsSync();
      onMutated();
      void loadDetail(person.id);
    }
  }

  async function handleRevokeWorkspace(grantId: string) {
    if (!person) return;
    setSaving(true);
    const res = await grantOrRevokeWorkspaceAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      profileId: person.id,
      action: "revoke",
      grantId,
    });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Revoked.");
      broadcastGrantsSync();
      onMutated();
      void loadDetail(person.id);
    }
  }

  async function savePublicProfile() {
    if (!person) return;
    setSaving(true);
    const deptName = departments.find((d) => d.id === pubDeptId)?.name || pubDeptName;
    const res = await upsertPublicTeamProfileAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      profileId: person.id,
      fullName: fullName || person.full_name || "Team Member",
      publicDesignation: pubDesignation,
      departmentName: deptName,
      departmentId: pubDeptId || null,
      bio: pubBio,
      linkedinUrl: pubLinkedin,
      githubUrl: pubGithub,
      portfolioUrl: pubPortfolio,
      photoUrl: pubPhotoUrl,
      publicationStatus: pubStatus,
      showPhoto: pubShowPhoto,
      showDesignation: pubShowDesignation,
      showBio: pubShowBio,
      isLeadership: pubLeadership,
      featureOnHomepage: pubHomepage,
      displayOrder: pubOrder,
      autoSyncAvatar: pubAutoSync,
    });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Public profile saved.");
      onMutated();
      void loadDetail(person.id);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader className="border-b pb-4">
          <div className="flex items-start gap-3">
            <EmployeeAvatar name={person.full_name || person.email || "User"} src={avatarUrl ?? person.avatar_url} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle className="truncate">{person.full_name || person.email}</SheetTitle>
                <StatusBadge status={detail?.profile?.status ?? person.status} />
                {(employeeCode || person.employee_code) && (
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-medium text-foreground">
                    {employeeCode || person.employee_code}
                  </span>
                )}
              </div>
              <SheetDescription className="mt-1 truncate">
                {person.email} · {designation || formatRoleLabel(person.role)}
              </SheetDescription>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                  tab === t.id
                    ? "bg-[#008C83] text-white"
                    : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </SheetHeader>

        {loading && !detail ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[#008C83]" />
          </div>
        ) : (
          <div className="mt-5 space-y-5 pb-8">
            {tab === "overview" && (
              <>
                {missingWarnings.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    <div className="flex items-center gap-2 font-semibold">
                      <AlertTriangle size={14} />
                      Missing Configuration Warnings
                    </div>
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                      {missingWarnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid gap-3 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Account Status</p>
                    <p className="mt-0.5 text-sm font-medium">{accountStatusLabels[detail?.profile?.status ?? person.status] ?? person.status}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Employee ID</p>
                    <p className="mt-0.5 font-mono text-sm font-medium">{employeeCode || "Unassigned"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Department</p>
                    <p className="mt-0.5 text-sm font-medium">
                      {departments.find((d) => d.id === departmentId)?.name || "Unassigned"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Reporting Manager</p>
                    <p className="mt-0.5 text-sm font-medium">
                      {managers.find((m) => m.id === managerId)?.full_name || "Unassigned"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Joining Date</p>
                    <p className="mt-0.5 text-sm font-medium">{joiningDate || "Not set"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Base Account Role</p>
                    <p className="mt-0.5 text-sm font-medium">{formatRoleLabel(person.role)}</p>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Assigned Workspaces</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {effectiveWorkspaces.length === 0 ? (
                      <span className="text-xs text-muted-foreground">No active workspace access</span>
                    ) : (
                      effectiveWorkspaces.map((ws) => (
                        <span
                          key={ws}
                          className="inline-flex items-center gap-1 rounded-full border border-[#008C83]/30 bg-[#008C83]/10 px-2.5 py-0.5 text-xs font-medium text-[#008C83]"
                        >
                          <ShieldCheck size={12} />
                          {workspaceTitles[ws as Workspace] ?? formatRoleLabel(ws)}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Account Lifecycle Actions</p>
                  <div className="flex flex-wrap gap-2">
                    {(detail?.profile?.status === "pending" || detail?.profile?.status === "invited") && (
                      <>
                        <Button size="sm" onClick={() => runLifecycle("approve")} disabled={saving} className="bg-emerald-600 text-white hover:bg-emerald-700">
                          <UserCheck size={14} className="mr-1.5" />
                          Approve &amp; Activate
                        </Button>
                        <Button size="sm" variant="destructive" onClick={() => runLifecycle("reject")} disabled={saving}>
                          <XCircle size={14} className="mr-1.5" />
                          Reject
                        </Button>
                      </>
                    )}
                    {detail?.profile?.status === "active" && !isSelf && (
                      <Button size="sm" variant="outline" onClick={() => runLifecycle("suspend")} disabled={saving} className="border-amber-300 text-amber-700 hover:bg-amber-50">
                        <Ban size={14} className="mr-1.5" />
                        Suspend Account
                      </Button>
                    )}
                    {["suspended", "rejected", "archived"].includes(detail?.profile?.status) && (
                      <Button size="sm" onClick={() => runLifecycle("reactivate")} disabled={saving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                        <CheckCircle2 size={14} className="mr-1.5" />
                        Reactivate Account
                      </Button>
                    )}
                    {isExecutive && detail?.profile?.status !== "archived" && !isSelf && (
                      <Button size="sm" variant="outline" onClick={() => runLifecycle("archive")} disabled={saving}>
                        <Archive size={14} className="mr-1.5" />
                        Archive Former Employee
                      </Button>
                    )}
                  </div>
                </div>
              </>
            )}

            {tab === "personal" && (
              <div className="space-y-4">
                <div className="rounded-xl border p-4">
                  <Label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Profile Photo</Label>
                  <ProfilePhotoUploader
                    name={fullName || person.email || "User"}
                    currentUrl={avatarUrl}
                    targetUserId={person.id}
                    orgId={grant.organization_id}
                    workspace={grant.workspace}
                    onUpdated={(url) => {
                      setAvatarUrl(url);
                      if (!pubPhotoUrl && url) setPubPhotoUrl(url);
                      onMutated();
                    }}
                  />
                </div>

                <div className="grid gap-3">
                  <div>
                    <Label htmlFor="mu-fullname">Full Name</Label>
                    <Input id="mu-fullname" value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="mu-phone">Phone Number</Label>
                    <Input id="mu-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+92 300 0000000" className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="mu-bio">Professional Summary / Bio</Label>
                    <Textarea id="mu-bio" rows={4} value={bio} onChange={(e) => setBio(e.target.value)} className="mt-1" />
                  </div>
                </div>
                <Button onClick={saveEmployeeRecord} disabled={saving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                  {saving && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                  Save Personal Profile
                </Button>
              </div>
            )}

            {tab === "employment" && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="mu-empcode">Employee ID</Label>
                    <Input id="mu-empcode" value={employeeCode} onChange={(e) => setEmployeeCode(e.target.value)} placeholder="PRX-1001" className="mt-1 font-mono" />
                  </div>
                  <div>
                    <Label htmlFor="mu-desig">Designation</Label>
                    <Input id="mu-desig" value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Full Stack Developer" className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="mu-emptype">Employment Type</Label>
                    <select id="mu-emptype" value={employmentType} onChange={(e) => setEmploymentType(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                      <option value="full_time">Full Time</option>
                      <option value="part_time">Part Time</option>
                      <option value="contract">Contract</option>
                      <option value="intern">Internship</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mu-empstatus">Employment Status</Label>
                    <select id="mu-empstatus" value={employmentStatus} onChange={(e) => setEmploymentStatus(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                      <option value="active">Active</option>
                      <option value="probation">Probation</option>
                      <option value="onboarding">Onboarding</option>
                      <option value="on_leave">On Leave</option>
                      <option value="suspended">Suspended</option>
                      <option value="terminated">Terminated / Former</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mu-joining">Joining Date</Label>
                    <Input id="mu-joining" type="date" value={joiningDate} onChange={(e) => setJoiningDate(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="mu-arrangement">Work Arrangement</Label>
                    <select id="mu-arrangement" value={workArrangement} onChange={(e) => setWorkArrangement(e.target.value as any)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                      <option value="onsite">On-site</option>
                      <option value="hybrid">Hybrid</option>
                      <option value="remote">Remote</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mu-office">Office Location</Label>
                    <select id="mu-office" value={officeId} onChange={(e) => setOfficeId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                      <option value="">Unassigned</option>
                      {offices.map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mu-schedule">Work Schedule</Label>
                    <select id="mu-schedule" value={scheduleId} onChange={(e) => setScheduleId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                      <option value="">Default Organization Schedule</option>
                      {schedules.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <Button onClick={saveEmployeeRecord} disabled={saving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                  {saving && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                  Save Employment Details
                </Button>
              </div>
            )}

            {tab === "org" && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="mu-dept">Primary Department</Label>
                    <select id="mu-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                      <option value="">Unassigned</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mu-manager">Reporting Manager</Label>
                    <select id="mu-manager" value={managerId} onChange={(e) => setManagerId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                      <option value="">No reporting manager</option>
                      {managers.filter((m) => m.id !== person.id).map((m) => (
                        <option key={m.id} value={m.id}>{m.full_name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <Label className="mb-2 block">Team Memberships</Label>
                  <div className="grid max-h-60 gap-2 overflow-y-auto rounded-xl border p-3 sm:grid-cols-2">
                    {teams.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No teams configured yet.</p>
                    ) : (
                      teams.map((team) => {
                        const checked = selectedTeamIds.includes(team.id);
                        const deptName = departments.find((d) => d.id === team.department_id)?.name;
                        return (
                          <label key={team.id} className="flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-xs hover:bg-muted/40">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedTeamIds([...selectedTeamIds, team.id]);
                                else setSelectedTeamIds(selectedTeamIds.filter((id) => id !== team.id));
                              }}
                              className="mt-0.5 accent-[#008C83]"
                            />
                            <span>
                              <span className="block font-medium text-foreground">{team.name}</span>
                              {deptName && <span className="text-[11px] text-muted-foreground">{deptName}</span>}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                <Button onClick={saveOrgAndTeams} disabled={saving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                  {saving && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                  Save Department &amp; Teams
                </Button>
              </div>
            )}

            {tab === "access" && (
              <div className="space-y-4">
                <div className="rounded-xl border p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Active Workspace Grants</p>
                  <div className="mt-3 space-y-2">
                    {activeGrants.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Using base account access ({formatRoleLabel(person.role)}) only.
                      </p>
                    ) : (
                      activeGrants.map((g: any) => (
                        <div key={g.id} className="flex items-center justify-between rounded-lg border bg-muted/20 px-3 py-2 text-xs">
                          <div>
                            <p className="font-semibold text-foreground">{workspaceTitles[g.workspace as Workspace] ?? g.workspace}</p>
                            <p className="text-muted-foreground">
                              {g.department_id ? `Department: ${departments.find((d) => d.id === g.department_id)?.name ?? "Scoped"}` : "Organization-wide"}
                              {g.expires_at ? ` · Expires ${g.expires_at.slice(0, 10)}` : " · Permanent"}
                            </p>
                          </div>
                          {isExecutive && !isSelf && (
                            <Button size="sm" variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => handleRevokeWorkspace(g.id)} disabled={saving}>
                              Revoke
                            </Button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {isExecutive && !isSelf && person.role !== "client" && (
                  <div className="space-y-3 rounded-xl border p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Grant Additional Workspace</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {WORKSPACE_OPTIONS.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setGrantWorkspace(opt.key)}
                          className={cn(
                            "rounded-xl border p-3 text-left transition-colors",
                            grantWorkspace === opt.key ? "border-[#008C83] bg-[#008C83]/5" : "hover:bg-muted/40"
                          )}
                        >
                          <p className="text-xs font-semibold text-foreground">{opt.label}</p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">{opt.description}</p>
                        </button>
                      ))}
                    </div>

                    {grantWorkspace === "team" && (
                      <div>
                        <Label htmlFor="mu-grant-dept">Department Scope (Required)</Label>
                        <select id="mu-grant-dept" value={grantDeptId} onChange={(e) => setGrantDeptId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <Label htmlFor="mu-grant-expiry">Optional Expiration Date (leave empty for permanent)</Label>
                      <Input id="mu-grant-expiry" type="date" value={grantExpiry} onChange={(e) => setGrantExpiry(e.target.value)} className="mt-1" />
                    </div>

                    <Button onClick={handleGrantWorkspace} disabled={saving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                      {saving && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                      Grant Workspace Access
                    </Button>
                  </div>
                )}
              </div>
            )}

            {tab === "public" && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="mu-pub-status">Publication Status</Label>
                    <select id="mu-pub-status" value={pubStatus} onChange={(e) => setPubStatus(e.target.value as any)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                      <option value="draft">Draft (Internal Only)</option>
                      <option value="pending_review">Pending Review</option>
                      <option value="published">Published (Live on Website)</option>
                      <option value="hidden">Hidden</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mu-pub-order">Display Order</Label>
                    <Input id="mu-pub-order" type="number" value={pubOrder} onChange={(e) => setPubOrder(Number(e.target.value))} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="mu-pub-desig">Public Designation</Label>
                    <Input id="mu-pub-desig" value={pubDesignation} onChange={(e) => setPubDesignation(e.target.value)} placeholder="Senior Full Stack Engineer" className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="mu-pub-dept">Public Department</Label>
                    <select id="mu-pub-dept" value={pubDeptId} onChange={(e) => setPubDeptId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                      <option value="">Select department</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <Label htmlFor="mu-pub-bio">Public Biography</Label>
                  <Textarea id="mu-pub-bio" rows={3} value={pubBio} onChange={(e) => setPubBio(e.target.value)} className="mt-1" />
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="mu-pub-li">LinkedIn URL</Label>
                    <Input id="mu-pub-li" value={pubLinkedin} onChange={(e) => setPubLinkedin(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="mu-pub-gh">GitHub URL</Label>
                    <Input id="mu-pub-gh" value={pubGithub} onChange={(e) => setPubGithub(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="mu-pub-pf">Portfolio URL</Label>
                    <Input id="mu-pub-pf" value={pubPortfolio} onChange={(e) => setPubPortfolio(e.target.value)} className="mt-1" />
                  </div>
                </div>

                <div className="grid gap-3 rounded-xl border p-3.5 sm:grid-cols-2">
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>Show Profile Photo</span>
                    <Switch checked={pubShowPhoto} onCheckedChange={setPubShowPhoto} />
                  </label>
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>Show Designation</span>
                    <Switch checked={pubShowDesignation} onCheckedChange={setPubShowDesignation} />
                  </label>
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>Show Biography</span>
                    <Switch checked={pubShowBio} onCheckedChange={setPubShowBio} />
                  </label>
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>Executive / Leadership Section</span>
                    <Switch checked={pubLeadership} onCheckedChange={setPubLeadership} />
                  </label>
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>Feature on Homepage</span>
                    <Switch checked={pubHomepage} onCheckedChange={setPubHomepage} />
                  </label>
                  <label className="flex items-center justify-between text-xs font-medium">
                    <span>Auto-sync Avatar Updates</span>
                    <Switch checked={pubAutoSync} onCheckedChange={setPubAutoSync} />
                  </label>
                </div>

                {/* Live Public Card Preview */}
                <div className="rounded-xl border bg-[#F5F8F8] p-4">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#008C83]">
                    <Eye size={13} />
                    Live Public Website Card Preview
                  </div>
                  <div className="flex items-center gap-4 rounded-xl border border-[#DFE8E7] bg-white p-3.5">
                    {pubShowPhoto ? (
                      <EmployeeAvatar name={fullName || "Member"} src={pubPhotoUrl || avatarUrl} size="lg" />
                    ) : (
                      <EmployeeAvatar name={fullName || "Member"} src={null} size="lg" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#101828]">{fullName || person.full_name}</p>
                      {pubShowDesignation && (
                        <p className="truncate text-xs text-[#52696B]">{pubDesignation || "Team Member"}</p>
                      )}
                      <span className="mt-1 inline-block rounded-full bg-[#EAF5F3] px-2 py-0.5 text-[10px] font-semibold text-[#008C83]">
                        {pubLeadership ? "Leadership" : departments.find((d) => d.id === pubDeptId)?.name || pubDeptName}
                      </span>
                    </div>
                  </div>
                </div>

                <Button onClick={savePublicProfile} disabled={saving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                  {saving && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                  Save Public Website Profile
                </Button>
              </div>
            )}

            {tab === "security" && (
              <div className="space-y-4">
                <div className="rounded-xl border p-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Security Operations</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        setSaving(true);
                        const res = await initiatePasswordResetAction(grant.organization_id, grant.workspace, person.id);
                        setSaving(false);
                        if (res.error) toast.error(res.error);
                        else toast.success(res.success ?? "Reset email sent.");
                      }}
                      disabled={saving}
                    >
                      <KeyRound size={14} className="mr-1.5" />
                      Send Password Recovery Link
                    </Button>
                  </div>
                  {!isSelf && (
                    <div className="pt-2">
                      <Label htmlFor="mu-suspend-reason" className="text-xs">Suspension / Archive Reason (optional)</Label>
                      <Input id="mu-suspend-reason" value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} placeholder="Reason recorded in audit log..." className="mt-1" />
                    </div>
                  )}
                </div>

                {isExecutive && !isSelf && (
                  <div className="rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/50 dark:bg-red-950/20 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300">
                      <Trash2 size={14} />
                      Restricted Account Deletion
                    </div>
                    <p className="text-xs text-red-700/90 dark:text-red-300/90">
                      Blocked automatically if attendance, leave, letter, or invoice history exists. Use Archive to preserve historical data.
                    </p>
                    <Input
                      value={deleteConfirmEmail}
                      onChange={(e) => setDeleteConfirmEmail(e.target.value)}
                      placeholder={`Type ${person.email} to confirm`}
                      className="bg-background"
                    />
                    <Button size="sm" variant="destructive" onClick={() => runLifecycle("delete_restricted")} disabled={saving}>
                      Permanently Delete Account
                    </Button>
                  </div>
                )}

                <div className="rounded-xl border p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <History size={13} />
                    Audit History
                  </div>
                  {(detail?.auditLogs ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No recorded audit events for this user yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {(detail?.auditLogs ?? []).map((log: any) => (
                        <div key={log.id} className="rounded-lg border bg-muted/20 p-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-foreground">{log.action}</span>
                            <span className="text-[11px] text-muted-foreground">{new Date(log.created_at).toLocaleString()}</span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {log.workspace} · {JSON.stringify(log.changes)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

