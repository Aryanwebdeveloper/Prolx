import { founderReview } from "@/lib/public-content";
import { Feedback } from "@/components/v2-work";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import Reviews from "@/components/home/testimonials-carousel";
import { getTestimonials } from "../testimonials-actions";
import { brand, pageMeta } from "@/lib/brand";
import { PublicPage } from "@/components/brand-layout";

export const metadata = pageMeta(
  "/testimonials",
  "Client Experiences & Reviews",
  "Published feedback from PROLX clients and links to real project case studies.",
);

export default async function TestimonialsPage() {
  const { data, error } = await getTestimonials(true);
  const reviews = (data || []).filter(
    (r) => r.quote?.trim() && r.client_name?.trim(),
  );

  return (
    <PublicPage section="Client Experiences" title="Client feedback">
      {founderReview.approval !== "hidden" && (
        <Feedback review={founderReview} />
      )}
      <div className="space-y-10">
        {reviews.length > 0 ? (
          <Reviews testimonials={reviews} fadeFromClass="from-white" />
        ) : (
          founderReview.approval === "hidden" && (
            <div className="rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-8 sm:p-10">
              <h2 className="text-2xl font-semibold text-[#101B1D]">
                {error
                  ? "Client reviews are temporarily unavailable."
                  : "Client reviews are published only with verified approval."}
              </h2>
              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#52696B]">
                We do not publish synthetic quotes or invented ratings. In the
                meantime, you can inspect our published client work and verify
                PROLX&apos;s corporate registration.
              </p>
              <div className="mt-6 flex flex-wrap gap-3.5">
                <Link href="/portfolio" className="action">
                  Explore Our Work
                  <ArrowRight size={15} />
                </Link>
                <a
                  href={brand.registry}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="action secondary"
                >
                  <ShieldCheck size={16} className="text-[#007068]" />
                  Verify SECP Company Record
                </a>
              </div>
            </div>
          )
        )}
      </div>
    </PublicPage>
  );
}
