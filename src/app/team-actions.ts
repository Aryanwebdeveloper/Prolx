"use server";

import { createClient } from "../../supabase/server";
import { revalidatePath } from "next/cache";

export async function getTeamMembers(activeOnly = true) {
  const supabase = await createClient();
  let query = supabase
    .from("team_members")
    .select("*")
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (activeOnly) {
    query = query.eq("is_active", true).neq("is_visible", false);
  }

  const { data, error } = await query;
  const safeData = (data ?? [])
    .filter((m: any) => !activeOnly || !m.publication_status || m.publication_status === "published")
    .map((m: any) => ({
      id: m.id,
      full_name: m.full_name,
      role: m.show_designation === false ? "" : m.role,
      department: m.department,
      experience: m.experience,
      skills: m.skills,
      photo_url: m.show_photo === false ? null : m.photo_url,
      linkedin_url: m.linkedin_url,
      github_url: m.github_url,
      portfolio_url: m.portfolio_url ?? null,
      bio: m.show_bio === false ? null : m.bio,
      display_order: m.display_order ?? 0,
      is_active: m.is_active,
      is_visible: m.is_visible,
      is_leadership: m.is_leadership ?? (String(m.department || "").trim().toLowerCase() === "leadership"),
      feature_on_homepage: m.feature_on_homepage ?? true,
      publication_status: m.publication_status ?? "published",
    }));

  return { data: safeData, error };
}

export async function createTeamMember(payload: any) {
  const supabase = await createClient();
  const cleanPayload = {
    ...payload,
    is_visible: payload.is_visible ?? payload.is_active ?? true,
  };
  const { data, error } = await supabase
    .from("team_members")
    .insert(cleanPayload)
    .select()
    .single();
  revalidatePath("/");
  revalidatePath("/about");
  revalidatePath("/dashboard");
  revalidatePath("/team");
  return { data, error };
}

export async function updateTeamMember(id: string, payload: any) {
  const supabase = await createClient();
  const cleanPayload = {
    ...payload,
    is_visible: payload.is_visible ?? payload.is_active ?? true,
  };
  const { data, error } = await supabase
    .from("team_members")
    .update(cleanPayload)
    .eq("id", id)
    .select()
    .single();
  revalidatePath("/");
  revalidatePath("/about");
  revalidatePath("/dashboard");
  revalidatePath("/team");
  return { data, error };
}

export async function deleteTeamMember(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("team_members").delete().eq("id", id);
  revalidatePath("/");
  revalidatePath("/about");
  revalidatePath("/dashboard");
  revalidatePath("/team");
  return { error };
}
