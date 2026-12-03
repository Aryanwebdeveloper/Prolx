"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ExternalLink,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { brand } from "@/lib/brand";

export const OFFICIAL_ANNOUNCEMENT_IMG = "/PROLX Official Incorporation Announcement(1).webp";

export function IncorporationCertificateModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!open) {
      setZoom(1);
      setExpanded(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="incorporation-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#101B1D]/75 p-3 sm:p-5 backdrop-blur-xs"
    >
      <div
        className={`flex flex-col rounded-2xl border border-[#D4E8E1] bg-white shadow-2xl transition-all ${
          expanded ? "h-[94dvh] w-full max-w-6xl" : "max-h-[92dvh] w-full max-w-3xl"
        }`}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4E8E1] px-5 py-3.5">
          <div>
            <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
              Official Incorporation Announcement &amp; SECP Certificate
            </span>
            <h3 id="incorporation-modal-title" className="text-sm sm:text-base font-semibold text-[#101B1D]">
              {brand.legal} · CUIN {brand.cuin}
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))))}
              disabled={zoom <= 1}
              aria-label="Zoom out"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4E8E1] text-[#101B1D] hover:bg-[#F2FAF7] disabled:opacity-40"
            >
              <ZoomOut size={15} />
            </button>
            <span className="min-w-[46px] text-center font-mono text-xs font-semibold text-[#52696B]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.35).toFixed(2))))}
              disabled={zoom >= 2.4}
              aria-label="Zoom in"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4E8E1] text-[#101B1D] hover:bg-[#F2FAF7] disabled:opacity-40"
            >
              <ZoomIn size={15} />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                onClick={() => setZoom(1)}
                aria-label="Reset zoom"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4E8E1] text-[#101B1D] hover:bg-[#F2FAF7]"
              >
                <RotateCcw size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-label={expanded ? "Restore modal size" : "Expand full preview"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4E8E1] text-[#101B1D] hover:bg-[#F2FAF7]"
            >
              {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
            <button
              type="button"
              aria-label="Close certificate preview"
              onClick={onClose}
              className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#52696B] hover:bg-[#F2FAF7] hover:text-[#101B1D]"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Zoomable Scroll Viewport */}
        <div className="flex-1 overflow-auto bg-[#F5F8F8] p-4 sm:p-6">
          <div className="mx-auto flex justify-center">
            <div
              className="overflow-hidden rounded-xl border border-[#D4E8E1] bg-white shadow-md transition-transform duration-200 origin-top"
              style={{
                width: `${zoom * 100}%`,
                maxWidth: zoom === 1 ? "640px" : "none",
              }}
            >
              <Image
                src={OFFICIAL_ANNOUNCEMENT_IMG}
                alt="PROLX Official Incorporation Announcement containing the SECP Certificate of Incorporation for PROLX (SMC-PRIVATE) LIMITED, CUIN 0364906"
                width={1254}
                height={1254}
                quality={90}
                sizes="(max-width: 768px) 95vw, 900px"
                className="h-auto w-full block"
              />
            </div>
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D4E8E1] bg-white px-5 py-3.5 rounded-b-2xl">
          <p className="text-[11px] text-[#52696B]">
            Official incorporation announcement containing the SECP Certificate of Incorporation
            (CUIN {brand.cuin}).
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={brand.registry}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#007068] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004C48]"
            >
              <ShieldCheck size={14} />
              Verify Registration
              <ExternalLink size={12} />
            </a>
            <Link
              href="/corporate"
              onClick={onClose}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#007068] hover:underline"
            >
              Complete Corporate Info
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CorporateCertificateCard() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="rounded-2xl border border-[#D4E8E1] bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D4E8E1]">
          <div>
            <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
              Official Incorporation Announcement
            </span>
            <h3 className="text-sm font-semibold text-[#101B1D]">
              Certificate of Incorporation Preview
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4E8E1] bg-[#F2FAF7] px-3 py-1.5 text-xs font-semibold text-[#007068] hover:bg-[#007068] hover:text-white transition-colors"
          >
            <ZoomIn size={13} />
            Expand &amp; Zoom
          </button>
        </div>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open full-size PROLX Official Incorporation Announcement preview"
          className="group relative mt-4 block w-full overflow-hidden rounded-xl border border-[#DFE8E7] bg-[#F5F8F8]"
        >
          <Image
            src={OFFICIAL_ANNOUNCEMENT_IMG}
            alt="PROLX Official Incorporation Announcement containing SECP Certificate of Incorporation"
            width={1254}
            height={1254}
            loading="lazy"
            sizes="(max-width: 1024px) 92vw, 480px"
            className="h-auto w-full object-contain transition-transform duration-300 group-hover:scale-[1.015]"
          />
        </button>
      </div>

      <IncorporationCertificateModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

