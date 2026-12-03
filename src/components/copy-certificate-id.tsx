"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

export default function CopyCertificateId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy certificate ID ${id}`}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE8E7] bg-white px-2.5 py-1 font-mono text-xs font-semibold text-[#101B1D] hover:border-[#007068] hover:text-[#007068] transition-colors"
    >
      {copied ? <Check size={13} className="text-[#007068]" /> : <Copy size={13} />}
      {copied ? "Copied" : "Copy ID"}
    </button>
  );
}

