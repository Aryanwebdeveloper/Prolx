import Link from "next/link";
import {
  ArrowUpRight,
  Cloud,
  Code2,
  CreditCard,
  Globe,
  Layers,
  PenTool,
  Server,
  ShoppingBag,
  Smartphone,
  TrendingUp,
  Workflow,
} from "lucide-react";
import type { SolutionDefinition } from "@/lib/solutions-catalog";

function BentoVisual({ bentoKey }: { bentoKey?: SolutionDefinition["bentoKey"] }) {
  switch (bentoKey) {
    case "custom-software":
      return (
        <div className="mt-4 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-3">
          <div className="flex items-center justify-between border-b border-[#DFE8E7] pb-2 text-[10px] font-mono text-[#52696B]">
            <span>ERP · CRM · HRMS · Inventory</span>
            <span className="rounded bg-[#EAF5F3] px-1.5 py-0.5 text-[#007068]">Role Access</span>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {[
              ["Orders", "Queue"],
              ["Invoices", "PDF/DOCX"],
              ["Staff", "Attendance"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-[#DFE8E7] bg-white p-2">
                <span className="block text-[10px] text-[#52696B]">{k}</span>
                <span className="mt-0.5 block font-mono text-[11px] font-semibold text-[#101B1D]">
                  {v}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    case "saas":
      return (
        <div className="mt-4 space-y-1.5 rounded-xl border border-[#DFE8E7] bg-[#101B1D] p-3 text-white">
          <div className="flex items-center justify-between font-mono text-[10px] text-[#7FD3C9]">
            <span>Tenant Isolation</span>
            <span>API · Auth</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
            <div className="rounded bg-white/10 px-2 py-1">Workspaces</div>
            <div className="rounded bg-white/10 px-2 py-1">Billing Hooks</div>
          </div>
        </div>
      );
    case "web-mobile":
      return (
        <div className="mt-4 flex items-end gap-2 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-3">
          <div className="flex-1 rounded-lg border border-[#DFE8E7] bg-white p-2">
            <div className="flex gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FA6B3C]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#007068]" />
            </div>
            <div className="mt-2 h-2 w-3/4 rounded bg-[#EAF5F3]" />
            <div className="mt-1.5 h-2 w-1/2 rounded bg-[#DFE8E7]" />
          </div>
          <div className="w-12 rounded-lg border border-[#007068]/30 bg-white p-1.5 text-center shadow-xs">
            <Smartphone size={14} className="mx-auto text-[#007068]" />
            <span className="mt-1 block text-[8px] font-mono text-[#52696B]">iOS/And</span>
          </div>
        </div>
      );
    case "automation-ai":
      return (
        <div className="mt-4 flex items-center justify-between gap-1.5 rounded-xl border border-[#DFE8E7] bg-[#EAF5F3]/60 p-3 text-[10px] font-medium text-[#101B1D]">
          <span className="rounded-md border border-[#DFE8E7] bg-white px-2 py-1">Trigger</span>
          <span className="h-px flex-1 bg-[#007068]/40" />
          <span className="rounded-md bg-[#007068] px-2 py-1 text-white">Process</span>
          <span className="h-px flex-1 bg-[#007068]/40" />
          <span className="rounded-md border border-[#DFE8E7] bg-white px-2 py-1">Notify</span>
        </div>
      );
    case "ui-ux":
      return (
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-2.5">
          <div className="rounded border border-dashed border-[#9FB5B2] bg-white p-2 text-[9px] font-mono text-[#52696B]">
            Wireframe
            <div className="mt-1.5 h-2 w-full rounded bg-[#DFE8E7]" />
            <div className="mt-1 h-2 w-2/3 rounded bg-[#DFE8E7]" />
          </div>
          <div className="rounded border border-[#007068]/30 bg-white p-2 text-[9px] font-mono text-[#007068]">
            Polished UI
            <div className="mt-1.5 h-2 w-full rounded bg-[#007068]/25" />
            <div className="mt-1 h-2 w-2/3 rounded bg-[#FA6B3C]/50" />
          </div>
        </div>
      );
    case "ecommerce-pos":
      return (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-3 text-[11px]">
          <div>
            <span className="block font-semibold text-[#101B1D]">Catalog &amp; POS</span>
            <span className="text-[10px] text-[#52696B]">Stock-synced checkout</span>
          </div>
          <CreditCard size={18} className="text-[#007068]" />
        </div>
      );
    case "seo-marketing":
      return (
        <div className="mt-4 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-3 text-[10px]">
          <div className="flex items-center gap-1.5 font-mono text-[#007068]">
            <Globe size={12} />
            <span>Schema · Sitemaps · Core Web Vitals</span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-[#DFE8E7]">
            <div className="h-1.5 w-4/5 rounded-full bg-[#007068]" />
          </div>
        </div>
      );
    case "cloud-maintenance":
      return (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] p-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#101B1D]">
            <Server size={14} className="text-[#007068]" />
            App + Database + Backups
          </span>
          <span className="rounded-full bg-[#EAF5F3] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#007068]">
            Managed Care
          </span>
        </div>
      );
    default:
      return null;
  }
}

const BENTO_ICONS = {
  "custom-software": Layers,
  saas: Cloud,
  "web-mobile": Code2,
  "automation-ai": Workflow,
  "ui-ux": PenTool,
  "ecommerce-pos": ShoppingBag,
  "seo-marketing": TrendingUp,
  "cloud-maintenance": Server,
};

export default function SolutionsBento({
  solutions,
}: {
  solutions: SolutionDefinition[];
}) {
  const coreKeys: NonNullable<SolutionDefinition["bentoKey"]>[] = [
    "custom-software",
    "saas",
    "web-mobile",
    "automation-ai",
    "ui-ux",
    "ecommerce-pos",
    "seo-marketing",
    "cloud-maintenance",
  ];

  const coreCards = coreKeys
    .map((key) => solutions.find((s) => s.bentoKey === key))
    .filter((s): s is SolutionDefinition => Boolean(s));

  const extraSolutions = solutions
    .filter((s) => !s.bentoKey)
    .slice(0, 6);

  return (
    <section className="border-b border-[#DFE8E7] bg-white py-8 sm:py-12 lg:py-16">
      <div className="wrap">
        {/* Section Heading */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="kicker">Core Capabilities</span>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#101B1D] sm:text-5xl">
              Everything your business needs to{" "}
              <span className="text-[#007068]">build, operate and grow digitally.</span>
            </h2>
          </div>
          <div className="max-w-md space-y-3">
            <p className="text-sm leading-relaxed text-[#52696B] sm:text-base">
              From your first website to complex enterprise software, we combine strategy,
              design and engineering to deliver technology aligned with your business.
            </p>
            <Link
              href="/services"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
            >
              Explore all solutions
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>

        {/* Asymmetric 8-Card Bento Grid */}
        <div className="mt-7 grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4">
          {coreCards.map((item, idx) => {
            const Icon = item.bentoKey ? BENTO_ICONS[item.bentoKey] : Layers;
            const isWide = idx === 0 || idx === 7;
            return (
              <Link
                key={item.slug}
                href={`/services/${item.slug}`}
                className={`group flex flex-col justify-between rounded-2xl border border-[#DFE8E7] bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#007068] hover:shadow-lg hover:shadow-[#004C48]/8 ${
                  isWide ? "md:col-span-2" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF5F3] text-[#007068] group-hover:bg-[#007068] group-hover:text-white transition-colors">
                      <Icon size={18} />
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52696B] group-hover:text-[#007068]">
                      0{idx + 1}
                      <ArrowUpRight size={13} />
                    </span>
                  </div>

                  <h3 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-[#101B1D] group-hover:text-[#007068] transition-colors">
                    {item.name}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#52696B]">
                    {item.shortDesc}
                  </p>

                  {item.highlights.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {item.highlights.slice(0, isWide ? 6 : 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-[#DFE8E7] bg-[#F5F8F8] px-2 py-0.5 text-[11px] font-medium text-[#52696B]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <BentoVisual bentoKey={item.bentoKey} />
              </Link>
            );
          })}
        </div>

        {/* Supporting Capabilities Strip */}
        {extraSolutions.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DFE8E7] bg-[#F5F8F8] px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#52696B]">
                Also Available:
              </span>
              {extraSolutions.map((s) => (
                <Link
                  key={s.slug}
                  href={`/services/${s.slug}`}
                  className="rounded-lg border border-[#DFE8E7] bg-white px-3 py-1.5 text-xs font-medium text-[#101B1D] hover:border-[#007068] hover:text-[#007068] transition-colors"
                >
                  {s.name}
                </Link>
              ))}
            </div>
            <Link
              href="/services"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#007068] hover:underline"
            >
              View full capability directory
              <ArrowUpRight size={14} />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

