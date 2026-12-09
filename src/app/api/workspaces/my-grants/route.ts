import { NextResponse } from "next/server";
import { resolveCurrentUserAccess } from "@/lib/prolx-os/workspace-permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await resolveCurrentUserAccess();
  if (!access) {
    return NextResponse.json(
      { authenticated: false, status: null, grants: [], departmentNames: {}, isSuperAdmin: false },
      { status: 401, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  return NextResponse.json(
    {
      authenticated: true,
      userId: access.userId,
      status: access.profile?.status ?? null,
      isSuperAdmin: access.isSuperAdmin,
      grants: access.grants,
      departmentNames: access.departmentNames,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}
