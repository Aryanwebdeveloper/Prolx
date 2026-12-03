import type { ReactNode } from "react";
import type { NotificationItem } from "@/components/prolx-os/notification-center";
import { WorkspaceShellClient, sectionLabels, type Section } from "@/components/prolx-os/shell-client";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export { sectionLabels, type Section };

export function WorkspaceShell({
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
  legacy?: string;
  notifications?: NotificationItem[];
  children: ReactNode;
}) {
  return (
    <WorkspaceShellClient
      grant={grant}
      grants={grants}
      departmentNames={departmentNames}
      section={section}
      sections={sections}
      email={email}
      userName={userName}
      avatarUrl={avatarUrl}
      notifications={notifications}
    >
      {children}
    </WorkspaceShellClient>
  );
}
