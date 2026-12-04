import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/../supabase/server";

const querySchema = z.object({
  org: z.string().uuid(),
  workspace: z.enum(["hr", "executive", "management", "team"]),
  date: z.iso.date().optional(),
  departmentId: z.string().uuid().optional(),
  search: z.string().max(100).optional(),
});

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    org: searchParams.get("org"),
    workspace: searchParams.get("workspace"),
    date: searchParams.get("date") || undefined,
    departmentId: searchParams.get("departmentId") || undefined,
    search: searchParams.get("search") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid live attendance query" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("prolx_hr_live_attendance", {
    p_org: parsed.data.org,
    p_workspace: parsed.data.workspace,
    p_date: parsed.data.date ?? null,
    p_department_id: parsed.data.departmentId ?? null,
    p_search: parsed.data.search ?? "",
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data);
}

