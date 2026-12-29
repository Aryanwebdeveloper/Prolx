"use server";

import { createClient } from "../../supabase/server";
import { publicImage } from "@/lib/public-directory";
import { revalidatePath } from "next/cache";

export async function getBlogPosts(options?: {
  category?: string;
  publishedOnly?: boolean;
}) {
  const supabase = await createClient();
  if (!(await editor(supabase))) return { data: null, error: denied };
  let query = supabase
    .from("blog_posts")
    .select("*")
    .order("created_at", { ascending: false });

  if (options?.category && options.category !== "All") {
    query = query.eq("category", options.category);
  }

  if (options?.publishedOnly) {
    query = query
      .eq("status", "Published")
      .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`);
  }

  const { data, error } = await query;
  return { data, error };
}

async function editor(db: Awaited<ReturnType<typeof createClient>>) {
  const {
    data: { user },
  } = await db.auth.getUser();
  return user && (await db.rpc("is_admin")).data === true ? user : null;
}
function validate(p: Record<string, unknown>) {
  const fields =
    "title slug category excerpt content author_name featured_image_url status scheduled_at featured read_time tags meta_title meta_description image_alt canonical_path related_service related_project review_status".split(
      " ",
    );
  if (
    Object.entries(p).some(
      ([k, v]) =>
        !fields.includes(k) ||
        (v !== null && typeof v !== (k === "featured" ? "boolean" : "string")),
    )
  )
    return "Invalid article fields.";
  if (
    typeof p.title !== "string" ||
    !p.title.trim() ||
    !["Draft", "Published", "Scheduled"].includes(String(p.status))
  )
    return "Check title and status.";
  if (
    !p.slug ||
    ![p.slug, p.related_service, p.related_project].every(
      (x) => !x || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(x)),
    )
  )
    return "Use lowercase slugs separated by hyphens.";
  if (
    p.canonical_path &&
    !/^\/blog\/[a-z0-9-]+$/.test(String(p.canonical_path))
  )
    return "Use a local /blog/article-slug canonical path.";
  if (
    p.featured_image_url &&
    (!publicImage(String(p.featured_image_url), "blog-images") ||
      !String(p.image_alt || "").trim())
  )
    return "Choose a public blog cover and supply alt text.";
  if (
    p.status !== "Draft" &&
    (!String(p.content || "").trim() || p.review_status !== "approved")
  )
    return "Review and approve the article before publishing.";
}
const denied = { message: "An administrator account is required." };
export async function createBlogPost(payload: {
  image_alt?: string;
  canonical_path?: string;
  related_service?: string;
  related_project?: string;
  review_status?: string;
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
  const message = validate(payload);
  if (message) return { data: null, error: { message } };
  if (payload.status === "Scheduled" && !validSchedule(payload.scheduled_at)) {
    return {
      data: null,
      error: { message: "Choose a future publication date and time." },
    };
  }
  const supabase = await createClient();
  if (
    payload.canonical_path &&
    payload.canonical_path !== "/blog/" + payload.slug &&
    !(await canonicalExists(supabase, payload.canonical_path))
  )
    return {
      data: null,
      error: { message: "Select a published canonical article." },
    };
  const user = await editor(supabase);
  if (!user) return { data: null, error: denied };

  const { data, error } = await supabase
    .from("blog_posts")
    .insert({
      ...payload,
      author_id: user?.id,
      scheduled_at:
        payload.status === "Scheduled" ? payload.scheduled_at : null,
      published_at:
        payload.status === "Published" ? new Date().toISOString() : null,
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
  revalidatePath("/blog/[slug]", "page");
  revalidatePath("/services/[slug]", "page");
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { data, error };
}

export async function updateBlogPost(
  id: string,
  payload: Partial<{
    image_alt?: string;
    canonical_path?: string;
    related_service?: string;
    related_project?: string;
    review_status?: string;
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
  }>,
) {
  const message = validate(payload);
  if (message) return { data: null, error: { message } };
  if (payload.status === "Scheduled" && !validSchedule(payload.scheduled_at)) {
    return {
      data: null,
      error: { message: "Choose a future publication date and time." },
    };
  }
  const supabase = await createClient();

  if (!(await editor(supabase))) return { data: null, error: denied };
  if (
    payload.canonical_path &&
    payload.canonical_path !== "/blog/" + payload.slug &&
    !(await canonicalExists(supabase, payload.canonical_path))
  )
    return {
      data: null,
      error: { message: "Select a published canonical article." },
    };
  const updateData: Record<string, unknown> = { ...payload };
  if (payload.status !== undefined) {
    updateData.scheduled_at =
      payload.status === "Scheduled" ? payload.scheduled_at : null;
    if (payload.status === "Published") {
      const { data: existing, error } = await supabase
        .from("blog_posts")
        .select("status, published_at")
        .eq("id", id)
        .single();
      if (error) return { data: null, error };
      updateData.published_at =
        existing.status === "Published"
          ? existing.published_at
          : new Date().toISOString();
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
  revalidatePath("/blog/[slug]", "page");
  revalidatePath("/services/[slug]", "page");
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { data, error };
}

async function canonicalExists(
  db: Awaited<ReturnType<typeof createClient>>,
  path: string,
) {
  const { data } = await db
    .from("blog_posts")
    .select("slug")
    .eq("slug", path.slice(6))
    .eq("status", "Published")
    .or("published_at.is.null,published_at.lte." + new Date().toISOString())
    .maybeSingle();
  return !!data;
}
function validSchedule(value?: string | null) {
  return !!value && Date.parse(value) > Date.now();
}

export async function deleteBlogPost(id: string) {
  const supabase = await createClient();
  if (!(await editor(supabase))) return { error: denied };
  const { error } = await supabase.from("blog_posts").delete().eq("id", id);

  revalidatePath("/dashboard");
  revalidatePath("/blog");
  revalidatePath("/blog/[slug]", "page");
  revalidatePath("/services/[slug]", "page");
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
  return { error };
}
