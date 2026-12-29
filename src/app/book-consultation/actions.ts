"use server";

import { createClient } from "../../../supabase/server";
import { consultationDates, dateLabel, meetingTypes, slots } from "@/lib/consultation";
import { revalidatePath } from "next/cache";
import { notifyAdminAndCustomer } from "@/lib/email";

export async function getBookedSlots() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("consultation_occupied_slots");
    if (error || !data) return null;
    return (data as { date: string; time: string }[]).map((row) => `${row.date}__${row.time}`);
  } catch {
    return null;
  }
}

export async function submitConsultation(payload: {
  type: string;
  date: string;
  time: string;
  name: string;
  email: string;
  company?: string;
  timezone?: string;
  projectDesc: string;
  budget?: string;
  timeline?: string;
  topic?: string;
  honeypot?: string;
}) {
  if (payload.honeypot && payload.honeypot.trim().length > 0) {
    return { data: null, error: {message:"Please leave the website field empty."} };
  }

  const name = (payload.name || "").trim();
  const email = (payload.email || "").trim();
  const projectDesc = (payload.projectDesc || "").trim();

  if (
    !name || name.length > 160 || email.length > 254 || projectDesc.length > 12000 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    projectDesc.length < 10 ||
    !meetingTypes.some((type) => type.id === payload.type) ||
    !slots.includes(payload.time) ||
    !consultationDates().includes(payload.date)
  ) {
    return {
      data: null,
      error: { message: "Please check your selected session, date, time, and contact details." },
    };
  }

  const supabase = await createClient();

  const isAcademyDemo =
    payload.topic === "academy" ||
    /academy/i.test(projectDesc) ||
    /academy/i.test(payload.type);

  const briefBody = isAcademyDemo && !/\[Academy/i.test(projectDesc)
    ? `[Academy Demo Booking]\n${projectDesc}`
    : projectDesc;

  const fullBrief = payload.timezone
    ? `[Visitor Timezone: ${payload.timezone}]\n\n${briefBody}`
    : briefBody;

  const { error } = await supabase.from("consultations").insert({
    type: payload.type,
    date: payload.date,
    time: payload.time,
    name,
    email,
    company: payload.company?.trim() || null,
    project_desc: fullBrief,
    budget: payload.budget?.trim() || null,
    timeline: payload.timeline?.trim() || null,
  });

  if (error?.code === "23505") {
    return { data: null, error: { message: "That time slot has just been requested. Please select another available time." } };
  }

  if (!error) {
    revalidatePath("/dashboard");

    const meetingLabel =
      meetingTypes.find((m) => m.id === payload.type)?.label || payload.type;
    const formattedDate = `${dateLabel(payload.date)} (${payload.date})`;
    const formattedTime = `${payload.time} PKT (Asia/Karachi)`;

    try {
      await notifyAdminAndCustomer({
        eventTitle: isAcademyDemo
          ? `New Academy Demo Booking — ${meetingLabel}`
          : `New Consultation Booking — ${meetingLabel}`,
        categoryBadge: isAcademyDemo ? "Academy Demo" : "Consultation Booking",
        customerName: name,
        customerEmail: email,
        fields: [
          { label: "Session Type", value: isAcademyDemo ? `${meetingLabel} (PROLX Academy Demo)` : meetingLabel },
          { label: "Requested Date", value: formattedDate },
          { label: "Requested Time", value: formattedTime },
          { label: "Visitor Timezone", value: payload.timezone || "Asia/Karachi" },
          { label: "Company / Org", value: payload.company?.trim() || null },
          { label: "Estimated Budget", value: payload.budget?.trim() || null },
          { label: "Target Timeline", value: payload.timeline?.trim() || null },
        ],
        messageLabel: isAcademyDemo ? "Learning Goals & Background" : "Project Brief / Questions",
        messageBody: projectDesc,
        adminDashboardPath: "/dashboard",
        customerAckSubject: isAcademyDemo
          ? "Academy Demo Request Received"
          : "Consultation Request Received",
        customerAckIntro: `Hello ${name}, your request for a ${meetingLabel} on ${formattedDate} at ${formattedTime} has been recorded.`,
        customerAckNextSteps:
          "This confirmation acknowledges your requested time slot. Our team reviews schedule availability and follows up from hello@prolx.cloud with your calendar invitation and meeting link.",
      });
    } catch (mailErr) {
      console.error("[PROLX Email] submitConsultation dispatch failure:", mailErr);
    }
  }

  return {
    data: null,
    error: error ? { message: "Unable to save your consultation request right now." } : null,
  };
}

export async function getConsultations() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("consultations")
    .select("*")
    .order("created_at", { ascending: false });
  return { data, error };
}

export async function updateConsultationStatus(
  id: string,
  status: "Scheduled" | "Completed" | "Cancelled"
) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("consultations")
    .update({ status })
    .eq("id", id)
    .select()
    .single();

  revalidatePath("/dashboard");
  return { data, error };
}

export async function deleteConsultation(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("consultations").delete().eq("id", id);

  revalidatePath("/dashboard");
  return { error };
}
