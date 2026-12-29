import { CopyNumber } from "@/components/public-controls";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  FileCheck2,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import CorporateCertificateCard from "@/components/corporate-certificate-preview";
import { brand, pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/corporate",
  "Corporate Information",
  "Official incorporation details, SECP registration reference (CUIN 0364906), and credential verification for PROLX (SMC-PRIVATE) LIMITED.",
);

export default function CorporatePage() {
  return (
    <PublicPage
      section="Corporate Information"
      title="Company registration"
      intro="Transparent company registration details and verification links for clients, partners, regulators, and applicants."
    >
      <div className="space-y-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Registration Record */}
          <section className="rounded-3xl border border-[#DFE8E7] bg-white p-7 sm:p-9 shadow-sm lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DFE8E7] pb-4">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF5F3] text-[#007068]">
                  <Building2 size={20} />
                </span>
                <div>
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                    SECP Incorporated Entity
                  </span>
                  <h2 className="text-xl font-semibold text-[#101B1D]">
                    {brand.legal}
                  </h2>
                </div>
              </div>
              <span className="rounded-full border border-[#bfe0da] bg-[#EAF5F3] px-3 py-1 font-mono text-xs font-semibold text-[#004C48]">
                CUIN {brand.cuin}
              </span>
            </div>

            <dl className="facts mt-4">
              {[
                ["Marketing Name", brand.name],
                ["Full Legal Name", brand.legal],
                ["Corporate Unique Identification Number (CUIN)", brand.cuin],
                ["Incorporation Date", brand.incorporationDate],
                ["Registration Authority", brand.registrationAuthority],
                ["Legal Framework", brand.legalFramework],
                ["Official Website", brand.origin],
                ["Office Location", brand.address],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <a
                href={brand.registry}
                target="_blank"
                rel="noopener noreferrer"
                className="action"
              >
                <ShieldCheck size={16} />
                Look up CUIN on SECP LEAP
                <ArrowUpRight size={15} />
              </a>
              <CopyNumber value={brand.cuin} />
              <Link href="/about" className="text-link">
                Read About PROLX
              </Link>
            </div>
          </section>

          {/* Right Disclosures & Official Certificate Preview */}
          <aside id="certificate" className="space-y-6 lg:col-span-5 scroll-mt-24">
            <CorporateCertificateCard />

            <div className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#101B1D]">
                <MapPin size={16} className="text-[#007068]" />
                Operating office
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#52696B]">
                Our operational base is at {brand.address}.
              </p>
            </div>

            <div className="rounded-2xl border border-[#DFE8E7] bg-white p-6">
              <h2 className="text-base font-semibold text-[#101B1D]">
                Scope of Legal Disclosures
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#52696B]">
                Corporate registration confirms incorporation under the
                Companies Act, 2017 with the Securities and Exchange Commission
                of Pakistan. It is distinct from separate tax, PSEB, ISO, or
                third-party certifications—which PROLX does not claim unless
                supported by separate published evidence.
              </p>
            </div>

            <div className="rounded-2xl border border-[#bfe0da] bg-[#EAF5F3]/60 p-6">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#101B1D]">
                <FileCheck2 size={17} className="text-[#007068]" />
                PROLX-Issued Certificates
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#52696B]">
                To verify a certificate of excellence, internship, or Academy
                completion issued by PROLX, use the certificate verification
                portal.
              </p>
              <Link
                href="/certificates"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#007068] hover:underline"
              >
                Open Certificate Verification
                <ArrowRight size={14} />
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </PublicPage>
  );
}
