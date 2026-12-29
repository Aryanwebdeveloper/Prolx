"use server";

import { createClient } from "../../supabase/server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { notifyAdminAndCustomer } from "@/lib/email";

const recentSubmissions = new Map<string, number[]>();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 5;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const entries = (recentSubmissions.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (entries.length >= RATE_LIMIT_MAX) {
    recentSubmissions.set(key, entries);
    return true;
  }
  entries.push(now);
  recentSubmissions.set(key, entries);
  return false;
}

export async function submitContact(payload: {
  name: string;
  email: string;
  phone?: string;
  service?: string;
  budget?: string;
  message: string;
  client_id?: string;
  honeypot?: string;
}) {
  // Silent spam drop if honeypot is filled
  if (payload.honeypot && payload.honeypot.trim().length > 0) {
    return { data: null, error: {message:"Please leave the website field empty."} };
  }

  const name = (payload.name || "").trim();
  const email = (payload.email || "").trim();
  const message = (payload.message || "").trim();

  if (
    !name ||
    name.length > 160 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    message.length < 10 ||
    message.length > 12000
  ) {
    return {
      data: null,
      error: { message: "Please check your name, email address, and project description (min 10 characters)." },
    };
  }

  try {
    const reqHeaders = await headers();
    const clientIp =
      reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      reqHeaders.get("x-real-ip") ||
      email.toLowerCase();
    if (isRateLimited(clientIp)) {
      return {
        data: null,
        error: { message: "Too many submissions in a short period. Please wait a few minutes and try again." },
      };
    }
  } catch {
    // Ignore header inspection fallback
  }

  const serviceLabel = payload.service?.trim() || "";
  const budgetLabel = payload.budget?.trim() || "";
  const phoneLabel = payload.phone?.trim() || "";

  const supabase = await createClient();
  const { error } = await supabase.from("contacts").insert({
    name,
    email,
    phone: phoneLabel || null,
    service: serviceLabel || null,
    budget: budgetLabel || null,
    message,
  });

  if (!error) {
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/workspaces", "layout");

    const isApplication = serviceLabel.startsWith("Application · ");
    const isSupport = serviceLabel.startsWith("Support · ");

    if (isApplication) {
      await supabase.rpc("prolx_submit_career_application", {
        p_job_id: null,
        p_name: name,
        p_email: email,
        p_portfolio: null,
        p_notes: `${serviceLabel}\n${message}`.slice(0, 4000),
      });
    } else if (isSupport) {
      const cat = serviceLabel.replace("Support · ", "").toLowerCase();
      const mappedCat = ["general", "technical", "billing", "project", "account"].includes(cat) ? cat : "general";
      await supabase.rpc("prolx_submit_support_ticket", {
        p_category: mappedCat,
        p_priority: "normal",
        p_subject: serviceLabel.slice(0, 200),
        p_desc: message.slice(0, 4000),
        p_email: email,
      });
    }
    const categoryBadge = isApplication
      ? "Job / Internship Application"
      : isSupport
        ? "Support Request"
        : "Project Inquiry";

    const eventTitle = isApplication
      ? `New Application — ${serviceLabel.replace("Application · ", "")}`
      : isSupport
        ? `New Support Request — ${serviceLabel.replace("Support · ", "")}`
        : "New Project / Contact Inquiry";

    const ackIntro = isApplication
      ? `Thank you for applying at PROLX LTD, ${name}. Our hiring team has received your application.`
      : isSupport
        ? `Hello ${name}, we have received your support request and logged it with our operations team.`
        : `Thank you for contacting PROLX LTD, ${name}. We have received your inquiry and project details.`;

    const ackNextSteps = isApplication
      ? "Our engineering and HR leads review every application manually. If your profile aligns with the opening, we will follow up directly via email to schedule an introductory conversation."
      : isSupport
        ? "Our technical support team reviews active tickets during business hours (Mon–Sat, PKT) and replies from hello@prolx.cloud."
        : "A PROLX solution specialist will review your brief and respond within one business day from hello@prolx.cloud with recommended next steps or follow-up questions.";

    try {
      await notifyAdminAndCustomer({
        eventTitle,
        categoryBadge,
        customerName: name,
        customerEmail: email,
        fields: [
          { label: "Category / Service", value: serviceLabel || "General Inquiry" },
          { label: "Phone / WhatsApp", value: phoneLabel || null },
          { label: "Estimated Budget", value: budgetLabel || null },
        ],
        messageLabel: isApplication ? "Cover Note & Links" : isSupport ? "Issue Details" : "Project Brief / Message",
        messageBody: message,
        adminDashboardPath: "/dashboard",
        customerAckSubject: isApplication
          ? "Application Received"
          : isSupport
            ? "Support Request Logged"
            : "We Received Your Inquiry",
        customerAckIntro: ackIntro,
        customerAckNextSteps: ackNextSteps,
      });
    } catch (mailErr) {
      console.error("[PROLX Email] submitContact dispatch failure:", mailErr);
    }
  }

  return {
    data: null,
    error: error ? { message: "Unable to save your request right now. Please try again." } : null,
  };
}

export async function getContacts() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contacts")
    .select("*")
    .order("created_at", { ascending: false });
  // Keep legacy job application contacts isolated from the generic sales/contact inbox
  const filtered = (data ?? []).filter(
    (row) => !/^Application\s*·\s*/i.test(String(row.service || ""))
  );
  return { data: filtered, error };
}

export async function updateContactStatus(id: string, status: "New" | "Read" | "Replied") {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contacts")
    .update({ status })
    .eq("id", id)
    .select()
    .single();

  revalidatePath("/dashboard");
  return { data, error };
}

export async function deleteContact(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("contacts").delete().eq("id", id);

  revalidatePath("/dashboard");
  return { error };
}
