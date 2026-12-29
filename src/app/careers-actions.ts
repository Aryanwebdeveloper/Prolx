"use server";

import { createClient } from "../../supabase/server";
import { revalidatePath } from "next/cache";

export type CareerJobStatus = "Draft" | "Open" | "Paused" | "Closed" | "Archived";

export async function getCareerJobs(statusOnly?: CareerJobStatus) {
  const supabase = await createClient();
  let query = supabase
    .from("career_jobs")
    .select("*")
    .order("created_at", { ascending: false });
  if (statusOnly) {
    query = query.eq("status", statusOnly);
  }
  const { data, error } = await query;
  if (!error && data && statusOnly === "Open") {
    const now = Date.now();
    return {
      data: data.filter(
        (j) =>
          !j.archived_at &&
          (!j.application_deadline || Date.parse(j.application_deadline) > now)
      ),
      error: null,
    };
  }
  return { data, error };
}

export async function getCareerJobById(id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return { data: null, error: null };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("career_jobs")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  return { data, error };
}

export async function createCareerJob(payload: Record<string, unknown>) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("career_jobs")
    .insert(payload)
    .select()
    .single();
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/workspaces", "layout");
  revalidatePath("/careers");
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { data, error };
}

export async function updateCareerJob(id: string, payload: Record<string, unknown>) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("career_jobs")
    .update(payload)
    .eq("id", id)
    .select()
    .single();
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/workspaces", "layout");
  revalidatePath("/careers");
  revalidatePath(`/careers/${id}`);
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { data, error };
}

export async function archiveCareerJob(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("career_jobs")
    .update({ status: "Archived", archived_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/workspaces", "layout");
  revalidatePath("/careers");
  revalidatePath(`/careers/${id}`);
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { data, error };
}

export async function deleteCareerJob(id: string) {
  // Prefer archiving over cascading delete to preserve application history
  const archived = await archiveCareerJob(id);
  if (!archived.error) return { error: null };

  // Fallback for pre-V4 schema without archived_at column
  const supabase = await createClient();
  const { error } = await supabase
    .from("career_jobs")
    .update({ status: "Closed" })
    .eq("id", id);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/workspaces", "layout");
  revalidatePath("/careers");
  revalidatePath(`/careers/${id}`);
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { error };
}
