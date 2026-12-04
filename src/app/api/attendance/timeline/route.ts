import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/../supabase/server";

const querySchema = z.object({
  org: z.string().uuid(),
  workspace: z.enum(["staff", "hr", "executive", "management", "team"]),
  profileId: z.string().uuid().optional(),
  date: z.iso.date().optional(),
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
    profileId: searchParams.get("profileId") || undefined,
    date: searchParams.get("date") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid timeline query" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("prolx_attendance_timeline", {
    p_org: parsed.data.org,
    p_workspace: parsed.data.workspace,
    p_profile_id: parsed.data.profileId ?? null,
    p_date: parsed.data.date ?? null,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data);
}

