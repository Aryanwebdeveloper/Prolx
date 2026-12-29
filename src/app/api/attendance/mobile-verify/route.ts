import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { createClient } from "@/../supabase/server";
import { createServiceClient } from "@/lib/prolx-os/supabase-admin";

import {
  createPresenceChallenge,
  getChallengeStatus,
  markChallengeVerified,
  verifyPresenceChallengeToken,
} from "@/lib/prolx-os/presence-challenge";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  action: z.literal("create"),
  orgId: z.string().uuid(),
  officeId: z.string().uuid().nullable().optional(),
  attendanceId: z.string().uuid().nullable().optional(),
});

const submitSchema = z.object({
  action: z.literal("submit"),
  token: z.string().min(20),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().positive().max(5000),
  observedAt: z.string().datetime(),
});

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  if (!token)
    return NextResponse.json({ error: "Missing token" }, { status: 400 });

  const verified = verifyPresenceChallengeToken(token);
  if (verified.payload?.userId && verified.payload.userId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json(getChallengeStatus(token), {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 },
    );
  }

  const createParsed = createSchema.safeParse(body);
  if (createParsed.success) {
    const { orgId, officeId, attendanceId } = createParsed.data;
    const { data: current, error } = await supabase.rpc("prolx_shift_status", {
      p_org: orgId,
    });
    if (
      error ||
      !current ||
      (attendanceId && current.attendance_id !== attendanceId)
    )
      return NextResponse.json(
        { error: "Refresh attendance status." },
        { status: 403 },
      );
    const { token, payload } = createPresenceChallenge({
      kind: "mobile_verify",
      userId: user.id,
      orgId,
      officeId: officeId ?? null,
      attendanceId: attendanceId ?? null,
      ttlSeconds: 300,
    });

    const origin =
      request.headers.get("origin") ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      "https://prolx.cloud";
    const verifyUrl = `${origin.replace(/\/$/, "")}/dashboard/verify-mobile/${encodeURIComponent(token)}`;
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
      width: 220,
      margin: 1,
      color: { dark: "#101828", light: "#FFFFFF" },
    });

    return NextResponse.json(
      {
        token,
        verifyUrl,
        qrDataUrl,
        expiresAt: new Date(payload.exp).toISOString(),
        freshnessMinutes: 30,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const submitParsed = submitSchema.safeParse(body);
  if (!submitParsed.success) {
    return NextResponse.json(
      { error: "Invalid mobile verification payload." },
      { status: 400 },
    );
  }

  const { token, lat, lng, accuracy } = submitParsed.data;
  const checked = verifyPresenceChallengeToken(token);
  if (!checked.valid || !checked.payload) {
    return NextResponse.json(
      { error: checked.error ?? "Invalid or expired challenge." },
      { status: 400 },
    );
  }

  const payload = checked.payload;
  // Strictly enforce same authenticated employee identity
  if (payload.userId && payload.userId !== user.id) {
    return NextResponse.json(
      {
        error:
          "Identity mismatch: mobile verification must be completed by the same authenticated employee.",
      },
      { status: 403 },
    );
  }

  if (checked.record?.status === "verified") {
    return NextResponse.json(
      { error: "This verification challenge has already been used." },
      { status: 409 },
    );
  }

  const admin = createServiceClient();
  const age = Date.now() - Date.parse(submitParsed.data.observedAt);
  if (age > 15000 || age < -2000)
    return NextResponse.json(
      { error: "Location expired. Retry location." },
      { status: 422 },
    );
  const { data: current, error: stateError } = await supabase.rpc(
    "prolx_shift_status",
    { p_org: payload.orgId },
  );
  if (
    stateError ||
    !current ||
    (payload.attendanceId && current.attendance_id !== payload.attendanceId)
  )
    return NextResponse.json(
      { error: "Refresh attendance status." },
      { status: 403 },
    );
  const { data: v, error } = await supabase.rpc(
    "prolx_verify_location_server",
    {
      p_org: payload.orgId,
      p_profile: user.id,
      p_business_date: current.date,
      p_lat: lat,
      p_lng: lng,
      p_accuracy: accuracy,
    },
  );
  if (
    error ||
    !v ||
    v.classification !== "strong_inside" ||
    v.location_id !== v.assigned_office_id ||
    !v.location_id
  )
    return NextResponse.json(
      {
        error:
          v?.classification === "no_locations"
            ? "Office location needs setup"
            : v?.classification === "strong_outside"
              ? "Outside the assigned office."
              : "We can’t confirm your location yet. Move near a window and try again.",
        distanceM: v?.distance_m,
        accuracyM: v?.accuracy_m,
      },
      { status: 422 },
    );
  const bestOffice = { id: v.location_id, name: v.verified_location_name };
  const roundedDistance = v.distance_m,
    roundedAccuracy = v.accuracy_m;
  // Record audit trail and recover active attendance session without duplicating sessions
  const eventId = crypto.randomUUID();
  if (payload.attendanceId) {
    const { error: writeError } = await supabase.rpc(
      "prolx_record_attendance_v3",
      {
        p_org: payload.orgId,
        p_event: eventId,
        p_type: "location_recovered",
        p_break: null,
        p_lat: lat,
        p_lng: lng,
        p_accuracy: accuracy,
        p_device_session: `mobile-verify-${payload.nonce.slice(0, 8)}`,
        p_occurred_at: submitParsed.data.observedAt,
        p_source: "mobile_verify",
        p_metadata: {
          verification_method: "mobile_verify",
          office_id: bestOffice.id,
          office_name: bestOffice.name,
          distance_m: roundedDistance,
          freshness_minutes: 30,
        },
      },
    );
    if (writeError)
      return NextResponse.json(
        { error: "Could not update attendance." },
        { status: 409 },
      );
  }

  const marked = markChallengeVerified(payload.nonce, {
    distanceM: roundedDistance,
    accuracyM: roundedAccuracy,
    officeName: bestOffice.name,
    lat,
    lng,
  });
  if (!marked) {
    return NextResponse.json(
      { error: "Verification challenge was already consumed." },
      { status: 409 },
    );
  }

  await admin.from("prolx_audit_logs").insert({
    organization_id: payload.orgId,
    actor_id: user.id,
    workspace: "staff",
    action: "mobile_presence_verified",
    resource: "attendance",
    resource_id: payload.attendanceId ?? bestOffice.id,
    changes: {
      office_id: bestOffice.id,
      office_name: bestOffice.name,
      distance_m: roundedDistance,
      accuracy_m: roundedAccuracy,
      freshness_minutes: 30,
    },
  });

  return NextResponse.json({
    ok: true,
    officeName: bestOffice.name,
    distanceM: roundedDistance,
    accuracyM: roundedAccuracy,
    verifiedAt: new Date().toISOString(),
    freshnessMinutes: 30,
  });
}
