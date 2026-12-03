import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PublicPage } from "@/components/brand-layout";
import { pageMeta } from "@/lib/brand";

const questions = [
  [
    "How do I start a software or website project?",
    "Share your goals, target users, preferred timeline, and project brief on our project inquiry page—or book a free 30-minute discovery call to discuss requirements live.",
    "/contact",
    "Start a project",
  ],
  [
    "Are initial discovery calls really free?",
    "Yes. Our introductory 30-minute Discovery Call and 45-minute Project Discussion are free, with no payment card or deposit required.",
    "/book-consultation",
    "Book a free consultation",
  ],
  [
    "How are custom software and SaaS projects priced?",
    "Published packages cover defined website scopes in PKR and USD (with EUR/GBP estimates). Custom business software, ERP/CRM systems, SaaS platforms, and integrations receive individual written proposals with agreed milestones.",
    "/pricing",
    "Explore pricing",
  ],
  [
    "How does PROLX handle payments and invoices?",
    "Custom projects follow agreed milestone schedules outlined in your proposal. Approved clients can inspect itemized invoices, balances, and receipts inside the Client Portal.",
    "/sign-in",
    "Open Client Portal",
  ],
  [
    "How can I verify a PROLX certificate?",
    "Enter the certificate ID (for example PROLX-XXXXXXXX) on the Certificate Verification page, or scan the QR code printed on the certificate.",
    "/certificates",
    "Verify a certificate",
  ],
  [
    "How can I verify PROLX's company registration?",
    "PROLX (SMC-PRIVATE) LIMITED is incorporated in Pakistan under the Companies Act, 2017 (CUIN 0364906, dated November 5, 2026) and can be verified on the SECP LEAP portal.",
    "/corporate",
    "View corporate information",
  ],
  [
    "Where can I access the Client or Staff Portal?",
    "Both approved clients and staff sign in through the portal sign-in page. Your account role automatically routes you to your Client or Staff workspace.",
    "/sign-in",
    "Sign in to portal",
  ],
  [
    "Where can I find jobs, internships, or training?",
    "Active roles and paid internships are listed on our Careers page. Hands-on learning cohorts are available through PROLX Academy.",
    "/careers",
    "Explore careers",
  ],
];

export const metadata = pageMeta(
  "/faqs",
  "Frequently Asked Questions",
  "Answers about starting a project, regional pricing, discovery consultations, portals, and certificate verification at PROLX."
);

export default async function FaqsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const q = (await searchParams).q || "";
  const filtered = questions.filter((row) =>
    row.join(" ").toLowerCase().includes(q.toLowerCase())
  );

  return (
    <PublicPage
      section="Help & FAQs"
      title="Frequently asked questions."
      intro="Clear answers about working with PROLX, pricing proposals, portals, and credential verification."
    >
      <div className="mx-auto max-w-3xl space-y-8">
        <form className="filters">
          <label className="flex-1">
            Search questions
            <input
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Search pricing, consultation, certificates..."
            />
          </label>
          <button type="submit" className="action">
            Search
          </button>
          {q && (
            <Link href="/faqs" className="text-link">
              Clear
            </Link>
          )}
        </form>

        <div className="space-y-3">
          {filtered.map(([question, answer, href, label], idx) => (
            <details
              key={question}
              open={idx === 0}
              className="group rounded-2xl border border-[#DFE8E7] bg-white p-5 sm:p-6 shadow-2xs"
            >
              <summary className="cursor-pointer list-none font-semibold text-[#101B1D] text-base sm:text-lg flex items-center justify-between gap-4">
                <span>{question}</span>
                <span className="font-mono text-xs text-[#007068]">+</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-[#52696B]">{answer}</p>
              <Link
                href={href}
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#007068] hover:underline"
              >
                {label} <ArrowRight size={13} />
              </Link>
            </details>
          ))}

          {filtered.length === 0 && (
            <div className="notice">
              <p>No questions matched “{q}”.</p>
              <Link href="/faqs" className="text-link">
                Show all questions
              </Link>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#101B1D]">Still have a question?</h2>
            <p className="text-xs text-[#52696B]">
              Reach our support or project team directly.
            </p>
          </div>
          <Link href="/support" className="action">
            Contact Support
          </Link>
        </div>
      </div>
    </PublicPage>
  );
}
