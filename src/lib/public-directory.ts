import "server-only";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { brand } from "./brand";

export const localPreview =
  process.env.PROLX_LOCAL_PREVIEW === "1" &&
  /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "",
  );
export type Person = {
  full_name: string;
  role: string;
  bio: string;
  photo_url: string | null;
  feature_on_homepage: boolean;
};
export type Article = {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  category: string;
  author_name: string;
  featured_image_url: string | null;
  featured: boolean;
  tags: string;
  meta_title: string;
  meta_description: string;
  created_at: string;
  published_at: string | null;
  canonical_path?: string;
  image_alt?: string;
  related_service?: string;
  related_project?: string;
  read_time?: string;
  updated_at?: string;
};
type Result<T> = { data: T[]; error: null } | { data: null; error: true };
const columns = {
  team_members:
    "full_name,role,bio,photo_url,auto_sync_avatar,show_designation,show_bio,show_photo,feature_on_homepage",
  blog_posts:
    "title,slug,excerpt,content,category,author_name,featured_image_url,featured,tags,meta_title,meta_description,read_time,created_at,updated_at,published_at",
};
export function publicImage(value: string | null, bucket: string) {
  if (!value) return null;
  try {
    const u = new URL(value, brand.origin);
    if (u.search || u.hash || u.username || u.password) return null;
    if (
      u.origin === "https://res.cloudinary.com" &&
      u.pathname.startsWith("/dxwmw7wai/image/upload/") &&
      u.pathname.includes("/prolx/" + bucket + "/")
    )
      return u.href;
    if (
      u.origin === brand.origin &&
      /^\/(brand|work|images)\//.test(u.pathname)
    )
      return u.pathname;
    if (
      u.origin === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin &&
      u.pathname.startsWith("/storage/v1/object/public/" + bucket + "/")
    )
      return u.href;
  } catch {}
  return null;
}
async function collect<T>(
  table: keyof typeof columns,
  project: (row: any) => T,
): Promise<Result<T>> {
  try {
    const db = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          fetch: (url, opts) => fetch(url, { ...opts, cache: "no-store" }),
        },
      },
    );
    const data: T[] = [];
    let extended = table === "blog_posts";
    for (let start = 0; ; ) {
      const fields =
        columns[table] +
        (extended
          ? ",canonical_path,image_alt,related_service,related_project"
          : "");
      let query = db.from(table).select(fields);
      query =
        table === "team_members"
          ? query
              .eq("is_active", true)
              .eq("is_visible", true)
              .eq("publication_status", "published")
              .order("display_order")
              .order("created_at")
          : query
              .eq("status", "Published")
              .or(
                "published_at.is.null,published_at.lte." +
                  new Date().toISOString(),
              )
              .order("created_at", { ascending: false });
      const res = await query.order("id").range(start, start + 99);
      if (res.error) {
        if (extended && ["42703", "PGRST204"].includes(res.error.code)) {
          extended = false;
          continue;
        }
        console.warn(
          "Public collection unavailable",
          table,
          res.error.code || res.status,
        );
        return { error: true, data: null };
      }
      data.push(...res.data.map(project));
      if (res.data.length < 100) return { data, error: null };
      start += 100;
    }
  } catch {
    console.warn("Public collection connection failed", table);
    return { data: null, error: true };
  }
}
export const people = cache(async (): Promise<Result<Person>> => {
  if (localPreview)
    return { data: (await import("./review-preview")).directory, error: null };
  return collect<Person>("team_members", (m) => ({
    full_name: m.full_name,
    role: m.show_designation === false ? "" : m.role,
    bio: m.show_bio === false ? "" : m.bio,
    photo_url:
      m.show_photo === false
        ? null
        : (publicImage(m.photo_url, "team-members") ??
          (m.auto_sync_avatar === true
            ? publicImage(m.photo_url, "avatars")
            : null)),
    feature_on_homepage: m.feature_on_homepage !== false,
  }));
});
export const articles = cache(async (): Promise<Result<Article>> => {
  if (localPreview)
    return { data: (await import("./review-preview")).drafts, error: null };
  return collect<Article>("blog_posts", (p) => ({
    ...p,
    canonical_path: /^\/blog\/[a-z0-9-]+$/.test(p.canonical_path)
      ? p.canonical_path
      : undefined,
    featured_image_url: publicImage(p.featured_image_url, "blog-images"),
  }));
});
export async function article(slug: string) {
  const { data, error } = await articles();
  return { data: data?.find((p) => p.slug === slug), error };
}
