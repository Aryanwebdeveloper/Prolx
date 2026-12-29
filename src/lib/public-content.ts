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

export const founderReview = {
  quote:
    "Aryan is more than just a talented developer; he is a genuine partner who truly cares about the success of your project. We are working together on a highly ambitious and complex SaaS platform, and his dedication, technical expertise, patience, professionalism, and willingness to go above and beyond deserve special recognition. What I particularly appreciate is his ability to listen, understand complex business requirements, and continuously improve his work. Finding someone who combines technical skills with such a strong human and professional approach is rare. I highly recommend Aryan and look forward to continuing our long term collaboration. Well-deserved 5 stars!",
  excerpt:
    "What I particularly appreciate is his ability to listen, understand complex business requirements, and continuously improve his work.",
  url: "https://www.fiverr.com/aryan_webexpert/develop-a-full-stack-web-application-saas-business-using-next-js-react-supabase",
  approval:
    process.env.PROLX_REVIEW_APPROVED === "true"
      ? "approved"
      : process.env.PROLX_LOCAL_PREVIEW === "1" ||
          process.env.NODE_ENV === "development"
        ? "preview"
        : "hidden",
  platform: "Fiverr",
  language: "en",
  rating: null,
  date: null,
  project: null,
  recipient: "Aryan Waheed",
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

function normalizeSpectrumUrl(
  url: string | null | undefined,
  replacement: string,
): string | null {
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
      "id,name,slug,summary,category,client,industry,tech_stack,featured_image_url,is_featured,live_url,github_url",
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
              normalizeSpectrumUrl(
                row.featured_image_url,
                SPECTRUM_ASSETS.homepageDesktop,
              ) || SPECTRUM_ASSETS.homepageDesktop,
          }
        : row,
    );
  }

  const featured: Project[] = [
    {
      slug: "mitms",
      name: "MITMS",
      category: "Transport management",
      summary:
        "Dispatchers, drivers and billing staff share one record from order entry to proof of delivery.",
      featured_image_url: "/work/mitms-drive.webp",
    },
    {
      slug: "bake-bazaar-mart",
      name: "Bake Bazaar Mart",
      category: "Bakery e-commerce",
      summary:
        "A bakery website for choosing products, reviewing options and placing an order from a phone.",
      featured_image_url: "/work/bakery-store.webp",
    },
    {
      slug: "spectrum-marketers",
      name: "Spectrum Marketers",
      category: "Commerce",
      summary:
        "A Pakistani distributor can track orders, stock and invoices in one place.",
      featured_image_url: SPECTRUM_ASSETS.homepageDesktop,
    },
  ].map((p) => ({
    ...{
      client: null,
      industry: null,
      tech_stack: null,
      live_url: null,
      github_url: null,
      is_featured: true,
      id: p.slug,
    },
    ...p,
    ...res.data?.find((x) => x.slug === p.slug),
    name: p.name,
  }));
  return {
    ...res,
    data: [
      ...featured,
      ...(res.data || []).filter(
        (x) => !featured.some((p) => p.slug === x.slug),
      ),
    ],
  };
});

export const projectDetail = cache(async (slug: string) => {
  const db = await createClient();
  const list = await publicProjects();

  let project = list.data?.find((row) => row.slug === slug);
  if (project && project.id === slug)
    return {
      project,
      study: null,
      related: list.data.filter((x) => x.slug !== slug),
    };
  const query = db
    .from("case_studies")
    .select(
      "portfolio_id,slug,title,hero_image_url,project_background,client_challenges,research_strategy,design_process,development_approach,technologies,screenshots,client_name,industry",
    )
    .eq("status", "Published");
  const study = await (
    project ? query.eq("portfolio_id", project.id) : query.eq("slug", slug)
  ).maybeSingle();
  if (study.error)
    return { project, study: null, related: [], unavailable: true };
  project ??= list.data?.find((row) => row.id === study.data?.portfolio_id);

  if (
    study.data &&
    (project?.slug?.includes("spectrum") ||
      study.data.slug?.includes("spectrum"))
  ) {
    const rawScreenshots = Array.isArray(study.data.screenshots)
      ? study.data.screenshots
      : [];
    const preservedBackend = rawScreenshots.filter(
      (s: string) => !OUTDATED_SPECTRUM_HASHES.some((h) => s.includes(h)),
    );
    study.data = {
      ...study.data,
      hero_image_url:
        normalizeSpectrumUrl(
          study.data.hero_image_url,
          SPECTRUM_ASSETS.homepageDesktop,
        ) || SPECTRUM_ASSETS.homepageDesktop,
      screenshots: Array.from(
        new Set([
          ...preservedBackend,
          SPECTRUM_ASSETS.homepageDesktop,
          SPECTRUM_ASSETS.homepageMobile,
          SPECTRUM_ASSETS.storeDesktop,
          SPECTRUM_ASSETS.storeMobile,
        ]),
      ),
    };
  }

  return {
    project,
    study: study.data,
    related:
      list.data
        ?.filter(
          (row) => row.id !== project?.id && row.category === project?.category,
        )
        .slice(0, 2) || [],
  };
});

export const wordsToMinutes = (content: string) =>
  Math.max(
    1,
    Math.ceil(
      (content || "")
        .replace(/<[^>]*>/g, " ")
        .trim()
        .split(/\s+/).length / 220,
    ),
  );
