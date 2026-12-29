"use server";

import { createClient } from "../../supabase/server";
import { revalidatePath } from "next/cache";

export async function getTeamMembers() {
  const supabase = await createClient();
  if (
    !(await supabase.auth.getUser()).data.user ||
    !(await supabase.rpc("is_admin")).data
  )
    return { data: null, error: { message: "Administrator required" } };
  return await supabase
    .from("team_members")
    .select(
      "id,full_name,role,department,experience,skills,photo_url,linkedin_url,github_url,bio,display_order,is_active,is_visible,publication_status,feature_on_homepage",
    )
    .order("display_order");
}

export async function createTeamMember(payload: any) {
  const supabase = await createClient();
  if (
    !(await supabase.auth.getUser()).data.user ||
    !(await supabase.rpc("is_admin")).data
  )
    return { data: null, error: { message: "Administrator required" } };
  const cleanPayload = payload;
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
  if (
    !(await supabase.auth.getUser()).data.user ||
    !(await supabase.rpc("is_admin")).data
  )
    return { data: null, error: { message: "Administrator required" } };
  const cleanPayload = payload;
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
  if (
    !(await supabase.auth.getUser()).data.user ||
    !(await supabase.rpc("is_admin")).data
  )
    return { error: { message: "Administrator required" } };
  const { error } = await supabase.from("team_members").delete().eq("id", id);
  revalidatePath("/");
  revalidatePath("/about");
  revalidatePath("/dashboard");
  revalidatePath("/team");
  return { error };
}
