import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import FooterContact from "./footer-contact";
import { CurrencySelector } from "./currency-context";
import { brand } from "@/lib/brand";

const footerGroups = [
  {
    title: "Solutions",
    links: [
      ["All Solutions", "/services"],
      ["Custom Business Software", "/services/custom-business-software"],
      ["SaaS Development", "/services/saas-development"],
      ["Web & Mobile Apps", "/services/web-applications"],
      ["AI & Business Automation", "/services/ai-and-business-automation"],
      ["Pricing & Packages", "/pricing"],
    ],
  },
  {
    title: "Company",
    links: [
      ["About PROLX", "/about"],
      ["Leadership & Team", "/team"],
      ["Corporate Information", "/corporate"],
      ["Our Work", "/portfolio"],
      ["Insights", "/blog"],
      ["Careers", "/careers"],
      ["PROLX Academy", "/academy"],
    ],
  },
  {
    title: "Portals & Support",
    links: [
      ["Client Portal", "/sign-in"],
      ["Staff Portal", "/sign-in"],
      ["Certificate Verification", "/certificates"],
      ["Book Free Consultation", "/book-consultation"],
      ["Support Center", "/support"],
      ["FAQs", "/faqs"],
      ["Contact Us", "/contact"],
    ],
  },
];

export default function ProlxFooter() {
  return (
    <footer className="border-t border-[#DFE8E7] bg-[#F5F8F8] pt-10 pb-6 text-[#101B1D]">
      <div className="wrap">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Brand & Legal Summary */}
          <div className="lg:col-span-5">
            <Link href="/" className="inline-block">
              <img
                src="/brand/prolx.png"
                width={142}
                height={32}
                alt="PROLX LTD"
                className="h-auto w-[138px]"
              />
            </Link>
            <p className="mt-3 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#007068]">
              {brand.signature}
            </p>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-[#52696B]">
              {brand.legal} is a Pakistan-based software and technology company building scalable
              web platforms, SaaS products, and tailored business systems.
            </p>

            <Suspense fallback={<p className="mt-4 text-sm text-[#52696B]">{brand.address}</p>}>
              <FooterContact />
            </Suspense>
          </div>

          {/* Navigation Columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
            {footerGroups.map((group) => (
              <section key={group.title}>
                <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#101B1D]">
                  {group.title}
                </h2>
                <ul className="mt-3.5 space-y-2">
                  {group.links.map(([label, href]) => (
                    <li key={label}>
                      <Link
                        href={href}
                        className="text-sm text-[#52696B] hover:text-[#007068] transition-colors"
                      >
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>

        {/* Corporate Incorporation Disclosure Strip */}
        <div className="mt-10 flex flex-col gap-4 rounded-2xl border border-[#DFE8E7] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#52696B]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#101B1D]">
              <ShieldCheck size={15} className="text-[#007068]" />
              {brand.legal}
            </span>
            <span>CUIN: {brand.cuin}</span>
            <span>Incorporated: {brand.incorporationDate}</span>
            <span>{brand.registrationAuthority} · {brand.legalFramework}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <CurrencySelector compact />
            <a
              href={brand.registry}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#007068] hover:underline"
            >
              Verify on SECP LEAP
              <ArrowUpRight size={13} />
            </a>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="mt-7 flex flex-col gap-3 border-t border-[#DFE8E7] pt-6 text-xs text-[#52696B] sm:flex-row sm:items-center sm:justify-between">
          <small className="text-xs">
            © {new Date().getFullYear()} {brand.legal}. All rights reserved.
          </small>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/corporate" className="hover:text-[#007068]">
              Corporate Information
            </Link>
            <Link href="/certificates" className="hover:text-[#007068]">
              Certificate Verification
            </Link>
            <Link href="/privacy" className="hover:text-[#007068]">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-[#007068]">
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
