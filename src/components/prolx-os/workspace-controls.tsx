"use client";

import { useActionState, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Building2,
  Check,
  ChevronsUpDown,
  Moon,
  Network,
  ShieldCheck,
  Sun,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { createClient } from "../../../supabase/client";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import { workspacePath, workspaceTitles, type Workspace, type WorkspaceGrant } from "@/lib/prolx-os/workspaces";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const themeKey = "prolx-os-theme";
const themeEvent = "prolx-os-theme-change";
export const WORKSPACE_GRANTS_BROADCAST_CHANNEL = "prolx_workspace_grants_sync";

function subscribeTheme(listener: () => void) {
  window.addEventListener(themeEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(themeEvent, listener);
    window.removeEventListener("storage", listener);
  };
}
function readTheme() {
  try {
    return window.localStorage.getItem(themeKey) === "dark";
  } catch {
    return false;
  }
}
const serverTheme = () => false;

const WORKSPACE_ICONS: Record<Workspace, typeof ShieldCheck> = {
  executive: ShieldCheck,
  hr: Users,
  management: Briefcase,
  team: Network,
  sales: TrendingUp,
  finance: Wallet,
  staff: UserCheck,
  client: Building2,
};

function persistLastWorkspaceCookie(path: string) {
  if (typeof document === "undefined") return;
  try {
    document.cookie = `prolx_last_workspace=${encodeURIComponent(path)}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
  } catch {
    // ignore cookie errors in restricted contexts
  }
}

export function WorkspaceAppearance({ children }: { children: ReactNode }) {
  const dark = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  return <div className={dark ? "dark" : undefined}>{children}</div>;
}

export function WorkspaceThemeButton() {
  const dark = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={dark ? "Use light theme" : "Use dark theme"}
      onClick={() => {
        try {
          window.localStorage.setItem(themeKey, dark ? "light" : "dark");
        } catch {
          return;
        }
        window.dispatchEvent(new Event(themeEvent));
      }}
    >
      {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  );
}

export function WorkspaceSwitcher({
  current,
  grants: initialGrants,
  departmentNames: initialDepartmentNames,
}: {
  current: WorkspaceGrant;
  grants: WorkspaceGrant[];
  departmentNames: Record<string, string>;
}) {
  const router = useRouter();
  const [grants, setGrants] = useState<WorkspaceGrant[]>(initialGrants);
  const [departmentNames, setDepartmentNames] = useState<Record<string, string>>(initialDepartmentNames);
  const lastSyncRef = useRef<number>(0);

  useEffect(() => {
    setGrants(initialGrants);
  }, [initialGrants]);

  useEffect(() => {
    setDepartmentNames(initialDepartmentNames);
  }, [initialDepartmentNames]);

  const currentPath = workspacePath(current);

  useEffect(() => {
    persistLastWorkspaceCookie(currentPath);
  }, [currentPath]);

  const syncGrants = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncRef.current < 15_000) return;
      lastSyncRef.current = now;
      try {
        const res = await fetch("/api/workspaces/my-grants", {
          method: "GET",
          cache: "no-store",
        });
        if (!res.ok) return;
        const payload = await res.json();
        if (!payload?.authenticated || !Array.isArray(payload.grants)) return;
        const nextGrants = payload.grants as WorkspaceGrant[];
        setGrants(nextGrants);
        if (payload.departmentNames && typeof payload.departmentNames === "object") {
          setDepartmentNames(payload.departmentNames as Record<string, string>);
        }

        // If the currently viewed workspace was revoked or expired, redirect immediately to an authorized workspace.
        const stillAuthorized = nextGrants.some((g) => workspacePath(g) === currentPath);
        if (!stillAuthorized) {
          if (nextGrants.length > 0) {
            const fallbackPath = workspacePath(nextGrants[0]);
            persistLastWorkspaceCookie(fallbackPath);
            router.replace(fallbackPath);
          } else {
            router.replace("/dashboard");
          }
        }
      } catch {
        // Offline or transient network error — keep current switcher state
      }
    },
    [currentPath, router]
  );

  // Live permission discovery without logout/login: BroadcastChannel + Supabase Realtime + focus recheck (no polling)
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(WORKSPACE_GRANTS_BROADCAST_CHANNEL);
        channel.onmessage = () => {
          void syncGrants(true);
        };
      } catch {
        channel = null;
      }
    }

    const onFocus = () => {
      void syncGrants(false);
    };
    window.addEventListener("focus", onFocus);

    const supabase = createClient();
    const realtimeChannel = supabase
      .channel("prolx-workspace-grants-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "workspace_roles" }, () => {
        void syncGrants(true);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "prolx_in_app_notifications" }, () => {
        void syncGrants(true);
      })
      .subscribe();

    return () => {
      window.removeEventListener("focus", onFocus);
      channel?.close();
      void supabase.removeChannel(realtimeChannel);
    };
  }, [syncGrants]);

  const CurrentIcon = WORKSPACE_ICONS[current.workspace] ?? ShieldCheck;
  const currentDept = current.department_id ? departmentNames[current.department_id] : undefined;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label="Switch workspace"
          className="h-9 max-w-[260px] justify-between gap-2 border-border bg-background px-2.5 text-left text-xs font-medium shadow-xs hover:bg-muted/60 sm:max-w-[300px]"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#008C83]/15 text-[#008C83]">
              <CurrentIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0 truncate">
              <span className="font-semibold text-foreground">{workspaceTitles[current.workspace]}</span>
              {currentDept && (
                <span className="ml-1 text-[11px] font-normal text-muted-foreground">· {currentDept}</span>
              )}
            </span>
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-72 p-1.5">
        <DropdownMenuLabel className="flex items-center justify-between px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>Authorized Workspaces</span>
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
            {grants.length}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="max-h-72 space-y-0.5 overflow-y-auto">
          {grants.map((grant) => {
            const path = workspacePath(grant);
            const active = path === currentPath;
            const Icon = WORKSPACE_ICONS[grant.workspace] ?? ShieldCheck;
            const department = grant.department_id ? departmentNames[grant.department_id] : undefined;
            return (
              <DropdownMenuItem
                key={path}
                onSelect={() => {
                  persistLastWorkspaceCookie(path);
                  if (!active) {
                    router.push(path);
                  }
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2",
                  active && "bg-[#008C83]/10 text-[#008C83]"
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
                      active ? "bg-[#008C83] text-white" : "bg-muted text-muted-foreground"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className={cn("truncate text-xs font-semibold", active ? "text-[#008C83]" : "text-foreground")}>
                      {workspaceTitles[grant.workspace]}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {department ? `Department: ${department}` : "Organization-wide"}
                    </p>
                  </div>
                </div>
                {active && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#008C83]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#008C83]">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Active
                  </span>
                )}
              </DropdownMenuItem>
            );
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const initialState: MutationState = {};

export function WorkspaceForm({
  grant,
  intent,
  fields = {},
  label,
  children,
  compact = false,
}: {
  grant: WorkspaceGrant;
  intent: string;
  fields?: Record<string, string>;
  label: string;
  children?: ReactNode;
  compact?: boolean;
}) {
  const [state, action, pending] = useActionState(mutateWorkspace, initialState);
  return (
    <form action={action} className={compact ? "space-y-2" : "grid gap-3 sm:grid-cols-2 sm:items-end"}>
      <input type="hidden" name="org" value={grant.organization_id} />
      <input type="hidden" name="workspace" value={grant.workspace} />
      <input type="hidden" name="department" value={grant.department_id ?? ""} />
      <input type="hidden" name="intent" value={intent} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <div className={compact ? undefined : "col-span-full"}>
        <Button type="submit" disabled={pending} size={compact ? "sm" : "default"} variant={compact ? "outline" : "default"}>
          {pending ? "Saving…" : label}
        </Button>
      </div>
      {state.error && (
        <p role="alert" className="col-span-full text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.success && (
        <p role="status" className="col-span-full text-sm text-green-700 dark:text-green-300">
          {state.success}
        </p>
      )}
    </form>
  );
}
