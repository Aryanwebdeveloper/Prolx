import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/../supabase/server";

const heartbeatSchema = z.object({
  orgId: z.string().uuid(),
  eventId: z.string().uuid(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  accuracy: z.number().min(0).max(10000).nullable().optional(),
  candidateState: z.string().max(64).nullable().optional(),
  deviceSessionId: z.string().max(128).nullable().optional(),
  observedAt: z.string().datetime().nullable().optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = heartbeatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid heartbeat payload" }, { status: 400 });
  }

  const d = parsed.data;
  const { data, error } = await supabase.rpc("prolx_attendance_heartbeat", {
    p_org: d.orgId,
    p_event: d.eventId,
    p_lat: d.lat ?? null,
    p_lng: d.lng ?? null,
    p_accuracy: d.accuracy ?? null,
    p_candidate_state: d.candidateState ?? null,
    p_device_session: d.deviceSessionId ?? null,
    p_observed_at: d.observedAt ?? null,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data);
}

