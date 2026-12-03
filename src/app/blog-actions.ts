"use server";

import { createClient } from "../../supabase/server";
import { revalidatePath } from "next/cache";

export async function getBlogPosts(options?: { category?: string; publishedOnly?: boolean }) {
  const supabase = await createClient();
  let query = supabase.from("blog_posts").select("*").order("created_at", { ascending: false });

  if (options?.category && options.category !== "All") {
    query = query.eq("category", options.category);
  }
  
  if (options?.publishedOnly) {
    query = query.eq("status", "Published").or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`);
  }

  const { data, error } = await query;
  return { data, error };
}

export async function getBlogPost(slug: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("blog_posts")
    .select("*")
    .eq("slug", slug)
    .eq("status", "Published")
    .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)
    .maybeSingle();
  return { data, error };
}

export async function createBlogPost(payload: {
  title: string;
  slug: string;
  category?: string;
  excerpt?: string;
  content?: string;
  author_name?: string;
  featured_image_url?: string;
  status: "Draft" | "Published" | "Scheduled";
  scheduled_at?: string | null;
  featured?: boolean;
  read_time?: string;
  tags?: string;
  meta_title?: string;
  meta_description?: string;
}) {
  if (payload.status === "Scheduled" && !validSchedule(payload.scheduled_at)) {
    return { data: null, error: { message: "Choose a future publication date and time." } };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from("blog_posts")
    .insert({
      ...payload,
      author_id: user?.id,
      scheduled_at: payload.status === "Scheduled" ? payload.scheduled_at : null,
      published_at: payload.status === "Published" ? new Date().toISOString() : null,
    })
    .select()
    .single();

  if (!error && user) {
    await supabase.from("activity_logs").insert({
      user_id: user.id,
      action: "CREATE_BLOG_POST",
      target_type: "blog_post",
      target_id: data.id,
      details: { title: payload.title },
    });
  }

  revalidatePath("/dashboard");
  revalidatePath("/blog");
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { data, error };
}

export async function updateBlogPost(id: string, payload: Partial<{
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  content: string;
  author_name: string;
  featured_image_url: string;
  status: "Draft" | "Published" | "Scheduled";
  scheduled_at: string | null;
  featured: boolean;
  read_time: string;
  tags: string;
  meta_title: string;
  meta_description: string;
}>) {
  if (payload.status === "Scheduled" && !validSchedule(payload.scheduled_at)) {
    return { data: null, error: { message: "Choose a future publication date and time." } };
  }
  const supabase = await createClient();

  const updateData: Record<string, unknown> = { ...payload };
  if (payload.status !== undefined) {
    updateData.scheduled_at = payload.status === "Scheduled" ? payload.scheduled_at : null;
    if (payload.status === "Published") {
      const { data: existing, error } = await supabase.from("blog_posts").select("status, published_at").eq("id", id).single();
      if (error) return { data: null, error };
      updateData.published_at = existing.status === "Published" ? existing.published_at : new Date().toISOString();
    }
  }
  
  const { data, error } = await supabase
    .from("blog_posts")
    .update(updateData)
    .eq("id", id)
    .select()
    .single();

  revalidatePath("/dashboard");
  revalidatePath("/blog");
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { data, error };
}

function validSchedule(value?: string | null) {
  return !!value && Date.parse(value) > Date.now();
}

export async function deleteBlogPost(id: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("blog_posts")
    .delete()
    .eq("id", id);
    
  revalidatePath("/dashboard");
  revalidatePath("/blog");
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { error };
}
