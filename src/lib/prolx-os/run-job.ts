import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export async function runScheduledJob(
  request: Request,
  job: "attendance-sweep" | "publish-blog" | "absence-check" | "leave-renewal"
) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || !authorization) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supplied = Buffer.from(authorization);
  const expected = Buffer.from(`Bearer ${secret}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Job runner unavailable" }, { status: 503 });

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  if (job === "leave-renewal") {
    const { data: org } = await supabase.from("organizations").select("id").eq("slug", "prolx").maybeSingle();
    if (!org?.id) return NextResponse.json({ error: "Organization not found" }, { status: 404 });
    const { data, error } = await supabase.rpc("prolx_run_leave_allocation_and_renewal", {
      p_org: org.id,
      p_workspace: "executive",
      p_as_of: null,
      p_dry_run: false,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data);
  }

  const { data, error } = await supabase.rpc("prolx_run_job", { p_job: job });
  if (error || data?.status === "failed") return NextResponse.json({ error: "Job failed" }, { status: 500 });
  return NextResponse.json(data);
}
