import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  PauseCircle,
  ServerCrash,
  ShieldCheck,
} from "lucide-react";
import { verifyCertificate } from "../../certificate-actions";
import { formatCertDate, getCertStatus } from "@/lib/certificates";
import { PublicPage } from "@/components/brand-layout";
import CopyCertificateId from "@/components/copy-certificate-id";
import { brand } from "@/lib/brand";

export const metadata = {
  title: "Certificate Verification Result | PROLX LTD",
  robots: { index: false, follow: false },
};

export default async function CertificateResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const rawId = decodeURIComponent((await params).id || "");
  const id = rawId.trim().toUpperCase();
  const { data, error } = await verifyCertificate(id);

  const status = data ? getCertStatus(data.status, data.expiry_date) : null;

  const isSystemError = Boolean(error);
  const isMissing = !isSystemError && !data;
  const isValid = !isSystemError && status === "active";
  const isExpired = !isSystemError && status === "expired";
  const isInactive = !isSystemError && !isValid && !isExpired && Boolean(data);

  const pageTitle = isSystemError
    ? "Verification Temporarily Unavailable"
    : isMissing
      ? "Certificate Not Found"
      : isValid
        ? "Certificate Verified"
        : isExpired
          ? "Certificate Expired"
          : "Certificate Inactive";

  return (
    <PublicPage
      section="Certificate Verification"
      title={pageTitle}
      intro={`Credential lookup result for reference ${id || "unknown"}.`}
    >
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Back link */}
        <div>
          <Link
            href="/certificates"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
          >
            <ArrowLeft size={15} />
            Check another certificate
          </Link>
        </div>

        {/* Accessible Status Result Card */}
        <div
          role="status"
          aria-live="polite"
          className={`rounded-3xl border p-6 sm:p-9 shadow-lg ${
            isSystemError
              ? "border-[#E6B8B5] bg-[#FFF8F7]"
              : isMissing
                ? "border-[#FECACA] bg-[#FEF2F2]"
                : isValid
                  ? "border-[#86EFAC] bg-[#F0FDF4]"
                  : isExpired
                    ? "border-[#FDE68A] bg-[#FFFBEB]"
                    : "border-[#DFE8E7] bg-[#F5F8F8]"
          }`}
        >
          {/* Status Banner */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/10 pb-5">
            <div className="flex items-start gap-3.5">
              <span
                className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                  isSystemError
                    ? "bg-[#FEE2E2] text-[#991B1B]"
                    : isMissing
                      ? "bg-[#FEE2E2] text-[#B91C1C]"
                      : isValid
                        ? "bg-[#DCFCE7] text-[#15803D]"
                        : isExpired
                          ? "bg-[#FEF3C7] text-[#B45309]"
                          : "bg-[#E2E8F0] text-[#334155]"
                }`}
              >
                {isSystemError ? (
                  <ServerCrash size={22} />
                ) : isMissing ? (
                  <AlertCircle size={22} />
                ) : isValid ? (
                  <ShieldCheck size={22} />
                ) : isExpired ? (
                  <Clock size={22} />
                ) : (
                  <PauseCircle size={22} />
                )}
              </span>

              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#52696B]">
                  {isSystemError
                    ? "System Error"
                    : isMissing
                      ? "Invalid or Missing Record"
                      : isValid
                        ? "Status: Active & Valid"
                        : isExpired
                          ? "Status: Expired"
                          : "Status: Inactive"}
                </span>
                <h2 className="mt-1 text-2xl font-semibold text-[#101B1D]">
                  {pageTitle}
                </h2>
              </div>
            </div>

            {id && <CopyCertificateId id={id} />}
          </div>

          {/* Body by State */}
          {isSystemError && (
            <div className="mt-5 space-y-4">
              <p className="text-sm leading-relaxed text-[#101B1D]">
                We encountered a temporary server or network error while checking this
                certificate. This does not mean the certificate is invalid. Please try
                again shortly.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href={`/certificates/${encodeURIComponent(id)}`} className="action">
                  Try Again
                </Link>
                <Link href="/support" className="action secondary">
                  Contact Support
                </Link>
              </div>
            </div>
          )}

          {isMissing && (
            <div className="mt-5 space-y-4">
              <p className="text-sm leading-relaxed text-[#101B1D]">
                We couldn&apos;t find a certificate matching the identification number you
                entered (<code className="font-mono font-semibold">{id}</code>). Please
                check the number printed on your certificate and try again.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href="/certificates" className="action">
                  Try Again
                </Link>
                <Link href="/support" className="action secondary">
                  Contact Support
                </Link>
              </div>
            </div>
          )}

          {(isValid || isExpired || isInactive) && data && (
            <div className="mt-5 space-y-6">
              {isExpired && (
                <p className="rounded-xl border border-[#FCD34D] bg-white/80 p-3.5 text-sm text-[#92400E]">
                  This certificate was genuinely issued by PROLX, but its validity period
                  ended on <strong>{formatCertDate(data.expiry_date)}</strong>.
                </p>
              )}

              {isInactive && (
                <p className="rounded-xl border border-[#CBD5E1] bg-white/80 p-3.5 text-sm text-[#334155]">
                  This certificate record exists but is currently marked{" "}
                  <strong>inactive</strong>. Contact PROLX Support if you believe this
                  credential should be active.
                </p>
              )}

              <dl className="grid grid-cols-1 gap-4 rounded-2xl border border-black/10 bg-white p-5 sm:grid-cols-2">
                <div>
                  <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                    Certificate ID
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-semibold text-[#101B1D]">
                    {data.id}
                  </dd>
                </div>

                <div>
                  <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                    Validity Status
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#101B1D]">
                    {isValid ? "Active / Verified" : isExpired ? "Expired" : "Inactive"}
                  </dd>
                </div>

                {data.recipient_name && (
                  <div>
                    <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                      Recipient Name
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-[#101B1D]">
                      {data.recipient_name}
                    </dd>
                  </div>
                )}

                {data.title && (
                  <div>
                    <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                      Certificate Title
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-[#101B1D]">
                      {data.title}
                    </dd>
                  </div>
                )}

                {data.issued_by && (
                  <div>
                    <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                      Issuing Organization
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-[#101B1D]">
                      {data.issued_by}
                    </dd>
                  </div>
                )}

                {data.category && (
                  <div>
                    <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                      Category
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-[#101B1D]">
                      {data.category}
                    </dd>
                  </div>
                )}

                {data.issue_date && (
                  <div>
                    <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                      Issue Date
                    </dt>
                    <dd className="mt-1 text-sm font-medium tabular-nums text-[#101B1D]">
                      {formatCertDate(data.issue_date)}
                    </dd>
                  </div>
                )}

                {data.expiry_date && (
                  <div>
                    <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B]">
                      Expiry Date
                    </dt>
                    <dd className="mt-1 text-sm font-medium tabular-nums text-[#101B1D]">
                      {formatCertDate(data.expiry_date)}
                    </dd>
                  </div>
                )}
              </dl>

              {data.description && (
                <p className="text-sm leading-relaxed text-[#52696B]">
                  {data.description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link href="/certificates" className="action">
                  Verify Another Certificate
                </Link>
                <Link href="/support" className="text-link">
                  Contact Support
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Distinction Notice */}
        <p className="text-xs leading-relaxed text-[#52696B]">
          Note: PROLX Certificate Verification checks credentials issued to staff, interns,
          or Academy learners. Corporate registration for {brand.legal} (CUIN {brand.cuin})
          is verified separately via{" "}
          <a
            href={brand.registry}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#007068] hover:underline"
          >
            SECP LEAP
          </a>
          .
        </p>
      </div>
    </PublicPage>
  );
}
