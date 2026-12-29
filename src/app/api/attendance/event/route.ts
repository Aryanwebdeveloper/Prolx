import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/../supabase/server";

const eventItemSchema = z.object({
  orgId: z.string().uuid(),
  eventId: z.string().uuid(),
  eventType: z.enum([
    "check_in",
    "check_out",
    "start_break",
    "end_break",
    "auto_check_in",
    "office_exit",
    "office_reentry",
    "location_unverified",
    "location_recovered",
  ]),
  breakType: z.enum(["lunch", "prayer", "personal"]).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  accuracy: z.number().min(0).max(10000).nullable().optional(),
  deviceSessionId: z.string().max(128).nullable().optional(),
  occurredAt: z.string().datetime().nullable().optional(),
  source: z.string().max(40).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const batchSchema = z.union([
  eventItemSchema,
  z.object({
    events: z.array(eventItemSchema).min(1).max(25),
  }),
]);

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

  const parsed = batchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid attendance event payload" },
      { status: 400 },
    );
  }

  const items = "events" in parsed.data ? parsed.data.events : [parsed.data];
  const results: Array<{
    eventId: string;
    ok: boolean;
    data?: unknown;
    error?: string;
  }> = [];

  for (const item of items) {
    const { data, error } = await supabase.rpc("prolx_record_attendance_v3", {
      p_org: item.orgId,
      p_event: item.eventId,
      p_type: item.eventType,
      p_break: item.breakType ?? null,
      p_lat: item.lat ?? null,
      p_lng: item.lng ?? null,
      p_accuracy: item.accuracy ?? null,
      p_device_session: item.deviceSessionId ?? null,
      p_occurred_at: item.occurredAt ?? null,
      p_source: item.source ?? "auto_geofence",
      p_metadata: item.metadata ?? {},
    });

    if (data?.blocked && "events" in parsed.data) {
      results.push({
        eventId: item.eventId,
        ok: false,
        error: "Location needs review",
      });
      continue;
    }
    if (error) {
      results.push({
        eventId: item.eventId,
        ok: false,
        error: ["22023", "P0001"].includes(error.code)
          ? error.message
          : "Attendance could not be updated. Refresh status or contact HR.",
      });
    } else {
      results.push({ eventId: item.eventId, ok: true, data });
    }
  }

  if (!("events" in parsed.data)) {
    const single = results[0];
    if (!single.ok) {
      return NextResponse.json({ error: single.error }, { status: 400 });
    }
    return NextResponse.json(single.data);
  }

  return NextResponse.json({ results });
}

export async function GET(request: Request) {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return new Response(null, { status: 401 });
  const id = z
    .string()
    .uuid()
    .safeParse(new URL(request.url).searchParams.get("org"));
  if (!id.success) return new Response(null, { status: 400 });
  const { data, error } = await db.rpc("prolx_shift_status", {
    p_org: id.data,
  });
  return NextResponse.json(
    error ? { error: "Unable to verify shift. Contact HR." } : data,
    {
      status: error ? 403 : 200,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
