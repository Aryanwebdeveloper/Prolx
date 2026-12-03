"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  Award,
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  FileCheck2,
  FileText,
  FolderKanban,
  Globe,
  HelpCircle,
  Home,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { signOutAction } from "@/app/actions";
import { CommandSearch } from "@/components/prolx-os/command-search";
import { NotificationCenter, type NotificationItem } from "@/components/prolx-os/notification-center";
import { EmployeeAvatar } from "@/components/prolx-os/ui-primitives";
import { WorkspaceAppearance, WorkspaceSwitcher, WorkspaceThemeButton } from "@/components/prolx-os/workspace-controls";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { workspacePath, workspaceTitles, type Workspace, type WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export const sectionLabels = {
  overview: "Overview",
  directory: "People management",
  organization: "Departments & teams",
  access: "Roles & access",
  projects: "Projects",
  milestones: "Milestones & risks",
  tasks: "Tasks",
  standups: "Daily stand-ups",
  timesheets: "Timesheets",
  attendance: "Attendance",
  corrections: "Corrections",
  schedules: "Calendar & holidays",
  leave: "Leave management",
  recruitment: "Recruitment",
  onboarding: "Onboarding & exit",
  performance: "Performance",
  assets: "Office assets",
  leads: "Leads & CRM",
  deals: "Clients & deals",
  invoices: "Invoices",
  expenses: "Expenses",
  payroll: "Payroll & payslips",
  tickets: "Support & requests",
  messages: "Messages",
  audit: "Audit logs",
  jobs: "System & jobs",
  documents: "Letters & certificates",
  cms: "Website CMS & accounts",
  profile: "Profile & certificates",
} as const;

export type Section = keyof typeof sectionLabels;

const SECTION_ICONS: Record<Section, typeof Home> = {
  overview: LayoutDashboard,
  directory: Users,
  organization: Building2,
  access: ShieldCheck,
  projects: FolderKanban,
  milestones: Activity,
  tasks: CheckSquare,
  standups: Sparkles,
  timesheets: Clock,
  attendance: UserCheck,
  corrections: FileCheck2,
  schedules: CalendarDays,
  leave: Calendar,
  recruitment: UserPlus,
  onboarding: Briefcase,
  performance: TrendingUp,
  assets: Package,
  leads: BarChart3,
  deals: Building2,
  invoices: Receipt,
  expenses: CreditCard,
  payroll: Wallet,
  tickets: LifeBuoy,
  messages: MessageSquare,
  audit: FileText,
  jobs: Settings,
  documents: FileText,
  cms: Globe,
  profile: Award,
};

type NavGroup = {
  id: string;
  label: string;
  items: Section[];
};

const WORKSPACE_GROUPS: Record<Workspace, NavGroup[]> = {
  executive: [
    { id: "overview", label: "Overview", items: ["overview"] },
    { id: "org", label: "Organization", items: ["directory", "organization"] },
    { id: "hr", label: "People & HR", items: ["attendance", "leave", "schedules", "corrections", "recruitment", "onboarding", "performance", "assets"] },
    { id: "ops", label: "Operations", items: ["projects", "tasks", "milestones", "standups", "timesheets"] },
    { id: "biz", label: "Business", items: ["leads", "deals", "invoices", "expenses", "payroll"] },
    { id: "comms", label: "Communication", items: ["messages", "tickets", "documents"] },
    { id: "admin", label: "Administration", items: ["cms", "audit", "jobs", "profile"] },
  ],
  hr: [
    { id: "overview", label: "Overview", items: ["overview"] },
    { id: "people", label: "People", items: ["directory", "organization", "recruitment", "onboarding"] },
    { id: "time", label: "Attendance & Leave", items: ["attendance", "corrections", "leave", "schedules"] },
    { id: "talent", label: "Talent & Assets", items: ["performance", "assets", "documents"] },
    { id: "comms", label: "Communication", items: ["messages", "profile"] },
  ],
  management: [
    { id: "overview", label: "Overview", items: ["overview"] },
    { id: "delivery", label: "Delivery", items: ["projects", "milestones", "tasks", "standups", "timesheets"] },
    { id: "org", label: "Teams & Performance", items: ["organization", "performance"] },
    { id: "comms", label: "Support & Comms", items: ["tickets", "messages", "profile"] },
  ],
  team: [
    { id: "overview", label: "Overview", items: ["overview"] },
    { id: "work", label: "Team Work", items: ["tasks", "projects", "milestones", "standups", "timesheets"] },
    { id: "people", label: "Team & Comms", items: ["performance", "messages", "profile"] },
  ],
  staff: [
    { id: "overview", label: "Overview", items: ["overview"] },
    { id: "work", label: "My Work", items: ["tasks", "projects", "standups", "timesheets"] },
    { id: "time", label: "Attendance & Leave", items: ["attendance", "leave", "schedules"] },
    { id: "career", label: "My Career", items: ["performance", "payroll", "profile"] },
    { id: "comms", label: "Communication", items: ["messages"] },
  ],
  client: [
    { id: "overview", label: "Overview", items: ["overview"] },
    { id: "delivery", label: "Projects", items: ["projects", "milestones"] },
    { id: "billing", label: "Billing & Docs", items: ["invoices", "profile"] },
    { id: "support", label: "Support", items: ["tickets", "messages"] },
  ],
  sales: [
    { id: "overview", label: "Overview", items: ["overview"] },
    { id: "crm", label: "Pipeline", items: ["leads", "deals"] },
    { id: "comms", label: "Communication", items: ["messages", "profile"] },
  ],
  finance: [
    { id: "overview", label: "Overview", items: ["overview"] },
    { id: "accounts", label: "Accounts", items: ["invoices", "expenses", "payroll", "timesheets"] },
    { id: "comms", label: "Communication", items: ["messages", "profile"] },
  ],
};

const SIDEBAR_STORAGE_KEY = "prolx-os-sidebar-collapsed";

export function WorkspaceShellClient({
  grant,
  grants,
  departmentNames,
  section,
  sections,
  email,
  userName,
  avatarUrl,
  notifications = [],
  children,
}: {
  grant: WorkspaceGrant;
  grants: WorkspaceGrant[];
  departmentNames: Record<string, string>;
  section: Section;
  sections: readonly Section[];
  email?: string;
  userName?: string;
  avatarUrl?: string | null;
  notifications?: NotificationItem[];
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const allowedSet = new Set<Section>(sections);
  const groups = (WORKSPACE_GROUPS[grant.workspace] ?? [])
    .map((g) => ({ ...g, items: g.items.filter((item) => allowedSet.has(item)) }))
    .filter((g) => g.items.length > 0);

  // Auto-expand the group containing the active section, plus overview/first group
  const activeGroupId = groups.find((g) => g.items.includes(section))?.id;
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const g of groups) {
      initial[g.id] = g.id === activeGroupId || groups.length <= 3 || g.items.includes("attendance");
    }
    return initial;
  });

  useEffect(() => {
    setMounted(true);
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "true") setCollapsed(true);
    } catch { }
  }, []);

  useEffect(() => {
    try {
      const target = workspacePath(grant);
      document.cookie = `prolx_last_workspace=${encodeURIComponent(target)}; path=/; max-age=2592000; samesite=lax`;
    } catch { }
  }, [grant]);

  useEffect(() => {
    if (activeGroupId) {
      setOpenGroups((prev) => ({ ...prev, [activeGroupId]: true }));
    }
  }, [activeGroupId]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch { }
      return next;
    });
  }

  function toggleGroup(id: string) {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const commandItems = sections.map((item) => ({
    id: item,
    label: sectionLabels[item],
    href: workspacePath(grant, item),
  }));

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const displayName = userName || email?.split("@")[0] || "Team Member";
  const scopeLabel = grant.department_id
    ? departmentNames[grant.department_id] || "Department"
    : grant.organization_name;

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-[#101828] text-slate-200">
      {/* Brand header */}
      <div className={cn("flex h-16 shrink-0 items-center border-b border-white/10 px-4", collapsed && !isMobile ? "justify-center px-2" : "justify-between")}>
        <Link href={workspacePath(grant, "overview")} className="flex items-center gap-2.5 overflow-hidden" onClick={() => setMobileOpen(false)}>
          {collapsed && !isMobile ? (
            <Image src="/brand/symbol.png" alt="Prolx" width={28} height={28} className="shrink-0" />
          ) : (
            <Image src="/brand/prolx-on-dark.png" alt="Prolx Limited" width={116} height={28} className="h-7 w-auto object-contain" />
          )}
        </Link>
        {!collapsed && !isMobile && (
          <span className="rounded bg-[#1D2939] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#5EEAD4]">
            OS 3.0
          </span>
        )}
      </div>

      {/* Workspace identity pill */}
      {(!collapsed || isMobile) && (
        <div className="mx-3 mt-3 rounded-lg border border-white/10 bg-[#1D2939]/80 px-3 py-2.5">
          <p className="truncate text-xs font-semibold text-white">{workspaceTitles[grant.workspace]}</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">{scopeLabel}</p>
        </div>
      )}

      {/* Navigation groups */}
      <nav className="flex-1 space-y-3 overflow-y-auto px-2.5 py-4" aria-label="Workspace sections">
        {groups.map((group) => {
          const isOpen = openGroups[group.id] ?? true;
          return (
            <div key={group.id}>
              {(!collapsed || isMobile) && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="mb-1 flex w-full items-center justify-between px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
                >
                  <span>{group.label}</span>
                  {isOpen ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
                </button>
              )}
              {(isOpen || (collapsed && !isMobile)) && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = SECTION_ICONS[item] ?? Home;
                    const active = item === section;
                    const href = workspacePath(grant, item);
                    const linkNode = (
                      <Link
                        key={item}
                        href={href}
                        onClick={() => setMobileOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                          collapsed && !isMobile && "justify-center px-2",
                          active
                            ? "bg-[#008C83] text-white shadow-sm"
                            : "text-slate-300 hover:bg-[#1D2939] hover:text-white"
                        )}
                      >
                        <Icon size={18} className="shrink-0" aria-hidden="true" />
                        {(!collapsed || isMobile) && (
                          <span className="flex-1 truncate">{sectionLabels[item]}</span>
                        )}
                        {(!collapsed || isMobile) && item === "messages" && unreadCount > 0 && (
                          <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            {unreadCount}
                          </span>
                        )}
                      </Link>
                    );

                    if (collapsed && !isMobile) {
                      return (
                        <Tooltip key={item}>
                          <TooltipTrigger asChild>{linkNode}</TooltipTrigger>
                          <TooltipContent side="right" className="bg-[#1D2939] text-white border-white/10">
                            {sectionLabels[item]}
                          </TooltipContent>
                        </Tooltip>
                      );
                    }
                    return linkNode;
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom user & help */}
      <div className="shrink-0 border-t border-white/10 p-2.5">
        {(!collapsed || isMobile) ? (
          <div className="space-y-1">
            <Link
              href="/faqs"
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-slate-400 hover:bg-[#1D2939] hover:text-white"
            >
              <HelpCircle size={16} aria-hidden="true" />
              <span>Help & Documentation</span>
            </Link>
            <div className="mt-1 flex items-center gap-2.5 rounded-lg bg-[#1D2939]/70 px-2.5 py-2">
              <EmployeeAvatar name={displayName} src={avatarUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-white">{displayName}</p>
                {email && <p className="truncate text-[11px] text-slate-400">{email}</p>}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex justify-center py-1">
            <EmployeeAvatar name={displayName} src={avatarUrl} size="sm" />
          </div>
        )}
      </div>
    </div>
  );

  // Mobile bottom nav (5 items max for clean touch targets)
  const mobileBottomItems: Section[] =
    grant.workspace === "staff"
      ? (["overview", "attendance", "tasks", "messages"] as Section[]).filter((s) => allowedSet.has(s))
      : sections.slice(0, 4);

  return (
    <WorkspaceAppearance>
      <TooltipProvider delayDuration={150}>
        <div className="min-h-dvh bg-background text-foreground">
          <a
            href="#workspace-content"
            className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
          >
            Skip to content
          </a>

          <div className="flex min-h-dvh">
            {/* Desktop collapsible sidebar */}
            <aside
              className={cn(
                "sticky top-0 hidden h-dvh shrink-0 border-r border-white/10 transition-[width] duration-200 lg:block",
                collapsed ? "w-[68px]" : "w-[260px]"
              )}
            >
              {renderSidebarContent(false)}
            </aside>

            {/* Main content column */}
            <div className="flex min-w-0 flex-1 flex-col">
              {/* Global Topbar */}
              <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
                <div className="flex h-16 items-center justify-between gap-2 px-3 sm:px-6">
                  {/* Left: mobile menu / desktop collapse / breadcrumbs */}
                  <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                    {mounted ? (
                      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                        <SheetTrigger asChild>
                          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation menu">
                            <Menu size={20} />
                          </Button>
                        </SheetTrigger>
                        <SheetContent side="left" className="w-[272px] border-r-0 bg-[#101828] p-0 text-white">
                          <SheetHeader className="sr-only">
                            <SheetTitle>Workspace Navigation</SheetTitle>
                          </SheetHeader>
                          {renderSidebarContent(true)}
                        </SheetContent>
                      </Sheet>
                    ) : (
                      <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation menu">
                        <Menu size={20} />
                      </Button>
                    )}

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={toggleCollapsed}
                      className="hidden lg:inline-flex"
                      aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                    >
                      {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
                    </Button>

                    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex">
                      <span className="truncate font-medium text-muted-foreground">{workspaceTitles[grant.workspace]}</span>
                      <ChevronRight size={14} className="shrink-0 text-muted-foreground/70" aria-hidden="true" />
                      <span className="truncate font-semibold text-foreground">{sectionLabels[section]}</span>
                    </nav>
                  </div>

                  {/* Right: search, workspace switcher, notifications, theme, user profile dropdown */}
                  <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
                    <CommandSearch items={commandItems} />
                    <WorkspaceSwitcher current={grant} grants={grants} departmentNames={departmentNames} />
                    <NotificationCenter orgId={grant.organization_id} workspace={grant.workspace} items={notifications} />
                    <WorkspaceThemeButton />

                    {mounted ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" className="h-9 gap-2 rounded-full px-1.5 sm:px-2" aria-label="Account menu">
                            <EmployeeAvatar name={displayName} src={avatarUrl} size="sm" />
                            <span className="hidden max-w-[120px] truncate text-xs font-medium md:inline">{displayName}</span>
                            <ChevronDown size={14} className="hidden text-muted-foreground md:inline" aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          <DropdownMenuLabel className="font-normal">
                            <div className="flex flex-col space-y-0.5">
                              <p className="text-sm font-medium">{displayName}</p>
                              {email && <p className="truncate text-xs text-muted-foreground">{email}</p>}
                            </div>
                          </DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          {allowedSet.has("profile") && (
                            <DropdownMenuItem asChild>
                              <Link href={workspacePath(grant, "profile")} className="cursor-pointer">
                                <User size={14} className="mr-2" />
                                Profile & Certificates
                              </Link>
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem asChild>
                            <Link href="/dashboard/reset-password" className="cursor-pointer">
                              <Settings size={14} className="mr-2" />
                              Change Password
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link href="/support" className="cursor-pointer">
                              <HelpCircle size={14} className="mr-2" />
                              Help & Support
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem asChild>
                            <form action={signOutAction} className="w-full">
                              <button type="submit" className="flex w-full items-center text-red-600 dark:text-red-400">
                                <LogOut size={14} className="mr-2" />
                                Sign out
                              </button>
                            </form>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : (
                      <Button variant="ghost" className="h-9 gap-2 rounded-full px-1.5 sm:px-2" aria-label="Account menu">
                        <EmployeeAvatar name={displayName} src={avatarUrl} size="sm" />
                        <span className="hidden max-w-[120px] truncate text-xs font-medium md:inline">{displayName}</span>
                        <ChevronDown size={14} className="hidden text-muted-foreground md:inline" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              </header>

              {/* Main workspace content */}
              <main id="workspace-content" className="mx-auto w-full max-w-[1440px] flex-1 px-3 pb-20 pt-5 sm:px-6 lg:px-8 lg:pb-10">
                {children}
              </main>

              <footer className="hidden flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t bg-card/50 px-6 py-3.5 text-xs text-muted-foreground lg:flex">
                <span>Prolx (SMC-Private) Limited · Prolx OS 3.0</span>
                <div className="flex items-center gap-4">
                  <Link href="/support" className="hover:text-foreground hover:underline">Support</Link>
                  <Link href="/privacy" className="hover:text-foreground hover:underline">Privacy</Link>
                  <Link href="/faqs" className="hover:text-foreground hover:underline">Documentation</Link>
                </div>
              </footer>

              {/* Mobile bottom navigation bar */}
              <nav
                aria-label="Mobile navigation"
                className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-card/95 backdrop-blur lg:hidden"
              >
                {mobileBottomItems.map((item) => {
                  const Icon = SECTION_ICONS[item] ?? Home;
                  const active = item === section;
                  return (
                    <Link
                      key={item}
                      href={workspacePath(grant, item)}
                      className={cn(
                        "flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium",
                        active ? "text-[#008C83]" : "text-muted-foreground"
                      )}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span className="max-w-[60px] truncate">{item === "overview" ? "Home" : item === "messages" ? "Inbox" : sectionLabels[item].split(" ")[0]}</span>
                    </Link>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground"
                >
                  <Inbox size={18} aria-hidden="true" />
                  <span>More</span>
                </button>
              </nav>
            </div>
          </div>
        </div>
      </TooltipProvider>
    </WorkspaceAppearance>
  );
}

