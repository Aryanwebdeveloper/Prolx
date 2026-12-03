import Link from "next/link";
import { HelpCircle, KeyRound, MessageCircle, ShieldCheck } from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import InquiryForm from "@/components/inquiry-form";
import { brand, pageMeta } from "@/lib/brand";
import { publicSettings } from "@/lib/public-settings";

export const metadata = pageMeta(
  "/support",
  "Support Center",
  "Contact PROLX for account access, certificate verification assistance, billing inquiries, or technical support."
);

export default async function SupportPage() {
  const settings = await publicSettings();

  return (
    <PublicPage
      section="Support"
      title="How can we help?"
      intro="Submit a support request for account access, certificate verification, invoices, or active project technical assistance."
    >
      <div className="inquiry-grid">
        <InquiryForm mode="support" />

        <aside className="space-y-4">
          <div className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 space-y-3">
            <span className="kicker">Self-Service Tools</span>
            <h2 className="text-lg font-semibold text-[#101B1D]">Quick utilities</h2>
            <div className="space-y-2.5 pt-1">
              <Link
                href="/certificates"
                className="flex items-center gap-2.5 rounded-xl border border-[#DFE8E7] bg-white px-4 py-3 text-sm font-medium text-[#101B1D] hover:border-[#007068] hover:text-[#007068]"
              >
                <ShieldCheck size={16} className="text-[#007068]" />
                Verify a PROLX Certificate
              </Link>
              <Link
                href="/forgot-password"
                className="flex items-center gap-2.5 rounded-xl border border-[#DFE8E7] bg-white px-4 py-3 text-sm font-medium text-[#101B1D] hover:border-[#007068] hover:text-[#007068]"
              >
                <KeyRound size={16} className="text-[#007068]" />
                Recover Portal Password
              </Link>
              <Link
                href="/faqs"
                className="flex items-center gap-2.5 rounded-xl border border-[#DFE8E7] bg-white px-4 py-3 text-sm font-medium text-[#101B1D] hover:border-[#007068] hover:text-[#007068]"
              >
                <HelpCircle size={16} className="text-[#007068]" />
                Browse FAQs
              </Link>
              <a
                href={settings.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 rounded-xl border border-[#DFE8E7] bg-white px-4 py-3 text-sm font-medium text-[#101B1D] hover:border-[#007068] hover:text-[#007068]"
              >
                <MessageCircle size={16} className="text-[#007068]" />
                WhatsApp Support ({brand.whatsappNumber})
              </a>
            </div>
          </div>
        </aside>
      </div>
    </PublicPage>
  );
}
