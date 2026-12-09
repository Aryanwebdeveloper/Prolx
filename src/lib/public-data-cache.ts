import "server-only";
import { unstable_cache } from "next/cache";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { SPECTRUM_ASSETS, wordsToMinutes, type Project } from "./public-content";

const OUTDATED_SPECTRUM_HASHES = [
  "fatsrv3htp6fwoaniknn",
  "eljaktwjwchdrdvefsmi",
  "o0hkmob4hby8rallxcys",
];

function normalizeSpectrumUrl(url: string | null | undefined, replacement: string): string | null {
  if (!url) return null;
  if (OUTDATED_SPECTRUM_HASHES.some((hash) => url.includes(hash))) {
    return replacement;
  }
  return url;
}

function createPublicAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createSupabaseClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export type CachedHomeBlogPost = {
  id: string;
  slug: string;
  title: string;
  category: string | null;
  excerpt: string | null;
  author_name: string | null;
  featured_image_url: string | null;
  published_at: string | null;
  created_at: string | null;
  read_minutes: number;
};

export const getCachedPublicHomepageData = unstable_cache(
  async () => {
    const db = createPublicAnonClient();
    if (!db) {
      return {
        projects: [] as Project[],
        services: [] as any[],
        team: [] as any[],
        posts: [] as CachedHomeBlogPost[],
        jobs: [] as any[],
      };
    }

    const nowIso = new Date().toISOString();

    const [projectsRes, servicesRes, teamRes, postsRes, jobsRes] = await Promise.all([
      db
        .from("portfolio_projects")
        .select(
          "id,name,slug,summary,category,client,industry,tech_stack,featured_image_url,is_featured,live_url,github_url"
        )
        .not("slug", "is", null)
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true }),
      db
        .from("services")
        .select(
          "id,title,slug,description,category,icon,display_order,is_active,features,starting_price,timeline"
        )
        .eq("is_active", true)
        .order("display_order", { ascending: true }),
      db
        .from("team_members")
        .select(
          "id,full_name,role,department,experience,skills,photo_url,linkedin_url,github_url,portfolio_url,bio,display_order,is_active,is_visible,is_leadership,feature_on_homepage,publication_status,show_designation,show_photo,show_bio"
        )
        .eq("is_active", true)
        .neq("is_visible", false)
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true }),
      db
        .from("blog_posts")
        .select(
          "id,slug,title,category,excerpt,content,read_time,author_name,featured_image_url,published_at,created_at"
        )
        .eq("status", "Published")
        .or(`published_at.is.null,published_at.lte.${nowIso}`)
        .order("created_at", { ascending: false })
        .limit(3),
      db
        .from("career_jobs")
        .select("id,title,department,location,employment_type,type,status,salary_range,created_at")
        .eq("status", "Open")
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    const projects: Project[] = ((projectsRes.data ?? []) as Project[]).map((row) =>
      row.slug?.includes("spectrum")
        ? {
            ...row,
            featured_image_url:
              normalizeSpectrumUrl(row.featured_image_url, SPECTRUM_ASSETS.homepageDesktop) ||
              SPECTRUM_ASSETS.homepageDesktop,
          }
        : row
    );

    const team = (teamRes.data ?? [])
      .filter((m: any) => !m.publication_status || m.publication_status === "published")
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
        is_leadership:
          m.is_leadership ?? String(m.department || "").trim().toLowerCase() === "leadership",
        feature_on_homepage: m.feature_on_homepage ?? true,
        publication_status: m.publication_status ?? "published",
      }))
      .filter((m: any) => m.full_name?.trim() && m.role?.trim());

    // Strip full article body (`content`) from homepage RSC payload after computing read_minutes.
    const posts: CachedHomeBlogPost[] = (postsRes.data ?? []).map((post: any) => {
      const parsedReadTime =
        typeof post.read_time === "string" ? parseInt(post.read_time, 10) : NaN;
      const readMinutes =
        Number.isFinite(parsedReadTime) && parsedReadTime > 0
          ? parsedReadTime
          : wordsToMinutes(post.content || "");
      return {
        id: post.id,
        slug: post.slug,
        title: post.title,
        category: post.category ?? null,
        excerpt: post.excerpt ?? null,
        author_name: post.author_name ?? null,
        featured_image_url: post.featured_image_url ?? null,
        published_at: post.published_at ?? null,
        created_at: post.created_at ?? null,
        read_minutes: readMinutes,
      };
    });

    return {
      projects,
      services: servicesRes.data ?? [],
      team,
      posts,
      jobs: jobsRes.data ?? [],
    };
  },
  ["prolx-public-homepage-v1"],
  { revalidate: 60 }
);

export const getCachedPublicTestimonials = unstable_cache(
  async () => {
    const db = createPublicAnonClient();
    if (!db) return [];
    const { data } = await db
      .from("testimonials")
      .select("id,quote,client_name,company,role,rating,is_visible,display_order,created_at")
      .eq("is_visible", true)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(15);
    return data ?? [];
  },
  ["prolx-public-testimonials-v1"],
  { revalidate: 60 }
);

export const getCachedPublicSiteSettings = unstable_cache(
  async () => {
    const db = createPublicAnonClient();
    if (!db) return {} as Record<string, any>;
    const { data } = await db.from("site_settings").select("key,value");
    if (!data) return {} as Record<string, any>;
    return data.reduce((acc: Record<string, any>, item: any) => {
      acc[item.key] = item.value;
      return acc;
    }, {});
  },
  ["prolx-public-site-settings-v1"],
  { revalidate: 60 }
);
