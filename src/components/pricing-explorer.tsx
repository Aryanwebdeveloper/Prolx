"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Check, CreditCard, FileText, Lock, Sparkles } from "lucide-react";
import { CurrencySelector, useCurrency } from "./currency-context";
import { CURRENCY_META, formatPlanPrice } from "@/lib/region";

export interface PricingPlanRow {
  id: string;
  name: string;
  price_usd?: string | null;
  price_pkr?: string | null;
  description?: string | null;
  features?: string | string[] | null;
  is_recommended?: boolean;
  cta_text?: string | null;
}

export default function PricingExplorer({ plans }: { plans: PricingPlanRow[] }) {
  const { currency, countryName, source } = useCurrency();
  const meta = CURRENCY_META[currency];

  const normalized = plans.map((p) => {
    const items = Array.isArray(p.features)
      ? p.features
      : String(p.features || "")
          .split("\n")
          .map((f) => f.trim())
          .filter(Boolean);
    const price = formatPlanPrice(p, currency);
    return { ...p, items, price };
  });

  const allFeatures = Array.from(new Set(normalized.flatMap((p) => p.items)));

  return (
    <div className="space-y-12">
      {/* Currency & Region Banner */}
      <div className="flex flex-col gap-4 rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
            Regional Pricing Display
          </span>
          <p className="mt-1 text-sm text-[#101B1D]">
            Showing <strong>{meta.label}</strong>{" "}
            <span className="text-[#52696B]">
              ({source === "header" ? `Detected region: ${countryName}` : `Selected: ${meta.regionLabel}`})
            </span>
          </p>
          {(currency === "EUR" || currency === "GBP") && (
            <p className="mt-1 text-xs text-[#52696B]">
              EUR and GBP figures are approximate estimates derived from our published USD package
              rates. Final contractual quotes are issued after requirements review.
            </p>
          )}
        </div>
        <CurrencySelector />
      </div>

      {/* Package Cards */}
      {normalized.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
          {normalized.map((plan) => (
            <article
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 transition-all ${
                plan.is_recommended
                  ? "border-[#007068] bg-gradient-to-b from-[#EAF5F3]/70 to-white shadow-xl shadow-[#004C48]/10"
                  : "border-[#DFE8E7] bg-white shadow-xs hover:border-[#9dc0bc]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 min-h-[24px]">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#52696B]">
                    Package
                  </span>
                  {plan.is_recommended && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#007068] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                      <Sparkles size={10} />
                      Recommended
                    </span>
                  )}
                </div>

                <h2 className="mt-3 text-xl font-semibold text-[#101B1D]">
                  {plan.name}
                </h2>
                {plan.description && (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#52696B]">
                    {plan.description}
                  </p>
                )}

                <div className="mt-5 border-y border-[#DFE8E7] py-4">
                  <div className="text-2xl font-bold tabular-nums tracking-tight text-[#101B1D]">
                    {plan.price.display}
                  </div>
                  <span className="mt-0.5 block text-[11px] text-[#52696B]">
                    {plan.price.isEstimate
                      ? plan.price.note
                      : currency === "PKR"
                        ? "Approved PKR package rate"
                        : "Approved USD package rate"}
                  </span>
                </div>

                <ul className="mt-5 space-y-2.5">
                  {plan.items.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2 text-xs leading-relaxed text-[#101B1D]"
                    >
                      <Check size={14} className="mt-0.5 shrink-0 text-[#007068]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7 pt-4">
                <Link
                  href={"/contact?plan="+encodeURIComponent(plan.name)}
                  className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                    plan.is_recommended
                      ? "bg-[#007068] text-white hover:bg-[#004C48]"
                      : "border border-[#DFE8E7] bg-[#F5F8F8] text-[#101B1D] hover:border-[#007068] hover:text-[#007068]"
                  }`}
                >
                  {plan.cta_text || "Request Proposal"}
                  <ArrowRight size={14} />
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="notice">
          <p>Package pricing is being updated. Contact our team for a tailored project quote.</p>
          <Link href="/contact" className="action">
            Request a Custom Quote
          </Link>
        </div>
      )}

      {/* Feature Comparison Matrix */}
      {normalized.length > 1 && allFeatures.length > 0 && (
        <details className="compare">
          <summary>Compare all included package features</summary>
          <div>
            <table>
              <thead>
                <tr>
                  <th scope="col">Deliverable / Feature</th>
                  {normalized.map((p) => (
                    <th scope="col" key={p.id}>
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {allFeatures.map((feat) => (
                  <tr key={feat}>
                    <th scope="row" className="font-medium text-[#101B1D]">
                      {feat}
                    </th>
                    {normalized.map((p) => (
                      <td key={p.id}>
                        {p.items.includes(feat) ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#007068]">
                            <Check size={14} /> Included
                          </span>
                        ) : (
                          <span className="text-[#9FB5B7]">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {/* Payment & Customer Confidence Section */}
      <section className="grid grid-cols-1 gap-6 rounded-3xl border border-[#DFE8E7] bg-[#101B1D] p-7 sm:p-10 text-white lg:grid-cols-12">
        <div className="lg:col-span-7">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#7FD3C9]">
            Commercial Transparency &amp; Billing
          </span>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
            How proposals, milestones, and invoices work.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#C6D5D7]">
            Custom business software, SaaS platforms, and multi-system integrations receive
            individual written proposals with clearly defined scope, timelines, and agreed
            milestone payments. Initial consultations are free—no card or deposit is required
            to discuss your project.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#101B1D] hover:bg-[#EAF5F3]"
            >
              Request Custom Proposal
              <ArrowRight size={15} />
            </Link>
            <Link
              href="/book-consultation"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/15"
            >
              Book Free Discovery Call
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-5">
          {[
            {
              icon: FileText,
              title: "Client Portal Invoices",
              desc: "Approved clients view itemized invoices, balances, and PDF receipts inside the Client Portal.",
              href: "/sign-in",
              linkLabel: "Open Client Portal",
            },
            {
              icon: CreditCard,
              title: "Agreed Payment Terms",
              desc: "Payment instructions are issued directly on official PROLX invoices per project agreement.",
              href: "/terms",
              linkLabel: "View Payment Terms",
            },
            {
              icon: Lock,
              title: "No Hidden Markup",
              desc: "Regional currency display never inflates pricing based on device or location.",
              href: "/support",
              linkLabel: "Billing Support",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex flex-col justify-between rounded-xl border border-white/10 bg-white/5 p-4"
              >
                <div>
                  <Icon size={17} className="text-[#7FD3C9]" />
                  <h3 className="mt-2 text-sm font-semibold text-white">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#B6C8CA]">{item.desc}</p>
                </div>
                <Link
                  href={item.href}
                  className="mt-3 inline-block text-xs font-semibold text-[#7FD3C9] hover:underline"
                >
                  {item.linkLabel} →
                </Link>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

