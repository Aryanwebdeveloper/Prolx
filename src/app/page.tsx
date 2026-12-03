import { Suspense } from "react";
import ProlxNavbar from "@/components/prolx-navbar";
import ProlxFooter from "@/components/prolx-footer";
import HeroSection from "@/components/home/hero-section";
import CorporateTrustStrip from "@/components/home/corporate-trust-strip";
import ProblemSolutionStory from "@/components/home/problem-solution-story";
import SolutionsBento from "@/components/home/solutions-bento";
import SelectedWork from "@/components/home/selected-work";
import ReviewsSection from "@/components/home/reviews-section";
import ProcessSection from "@/components/home/process-section";
import TechEcosystem from "@/components/home/tech-ecosystem";
import CareersAcademySection from "@/components/home/careers-academy-section";
import InsightsSection from "@/components/home/insights-section";
import ConversionHub from "@/components/home/conversion-hub";
import { JsonLd } from "@/components/brand-layout";
import { brand, pageMeta } from "@/lib/brand";
import { publicProjects } from "@/lib/public-content";
import { mergeWithCatalog } from "@/lib/solutions-catalog";
import { getServices } from "./services-actions";
import { getTeamMembers } from "./team-actions";
import { getBlogPosts } from "./blog-actions";
import { getCareerJobs } from "./careers-actions";

export const metadata = pageMeta(
  "/",
  "Software Development, Products & Business Solutions",
  "PROLX (SMC-PRIVATE) LIMITED builds custom business software, SaaS platforms, web and mobile applications, and digital solutions."
);

export default async function Home() {
  const [projectsRes, servicesRes, teamRes, postsRes, jobsRes] = await Promise.all([
    publicProjects(),
    getServices(true),
    getTeamMembers(true),
    getBlogPosts({ publishedOnly: true }),
    getCareerJobs("Open"),
  ]);

  const projects = projectsRes.data || [];
  const solutions = mergeWithCatalog(servicesRes.data);
  const team = (teamRes.data || []).filter((m) => m.full_name?.trim() && m.role?.trim());
  const posts = postsRes.data || [];
  const jobs = jobsRes.data || [];

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <ProlxNavbar />
      <main id="main">
        {/* 01 — Interactive Premium Hero */}
        <HeroSection />

        {/* 02 — Corporate Trust & Authority */}
        <CorporateTrustStrip />

        {/* 03 — Business Problems & Intelligent Solutions */}
        <ProblemSolutionStory />

        {/* 04 — Interactive Solutions Bento Grid */}
        <SolutionsBento solutions={solutions} />

        {/* 05 — Featured Work & Digital Systems (Flagship + 1 Approved Project) */}
        <SelectedWork projects={projects} featuredOnly />

        {/* 06 — Client Reviews & Project Highlights Marquee */}
        <Suspense
          fallback={
            <section className="border-b border-[#DFE8E7] bg-[#F5F8F8] py-10">
              <div className="wrap h-44 animate-pulse rounded-2xl bg-white" />
            </section>
          }
        >
          <ReviewsSection />
        </Suspense>

        {/* 07 — Consolidated Approach & Development Process */}
        <ProcessSection />

        {/* 08 — Compact Technology Ecosystem */}
        <TechEcosystem />

        {/* 09 — Team, Careers & PROLX Academy */}
        <CareersAcademySection jobs={jobs} team={team} />

        {/* 10 — Insights (Max 3 Articles) */}
        <InsightsSection posts={posts} />

        {/* 11 — Customer Engagement & Conversion Hub */}
        <Suspense
          fallback={
            <section className="bg-[#004C48] py-20 text-white">
              <div className="wrap">Loading contact pathways…</div>
            </section>
          }
        >
          <ConversionHub />
        </Suspense>
      </main>
      <ProlxFooter />

      <JsonLd
        value={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": `${brand.origin}/#company`,
              name: brand.legal,
              alternateName: brand.name,
              url: brand.origin,
              logo: `${brand.origin}/brand/prolx.png`,
              email: brand.email,
              foundingDate: "2026-11-05",
              address: {
                "@type": "PostalAddress",
                streetAddress: "Havelian IT Park, near Abbottabad University of Science and Technology",
                addressLocality: "Abbottabad",
                addressCountry: "PK",
              },
            },
            {
              "@type": "WebSite",
              name: brand.name,
              url: brand.origin,
            },
          ],
        }}
      />
    </>
  );
}
