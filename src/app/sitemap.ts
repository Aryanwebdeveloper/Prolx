import type { MetadataRoute } from "next";
import { getCareerJobs } from "./careers-actions";
import { getServices } from "./services-actions";
import { getBlogPosts } from "./blog-actions";
import { publicProjects } from "@/lib/public-content";
import { mergeWithCatalog } from "@/lib/solutions-catalog";
import { brand } from "@/lib/brand";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [services, posts, projects, jobs] = await Promise.all([
    getServices(true),
    getBlogPosts({ publishedOnly: true }),
    publicProjects(),
    getCareerJobs("Open"),
  ]);

  const solutions = mergeWithCatalog(services.data);

  const paths = [
    "/",
    "/services",
    "/portfolio",
    "/pricing",
    "/about",
    "/corporate",
    "/team",
    "/careers",
    "/academy",
    "/blog",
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
    ...(posts.data || [])
      .filter((p) => p.slug)
      .map((p) => `/blog/${encodeURIComponent(p.slug)}`),
    ...(projects.data || []).map((p) => `/portfolio/${encodeURIComponent(p.slug)}`),
  ];

  return Array.from(new Set(paths)).map((path) => ({ url: brand.origin + path }));
}
