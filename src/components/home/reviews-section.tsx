import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getCachedPublicTestimonials } from "@/lib/public-data-cache";
import TestimonialsCarousel, { type Review } from "./testimonials-carousel";

const PROJECT_HIGHLIGHTS: Review[] = [
  {
    id: "highlight-spectrum-storefront",
    quote:
      "Redesigned storefront and regional operations platform streamlining beauty retail orders, inventory, and daily branch workflows.",
    client_name: "Spectrum Marketers",
    country: "Pakistan",
    category: "E-Commerce",
    highlightBadge: "Client Delivery",
    href: "/portfolio/spectrum-marketer",
  },
  {
    id: "highlight-linkflux-saas",
    quote:
      "Centralized smart URL management and real-time click analytics built for marketing teams, referrals, and traffic tracking.",
    client_name: "LinkFlux",
    country: "Live SaaS",
    category: "SaaS Applications",
    highlightBadge: "Client Delivery",
    href: "/portfolio/linkflux",
  },
  {
    id: "highlight-spectrum-ops",
    quote:
      "Connected role-based admin dashboards automating invoices, attendance records, and scheduled operational reporting.",
    client_name: "Operations Desk",
    country: "Pakistan",
    category: "Business Software",
    highlightBadge: "Delivered System",
    href: "/portfolio/spectrum-marketer",
  },
  {
    id: "highlight-monoma-web",
    quote:
      "Structured multi-section financial web experience built around clear hierarchy, crisp typography, and responsive layouts.",
    client_name: "Monoma",
    country: "Web Platform",
    category: "Web Development",
    highlightBadge: "Case Study",
    href: "/portfolio/monoma",
  },
  {
    id: "highlight-skyjourney-ux",
    quote:
      "Streamlined flight discovery, fare comparison, and digital boarding pass flows in an intuitive mobile app interface.",
    client_name: "SkyJourney",
    country: "Product Concept",
    category: "UI/UX Design",
    highlightBadge: "UI/UX Showcase",
    href: "/portfolio/skyjourney-flight-booking-app",
  },
  {
    id: "highlight-freshbite-ux",
    quote:
      "Designed approachable restaurant browsing, cart clarity, and live order status screens for mobile food delivery.",
    client_name: "FreshBite",
    country: "Product Concept",
    category: "UI/UX Design",
    highlightBadge: "UI/UX Showcase",
    href: "/portfolio/freshbite-food-delivery-app",
  },
];

export default async function ReviewsSection() {
  const data = await getCachedPublicTestimonials();
  const cmsReviews: Review[] = (data || [])
    .filter(
      (r) =>
        r.is_visible !== false &&
        Boolean(r.quote?.trim()) &&
        Boolean(r.client_name?.trim())
    )
    .slice(0, 15)
    .map((r) => ({
      id: r.id,
      quote: r.quote.trim(),
      client_name: r.client_name.trim(),
      company: r.company?.trim() || null,
      role: r.role?.trim() || null,
      rating: r.rating,
    }));

  const hasApprovedReviews = cmsReviews.length > 0;
  const cards = hasApprovedReviews ? cmsReviews : PROJECT_HIGHLIGHTS;

  return (
    <section
      aria-labelledby="client-reviews-heading"
      className="border-b border-[#DFE8E7] bg-[#F5F8F8] py-8 sm:py-12 lg:py-16"
    >
      <div className="wrap">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="client-reviews-heading"
              className="text-2xl font-semibold tracking-[-0.03em] text-[#101B1D] sm:text-3xl"
            >
              What our clients say.
            </h2>
            <p className="mt-1 text-sm text-[#52696B]">
              {hasApprovedReviews
                ? "Real experiences. Meaningful partnerships."
                : "Completed project highlights and client solutions across web, SaaS, and business software."}
            </p>
          </div>

          <Link
            href={hasApprovedReviews ? "/testimonials" : "/portfolio"}
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
          >
            {hasApprovedReviews ? "All client reviews" : "Explore case studies"}
            <ArrowRight size={15} />
          </Link>
        </div>

        <TestimonialsCarousel
          testimonials={cards}
          fadeFromClass="from-[#F5F8F8]"
          mode={hasApprovedReviews ? "reviews" : "highlights"}
        />
      </div>
    </section>
  );
}
