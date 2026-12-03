import "server-only";
import { cache } from "react";
import { createClient } from "../../supabase/server";

export type Project = {
  id: string;
  name: string;
  slug: string;
  summary: string | null;
  category: string | null;
  client: string | null;
  industry: string | null;
  tech_stack: string | null;
  featured_image_url: string | null;
  is_featured: boolean;
  live_url: string | null;
  github_url: string | null;
};

export const SPECTRUM_ASSETS = {
  homepageDesktop: "/mobile-iPad_Pro_11_.webp",
  homepageMobile: "/mobile-iPhone_17_Pro_Max (3).webp",
  storeDesktop: "/mobile-iPad_Pro_11_ (1).webp",
  storeMobile: "/mobile-iPhone_17_Pro_Max (4).webp",
  operationsDashboard:
    "https://res.cloudinary.com/dxwmw7wai/image/upload/v1775283180/prolx/portfolio-images/rr3lzja7kbc2x6dazcbz.webp",
};

const OUTDATED_SPECTRUM_HASHES = [
  "fatsrv3htp6fwoaniknn", // outdated homepage
  "eljaktwjwchdrdvefsmi", // outdated product page
  "o0hkmob4hby8rallxcys", // outdated cart page
];

function normalizeSpectrumUrl(url: string | null | undefined, replacement: string): string | null {
  if (!url) return null;
  if (OUTDATED_SPECTRUM_HASHES.some((h) => url.includes(h))) {
    return replacement;
  }
  return url;
}

export const publicProjects = cache(async () => {
  const db = await createClient();
  const res = await db
    .from("portfolio_projects")
    .select(
      "id,name,slug,summary,category,client,industry,tech_stack,featured_image_url,is_featured,live_url,github_url"
    )
    .not("slug", "is", null)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (res.data) {
    res.data = res.data.map((row) =>
      row.slug?.includes("spectrum")
        ? {
            ...row,
            featured_image_url:
              normalizeSpectrumUrl(row.featured_image_url, SPECTRUM_ASSETS.homepageDesktop) ||
              SPECTRUM_ASSETS.homepageDesktop,
          }
        : row
    );
  }
  return res;
});

export const projectDetail = cache(async (slug: string) => {
  const db = await createClient();
  const list = await publicProjects();
  if (list.error) throw new Error("Project catalogue unavailable");
  let project = list.data?.find((row) => row.slug === slug);
  const query = db
    .from("case_studies")
    .select(
      "portfolio_id,slug,title,hero_image_url,project_background,client_challenges,research_strategy,design_process,development_approach,technologies,screenshots,client_name,industry"
    )
    .eq("status", "Published");
  const study = await (project ? query.eq("portfolio_id", project.id) : query.eq("slug", slug)).maybeSingle();
  if (study.error) throw new Error("Case study unavailable");
  project ??= list.data?.find((row) => row.id === study.data?.portfolio_id);

  if (study.data && (project?.slug?.includes("spectrum") || study.data.slug?.includes("spectrum"))) {
    const rawScreenshots = Array.isArray(study.data.screenshots) ? study.data.screenshots : [];
    const preservedBackend = rawScreenshots.filter(
      (s: string) => !OUTDATED_SPECTRUM_HASHES.some((h) => s.includes(h))
    );
    study.data = {
      ...study.data,
      hero_image_url:
        normalizeSpectrumUrl(study.data.hero_image_url, SPECTRUM_ASSETS.homepageDesktop) ||
        SPECTRUM_ASSETS.homepageDesktop,
      screenshots: Array.from(
        new Set([
          ...preservedBackend,
          SPECTRUM_ASSETS.homepageDesktop,
          SPECTRUM_ASSETS.homepageMobile,
          SPECTRUM_ASSETS.storeDesktop,
          SPECTRUM_ASSETS.storeMobile,
        ])
      ),
    };
  }

  return {
    project,
    study: study.data,
    related:
      list.data?.filter((row) => row.id !== project?.id && row.category === project?.category).slice(0, 2) ||
      [],
  };
});

export const wordsToMinutes = (content: string) =>
  Math.max(1, Math.ceil((content || "").replace(/<[^>]*>/g, " ").trim().split(/\s+/).length / 220));
