import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileWarning, ShieldCheck, XCircle } from "lucide-react";
import { createClient } from "../../../../../supabase/server";

export const dynamic = "force-dynamic";

type VerifyPayload = {
  valid: boolean;
  status: "valid" | "revoked" | "superseded" | "unable_to_verify";
  message?: string;
  reference?: string;
  document_type?: string;
  subject?: string;
  recipient_masked?: string;
  issued_at?: string | null;
  revoked_at?: string | null;
  revoked_reason?: string | null;
  superseded_by?: string | null;
  artifact_hash?: string | null;
  organization?: {
    legal_name: string;
    brand_name: string;
    logo_url: string;
    website: string;
  };
};

export default async function VerifyLetterPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prolx_verify_letter", { p_token: token });

  const result: VerifyPayload =
    error || !data
      ? { valid: false, status: "unable_to_verify", message: "Document verification could not be completed." }
      : (data as VerifyPayload);

  const statusConfig = {
    valid: {
      label: "Valid Issued Document",
      icon: CheckCircle2,
      badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    },
    revoked: {
      label: "Revoked Document",
      icon: XCircle,
      badge: "bg-rose-100 text-rose-800 border-rose-200",
    },
    superseded: {
      label: "Superseded Document",
      icon: AlertTriangle,
      badge: "bg-amber-100 text-amber-800 border-amber-200",
    },
    unable_to_verify: {
      label: "Unable to Verify",
      icon: FileWarning,
      badge: "bg-slate-100 text-slate-700 border-slate-200",
    },
  }[result.status || "unable_to_verify"];

  const Icon = statusConfig.icon;
  const org = result.organization ?? {
    legal_name: "PROLX (SMC-PRIVATE) LIMITED",
    brand_name: "Prolx Limited",
    logo_url: "/brand/prolx.png",
    website: "https://prolx.cloud",
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between border-b border-slate-200 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#008C83]">
              {org.brand_name} · Official Verification
            </p>
            <h1 className="mt-1 text-lg font-bold text-slate-900">{org.legal_name}</h1>
          </div>
          <ShieldCheck className="h-8 w-8 text-[#008C83]" />
        </div>

        <div className="mt-6">
          <div className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${statusConfig.badge}`}>
            <Icon className="h-4 w-4" />
            {statusConfig.label}
          </div>

          {result.status === "unable_to_verify" ? (
            <p className="mt-4 text-sm text-slate-600">
              {result.message || "No officially issued corporate letter matches this verification token."}
            </p>
          ) : (
            <dl className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/60 text-sm">
              <div className="flex justify-between gap-4 px-4 py-3">
                <dt className="text-slate-500">Document Reference</dt>
                <dd className="font-mono font-semibold text-slate-900">{result.reference}</dd>
              </div>
              <div className="flex justify-between gap-4 px-4 py-3">
                <dt className="text-slate-500">Document Subject</dt>
                <dd className="text-right font-medium text-slate-900">{result.subject}</dd>
              </div>
              <div className="flex justify-between gap-4 px-4 py-3">
                <dt className="text-slate-500">Recipient</dt>
                <dd className="text-right font-medium text-slate-900">{result.recipient_masked}</dd>
              </div>
              <div className="flex justify-between gap-4 px-4 py-3">
                <dt className="text-slate-500">Issue Date</dt>
                <dd className="text-right text-slate-900">
                  {result.issued_at ? new Date(result.issued_at).toLocaleDateString("en-GB") : "—"}
                </dd>
              </div>
              {result.revoked_reason && (
                <div className="flex justify-between gap-4 px-4 py-3 text-rose-700">
                  <dt>Revocation Note</dt>
                  <dd className="text-right font-medium">{result.revoked_reason}</dd>
                </div>
              )}
              {result.superseded_by && (
                <div className="flex justify-between gap-4 px-4 py-3 text-amber-700">
                  <dt>Superseded By</dt>
                  <dd className="font-mono font-semibold">{result.superseded_by}</dd>
                </div>
              )}
              {result.artifact_hash && (
                <div className="px-4 py-3">
                  <dt className="text-xs text-slate-500">Issued Artifact SHA-256</dt>
                  <dd className="mt-1 break-all font-mono text-[11px] text-slate-700">{result.artifact_hash}</dd>
                </div>
              )}
            </dl>
          )}
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
          <span>{org.website}</span>
          <Link href="/certificates" className="font-medium text-[#008C83] hover:underline">
            Verify Certificates →
          </Link>
        </div>
      </div>
    </main>
  );
}

