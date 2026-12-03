"use client";

import { useActionState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Moon, Sun } from "lucide-react";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import { workspacePath, workspaceTitles, type WorkspaceGrant } from "@/lib/prolx-os/workspaces";
import { Button } from "@/components/ui/button";

const themeKey = "prolx-os-theme";
const themeEvent = "prolx-os-theme-change";
function subscribeTheme(listener: () => void) {
  window.addEventListener(themeEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(themeEvent, listener);
    window.removeEventListener("storage", listener);
  };
}
function readTheme() {
  try { return window.localStorage.getItem(themeKey) === "dark"; } catch { return false; }
}
const serverTheme = () => false;

export function WorkspaceAppearance({ children }: { children: ReactNode }) {
  const dark = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  return <div className={dark ? "dark" : undefined}>{children}</div>;
}

export function WorkspaceThemeButton() {
  const dark = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  return <Button type="button" size="icon" variant="ghost" aria-label={dark ? "Use light theme" : "Use dark theme"} onClick={() => {
    try { window.localStorage.setItem(themeKey, dark ? "light" : "dark"); } catch { return; }
    window.dispatchEvent(new Event(themeEvent));
  }}>{dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}</Button>;
}

export function WorkspaceSwitcher({ current, grants, departmentNames }: {
  current: WorkspaceGrant;
  grants: WorkspaceGrant[];
  departmentNames: Record<string, string>;
}) {
  const router = useRouter();
  return (
    <label className="block min-w-0 max-w-full">
      <span className="sr-only">Switch workspace</span>
      <select className="h-10 max-w-full rounded-md border bg-background px-2 text-sm" value={workspacePath(current)}
        onChange={(event) => router.push(event.target.value)}>
        {grants.map((grant) => {
          const path = workspacePath(grant);
          const department = grant.department_id ? departmentNames[grant.department_id] : undefined;
          return <option value={path} key={path}>{workspaceTitles[grant.workspace]}{department ? ` · ${department}` : ""}</option>;
        })}
      </select>
    </label>
  );
}

const initialState: MutationState = {};

export function WorkspaceForm({ grant, intent, fields = {}, label, children, compact = false }: {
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
      {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      {children}
      <div className={compact ? undefined : "col-span-full"}>
        <Button type="submit" disabled={pending} size={compact ? "sm" : "default"} variant={compact ? "outline" : "default"}>
          {pending ? "Saving…" : label}
        </Button>
      </div>
      {state.error && <p role="alert" className="col-span-full text-sm text-destructive">{state.error}</p>}
      {state.success && <p role="status" className="col-span-full text-sm text-green-700 dark:text-green-300">{state.success}</p>}
    </form>
  );
}
