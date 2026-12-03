import Link from "next/link";
import { Calendar, Mail, MapPin, MessageCircle, Phone, ShieldCheck } from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import InquiryForm from "@/components/inquiry-form";
import { brand, pageMeta } from "@/lib/brand";
import { getServices } from "../services-actions";
import { publicSettings } from "@/lib/public-settings";

export const metadata = pageMeta(
  "/contact",
  "Start a Project",
  "Contact PROLX about custom business software, SaaS development, web or mobile apps, or digital solutions."
);

export default async function Contact() {
  const [services, settings] = await Promise.all([getServices(true), publicSettings()]);

  return (
    <PublicPage
      section="Contact"
      title="Tell us what you want to build."
      intro="Share your business challenge, target users, and goals. Our team reviews every inquiry and responds with clear next steps."
    >
      <div className="inquiry-grid">
        <InquiryForm services={services.data?.map((s) => s.name)} />

        <aside className="space-y-5">
          <div className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6">
            <span className="kicker">Direct Channels</span>
            <h2 className="mt-2 text-xl font-semibold text-[#101B1D]">
              Prefer a live conversation?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#52696B]">
              Book a free 30-minute discovery call to discuss your requirements before
              committing to a proposal.
            </p>
            <div className="mt-4">
              <Link href="/book-consultation" className="action w-full justify-center">
                <Calendar size={16} />
                Book a Free Discovery Call
              </Link>
            </div>

            <div className="mt-6 space-y-3 border-t border-[#DFE8E7] pt-5 text-sm text-[#101B1D]">
              <a
                href={settings.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 rounded-xl border border-[#DFE8E7] bg-white px-4 py-3 font-medium hover:border-[#007068] hover:text-[#007068] transition-colors"
              >
                <MessageCircle size={17} className="text-[#007068]" />
                <span>Chat on WhatsApp</span>
              </a>

              <a
                href={`mailto:${settings.email}`}
                className="flex items-center gap-2.5 rounded-xl border border-[#DFE8E7] bg-white px-4 py-3 font-medium hover:border-[#007068] hover:text-[#007068] transition-colors break-all"
              >
                <Mail size={17} className="shrink-0 text-[#007068]" />
                <span>{settings.email}</span>
              </a>

              {settings.phone && (
                <a
                  href={`tel:${settings.phone.replace(/[^+\d]/g, "")}`}
                  className="flex items-center gap-2.5 rounded-xl border border-[#DFE8E7] bg-white px-4 py-3 font-medium hover:border-[#007068] hover:text-[#007068] transition-colors"
                >
                  <Phone size={17} className="text-[#007068]" />
                  <span>{settings.phone}</span>
                </a>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[#DFE8E7] bg-white p-6 text-xs leading-relaxed text-[#52696B]">
            <div className="flex items-center gap-2 font-semibold text-[#101B1D]">
              <MapPin size={15} className="text-[#007068]" />
              Office Location
            </div>
            <p className="mt-1.5">{settings.address}</p>
            <p className="mt-1 text-[11px]">({brand.addressStatus})</p>
            <div className="mt-4 flex items-center gap-2 border-t border-[#DFE8E7] pt-3 text-[#101B1D]">
              <ShieldCheck size={14} className="text-[#007068]" />
              <span>
                {brand.legal} · CUIN {brand.cuin}
              </span>
            </div>
          </div>
        </aside>
      </div>
    </PublicPage>
  );
}
