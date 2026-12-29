import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import { Office } from "@/components/prolx-v5/Office";
import InquiryForm from "@/components/inquiry-form";
import { pageMeta } from "@/lib/brand";
import { getServices } from "../services-actions";
import { publicSettings } from "@/lib/public-settings";

export const metadata = pageMeta(
  "/contact",
  "Start a Project",
  "Contact PROLX about custom business software, SaaS development, web or mobile apps, or digital solutions.",
);

export default async function Contact({
  searchParams,
}: {
  searchParams: Promise<{ project?: string; service?: string; plan?: string }>;
}) {
  const [services, s, q] = await Promise.all([
    getServices(true),
    publicSettings(),
    searchParams,
  ]);
  const context =
    q.project === "bake-bazaar-mart"
      ? "I’d like an online store like Bake Bazaar Mart."
      : q.project === "spectrum-marketers"
        ? "I’d like a distribution system like Spectrum Marketers."
        : q.project === "mitms"
          ? "I need a system like MITMS for transport and delivery."
          : q.plan
            ? "I’m interested in the " + q.plan + " package."
            : q.service
              ? "I’m interested in " + q.service + "."
              : "";

  return (
    <PublicPage section="Contact" title="Tell us about your project.">
      {/* On mobile: direct channels & Office appear first; on desktop: side-by-side with InquiryForm */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        <aside className="flex flex-col items-start gap-4 lg:col-span-4 lg:order-2">
          <a className="vbtn" href={s.whatsappUrl}>
            <MessageCircle size={18} /> WhatsApp
          </a>
          <a href={"mailto:" + s.email} className="text-sm font-medium text-[#102f2d] hover:text-[#006d60]">
            {s.email}
          </a>
          <a href={"tel:" + s.phone.replace(/[^+0-9]/g, "")} className="text-sm font-medium text-[#102f2d] hover:text-[#006d60]">
            {s.phone}
          </a>
          <Link className="text-link" href="/book-consultation">
            Book a free call ↗
          </Link>
          <div className="w-full pt-2">
            <Office />
          </div>
        </aside>

        <div className="lg:col-span-8 lg:order-1">
          <InquiryForm
            context={context}
            services={services.data?.map((x) => x.name)}
          />
        </div>
      </div>
    </PublicPage>
  );
}
