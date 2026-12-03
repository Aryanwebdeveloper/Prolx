"use client";

import { useEffect, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import QRCode from "qrcode";
import {
  formatCorporateDate,
  getStructuredSummaryRows,
  resolveLetterParagraphs,
  type LetterExportInput,
} from "@/lib/prolx-os/letter-export";
import { resolveStampUrl, selectStampVariant, STAMP_LABELS } from "@/lib/prolx-os/letter-stamps";
import { getLayoutVariant } from "@/lib/prolx-os/letter-templates";
import { cn } from "@/lib/utils";

export function A4DocumentPreview({ input }: { input: LetterExportInput }) {
  const [zoom, setZoom] = useState<number>(1);
  const [qrUrl, setQrUrl] = useState<string | null>(null);

  const isIssued = input.approvalStatus === "issued";
  const layout = getLayoutVariant(input.letterType, input.category);
  const summaryRows = getStructuredSummaryRows(input, layout);
  const paragraphs = resolveLetterParagraphs(input);
  const stampVariant = selectStampVariant(input.letterType, input.category, input.branding.stamp_mode || "auto");
  const stampUrl = isIssued ? resolveStampUrl(stampVariant, input.branding) : null;

  useEffect(() => {
    let active = true;
    if (isIssued && input.verificationToken) {
      const baseUrl = (input.branding.verification_base_url || input.branding.website || "https://prolx.cloud").replace(/\/$/, "");
      QRCode.toDataURL(`${baseUrl}/verify/letter/${input.verificationToken}`, { width: 180, margin: 1 })
        .then((u) => {
          if (active) setQrUrl(u);
        })
        .catch(() => {
          if (active) setQrUrl(null);
        });
    } else {
      setQrUrl(null);
    }
    return () => {
      active = false;
    };
  }, [isIssued, input.verificationToken, input.branding.verification_base_url, input.branding.website]);

  return (
    <div className="space-y-2.5">
      {/* Zoom & Fit Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3 py-1.5 text-xs">
        <span className="font-medium text-muted-foreground">
          A4 Preview (210 × 297 mm) · {isIssued ? "Issued" : "Draft"}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))}
            className="rounded-md p-1 hover:bg-background"
            title="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          {[0.65, 0.85, 1].map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => setZoom(z)}
              className={cn(
                "rounded-md px-2 py-0.5 text-[11px] font-semibold",
                Math.abs(zoom - z) < 0.05 ? "bg-[#008C83] text-white" : "text-muted-foreground hover:bg-background"
              )}
            >
              {Math.round(z * 100)}%
            </button>
          ))}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.25, Math.round((z + 0.15) * 100) / 100))}
            className="rounded-md p-1 hover:bg-background"
            title="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      {/* Scrollable A4 Sheet Container */}
      <div className="overflow-auto rounded-xl border bg-slate-200/70 p-3 dark:bg-slate-900/60">
        <div
          className="relative mx-auto flex min-h-[760px] w-full max-w-[680px] origin-top flex-col justify-between bg-white p-8 text-[#101828] shadow-lg transition-transform sm:p-10"
          style={{ transform: zoom === 1 ? undefined : `scale(${zoom})`, marginBottom: zoom < 1 ? `${(zoom - 1) * 760}px` : undefined }}
        >
          {/* Draft Watermark */}
          {!isIssued && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.09]">
              <span className="-rotate-35 text-7xl font-black tracking-widest text-rose-600">DRAFT</span>
            </div>
          )}

          <div>
            {/* Executive Letterhead */}
            <header className="border-b-2 border-[#008C83] pb-3.5">
              <div className="flex items-center justify-between gap-4 border-b border-[#E4E7EC] pb-3">
                <img
                  src={input.branding.logo_url || "/brand/prolx.png"}
                  alt={input.branding.public_brand_name}
                  className="h-9 max-w-[175px] object-contain object-left"
                />
                <div className="text-right">
                  <p className="text-xs font-bold text-[#101828]">{input.branding.registered_legal_name}</p>
                  <p className="text-[11px] text-[#475569]">
                    {[input.branding.official_email, input.branding.website].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-[11px] font-bold text-[#008C83]">Ref: {input.letterId}</p>
                </div>
              </div>
            </header>

            {/* Date & Status */}
            <div className="mt-5 flex items-center justify-between text-xs">
              <span className="text-[#475569]">Date: {formatCorporateDate(input.date)}</span>
              <span className={cn("font-bold uppercase tracking-wide text-[10px]", isIssued ? "text-[#008C83]" : "text-amber-700")}>
                {isIssued ? "Official Issued Document" : `Draft · ${input.approvalStatus}`}
              </span>
            </div>

            {/* Recipient */}
            <div className="mt-5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#475569]">To:</p>
              <p className="mt-0.5 text-sm font-bold text-[#101828]">{input.recipientName}</p>
              {input.recipientEmail && <p className="text-xs text-[#475569]">{input.recipientEmail}</p>}
            </div>

            {/* Subject */}
            <h2 className="mt-5 text-base font-bold text-[#101828]">
              {layout === "agreement" ? input.subject.toUpperCase() : `Subject: ${input.subject}`}
            </h2>

            {/* Structured Summary Block */}
            {summaryRows.length > 0 && (
              <div className="mt-4 rounded-lg border border-[#E4E7EC] bg-[#F0FDFA] p-3.5 text-xs">
                <div className="space-y-1.5">
                  {summaryRows.map(([k, v]) => (
                    <div key={k} className="grid grid-cols-3 gap-2">
                      <span className="font-bold text-[#008C83]">{k}</span>
                      <span className="col-span-2 text-[#101828]">{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Document Body */}
            <div className="mt-5 space-y-3 text-xs leading-relaxed text-[#101828]">
              {paragraphs.map((p, i) => (
                <p key={i} className="whitespace-pre-line">
                  {p}
                </p>
              ))}
            </div>
          </div>

          {/* Authorization, Stamp & Verification Section */}
          <div className="mt-8 pt-4">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              {/* Left: Signatory + Integrated Stamp */}
              <div>
                <div className="relative h-20 w-56">
                  {isIssued && stampUrl ? (
                    <img
                      src={encodeURI(stampUrl)}
                      alt="Official Prolx Limited Stamp"
                      className="absolute bottom-1 right-2 h-20 w-28 -rotate-6 object-contain"
                    />
                  ) : !isIssued && stampVariant ? (
                    <span className="inline-block rounded border border-dashed border-slate-300 px-2.5 py-1 text-[10px] text-slate-400">
                      On Issuance: {STAMP_LABELS[stampVariant]}
                    </span>
                  ) : null}
                  <div className="absolute bottom-0 left-0 right-0 border-b border-[#E4E7EC]" />
                </div>
                <p className="mt-1.5 text-xs font-bold text-[#101828]">
                  {input.signatoryName || "Authorized Signatory"}
                </p>
                <p className="text-[11px] text-[#475569]">
                  {input.signatoryDesignation || input.branding.registered_legal_name}
                </p>

                {layout === "agreement" && (
                  <div className="mt-6">
                    <div className="h-6 w-56 border-b border-[#E4E7EC]" />
                    <p className="mt-1 text-xs font-bold text-[#101828]">{input.recipientName}</p>
                    <p className="text-[11px] text-[#475569]">Accepted & Signed (Recipient)</p>
                  </div>
                )}
              </div>

              {/* Right: Compact Verification Block */}
              {isIssued && qrUrl && (
                <div className="flex items-center gap-3 rounded-lg border border-[#E4E7EC] bg-[#F8FAFC] p-2.5">
                  <img src={qrUrl} alt="Verification QR" className="h-16 w-16 shrink-0" />
                  <div className="space-y-0.5 text-[10px]">
                    <p className="font-bold tracking-wide text-[#008C83]">SCAN TO VERIFY</p>
                    <p className="font-mono font-bold text-[#101828]">{input.letterId}</p>
                    <p className="text-[#475569]">Official Verification</p>
                    <p className="text-[#475569]">{(input.branding.website || "prolx.cloud").replace(/^https?:\/\//, "")}</p>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <footer className="mt-6 flex items-center justify-between border-t border-[#E4E7EC] pt-3 text-[10px] text-[#475569]">
              <span>{input.branding.default_footer_text}</span>
              <span>Page 1 of 1</span>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}

