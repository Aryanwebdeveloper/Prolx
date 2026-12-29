import type { MetadataRoute } from "next";
import { getCareerJobs } from "./careers-actions";
import { getServices } from "./services-actions";
import { people, articles, localPreview } from "@/lib/public-directory";
import { publicProjects } from "@/lib/public-content";
import { mergeWithCatalog } from "@/lib/solutions-catalog";
import { brand } from "@/lib/brand";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [services, posts, projects, jobs, team] = await Promise.all([
    getServices(true),
    articles(),
    publicProjects(),
    getCareerJobs("Open"),
    people(),
  ]);

  const solutions = mergeWithCatalog(services.data);

  const paths = [
    "/",
    "/services",
    "/portfolio",
    "/pricing",
    "/about",
    "/corporate",
    ...(!team.error ? ["/team"] : []),
    ...(!jobs.error ? ["/careers"] : []),
    "/academy",
    ...(!posts.error ? ["/blog"] : []),
    "/contact",
    "/support",
    "/book-consultation",
    "/faqs",
    "/privacy",
    "/terms",
    "/certificates",
    "/testimonials",
    ...(jobs.data || []).map((j) => `/careers/${encodeURIComponent(j.id)}`),
    ...solutions.map((s) => `/services/${encodeURIComponent(s.slug)}`),
    ...(localPreview ? [] : posts.data || [])
      .filter(
        (p) =>
          p.slug &&
          (!p.canonical_path || p.canonical_path === "/blog/" + p.slug),
      )
      .map((p) => `/blog/${encodeURIComponent(p.slug)}`),
    ...(projects.data || []).map(
      (p) => `/portfolio/${encodeURIComponent(p.slug)}`,
    ),
  ];

  return Array.from(new Set(paths)).map((path) => ({
    url: brand.origin + path,
    lastModified:
      posts.data?.find((p) => path === "/blog/" + p.slug)?.updated_at ||
      undefined,
  }));
}
