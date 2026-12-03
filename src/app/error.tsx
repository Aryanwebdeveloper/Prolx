"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="wrap py-20">
      <div className="mx-auto max-w-xl rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-8 sm:p-10">
        <span className="kicker">Temporary Issue</span>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#101B1D]">
          This page is temporarily unavailable.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#52696B]">
          Try loading the page again, or return to the PROLX homepage.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <button type="button" className="action" onClick={reset}>
            <RefreshCw size={15} />
            Try Again
          </button>
          <Link href="/" className="text-link">
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
