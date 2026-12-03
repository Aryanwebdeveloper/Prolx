import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "../../../supabase/server";
import { workspacePath, type WorkspaceGrant } from "@/lib/prolx-os/workspaces";
import { signOutAction } from "@/app/actions";

const ROLE_TO_WORKSPACE: Record<string, string> = {
  admin: "executive",
  hr_manager: "hr",
  project_manager: "management",
  team_lead: "team",
  staff: "staff",
  client: "client",
};

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const [{ data: profile }, { view }] = await Promise.all([
    supabase.from("profiles").select("role, status").eq("id", user.id).maybeSingle(),
    searchParams,
  ]);
  if (profile?.status !== "active") {
    const statusMessage =
      profile?.status === "pending" || profile?.status === "invited"
        ? "Your account is pending approval."
        : profile?.status === "suspended"
          ? "Your account has been suspended. Contact Prolx administration."
          : "Contact Prolx support to review your account access.";
    return <main className="mx-auto max-w-xl p-6">
      <h1 className="text-2xl font-semibold">Dashboard access unavailable</h1>
      <p className="mt-3">{statusMessage}</p>
      <form action={signOutAction} className="mt-4"><button className="underline">Sign out</button></form>
    </main>;
  }

  const [{ data, error }, cookieStore] = await Promise.all([
    supabase.rpc("prolx_workspaces"),
    cookies(),
  ]);
  const grants = (data ?? []) as WorkspaceGrant[];
  const lastWorkspaceCookie = cookieStore.get("prolx_last_workspace")?.value;
  const decodedLast = lastWorkspaceCookie ? decodeURIComponent(lastWorkspaceCookie) : null;
  const lastAuthorized = decodedLast
    ? grants.find((grant) => workspacePath(grant) === decodedLast)
    : undefined;

  const preferredRole = ROLE_TO_WORKSPACE[profile.role] ?? profile.role;
  const preferred =
    lastAuthorized ??
    grants.find((grant) => grant.workspace === preferredRole && !grant.department_id) ??
    grants[0];
  if (preferred) {
    if (view === "legacy" && preferred.workspace === "executive") {
      redirect(workspacePath(preferred, "cms"));
    }
    redirect(workspacePath(preferred));
  }
  return <main className="mx-auto max-w-xl p-6">
    <h1 className="text-2xl font-semibold">Dashboard unavailable</h1>
    <p className="mt-3">
      {error ? "Workspace access could not be verified. Please try again." : "No active workspace is assigned to your account."}
    </p>
    <Link href="/dashboard" className="mt-4 inline-block underline">Try again</Link>
  </main>;
}
