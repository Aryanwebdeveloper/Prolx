"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Bot,
  Building2,
  ChevronDown,
  CloudCog,
  Code2,
  Compass,
  CreditCard,
  Database,
  Globe,
  GraduationCap,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Menu,
  MessageSquareQuote,
  Monitor,
  Palette,
  PanelsTopLeft,
  PenTool,
  Plug,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { brand } from "@/lib/brand";
import { useAuthSession } from "./auth-session-context";
import { CurrencySelector } from "./currency-context";

type DropdownKey = "" | "Solutions" | "About Us" | "Portal";

const SOFTWARE_SOLUTIONS = [
  {
    label: "SaaS Development",
    desc: "Multi-tenant platforms, auth & billing",
    href: "/services/saas-development",
    icon: CloudCog,
  },
  {
    label: "Custom Business Software",
    desc: "Tailored internal operations & portals",
    href: "/services/custom-business-software",
    icon: Layers,
  },
  {
    label: "Web Applications",
    desc: "Fast, resilient full-stack web apps",
    href: "/services/web-applications",
    icon: Code2,
  },
  {
    label: "Mobile Applications",
    desc: "Cross-platform iOS & Android builds",
    href: "/services/mobile-applications",
    icon: Smartphone,
  },
  {
    label: "Desktop Applications",
    desc: "Operational counter & back-office apps",
    href: "/services/desktop-applications",
    icon: Monitor,
  },
  {
    label: "ERP and CRM Systems",
    desc: "Unified leads, inventory & invoicing",
    href: "/services/erp-and-crm-systems",
    icon: Database,
  },
  {
    label: "Point of Sale Systems",
    desc: "Retail billing synced with stock",
    href: "/services/point-of-sale-systems",
    icon: CreditCard,
  },
  {
    label: "AI and Business Automation",
    desc: "Automated workflows & smart tooling",
    href: "/services/ai-and-business-automation",
    icon: Bot,
  },
  {
    label: "API Integrations",
    desc: "Connect CRMs, payments & third-party APIs",
    href: "/services/api-integrations",
    icon: Plug,
  },
];

const CREATIVE_SOLUTIONS = [
  {
    label: "UI/UX Design",
    desc: "Wireframes, prototypes & user journeys",
    href: "/services/ui-ux-design",
    icon: PenTool,
  },
  {
    label: "Product Design",
    desc: "End-to-end SaaS & dashboard UX",
    href: "/services/product-design",
    icon: Compass,
  },
  {
    label: "Website Development",
    desc: "High-trust corporate & marketing sites",
    href: "/services/website-development",
    icon: Globe,
  },
  {
    label: "E-commerce Development",
    desc: "Storefronts, carts & order pipelines",
    href: "/services/ecommerce-development",
    icon: ShoppingBag,
  },
  {
    label: "WordPress and Shopify",
    desc: "Custom themes & fast store setups",
    href: "/services/wordpress-and-shopify",
    icon: Store,
  },
  {
    label: "Branding and Graphic Design",
    desc: "Visual identities, logos & collateral",
    href: "/services/branding-and-graphic-design",
    icon: Palette,
  },
  {
    label: "SEO and Digital Marketing",
    desc: "Technical SEO & search visibility",
    href: "/services/seo-and-digital-marketing",
    icon: TrendingUp,
  },
];

const ABOUT_LINKS = [
  {
    label: "About PROLX",
    desc: "Mission, journey & incorporation story",
    href: "/about",
    icon: Building2,
  },
  {
    label: "Team & Leadership",
    desc: "Engineers, designers & company leaders",
    href: "/team",
    icon: Users,
  },
  {
    label: "Corporate Information",
    desc: "SECP registration & CUIN 0364906",
    href: "/corporate",
    icon: ShieldCheck,
  },
  {
    label: "PROLX Academy",
    desc: "Practical software & design training",
    href: "/academy",
    icon: GraduationCap,
  },
  {
    label: "Client Experiences",
    desc: "Published client partnership feedback",
    href: "/testimonials",
    icon: MessageSquareQuote,
  },
];

const PORTAL_LINKS = [
  {
    label: "Client Portal",
    desc: "Invoices, company letters & certificates",
    href: "/sign-in",
    icon: PanelsTopLeft,
  },
  {
    label: "Staff Portal",
    desc: "Attendance, task updates & team hub",
    href: "/sign-in",
    icon: Users,
  },
  {
    label: "Certificate Verification",
    desc: "Verify PROLX-issued credentials",
    href: "/certificates",
    icon: Award,
  },
  {
    label: "Support",
    desc: "Account, billing & technical help",
    href: "/support",
    icon: HelpCircle,
  },
];

export default function ProlxNavbar() {
  const pathname = usePathname();
  const { isAuthenticated } = useAuthSession();
  const [open, setOpen] = useState<DropdownKey>("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSection, setMobileSection] = useState<DropdownKey>("Solutions");
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const closeAll = () => {
    setOpen("");
    setMobileOpen(false);
  };

  useEffect(() => {
    closeAll();
  }, [pathname]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) {
        setOpen("");
        setMobileOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      if (open) {
        const currentTrigger = headerRef.current?.querySelector<HTMLButtonElement>(
          `button[aria-expanded="true"][data-dropdown="${open}"]`
        );
        setOpen("");
        currentTrigger?.focus();
      } else if (mobileOpen) {
        setMobileOpen(false);
        menuButtonRef.current?.focus();
      }
    }
  };

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header
      ref={headerRef}
      onKeyDown={handleKeyDown}
      className="sticky top-0 z-50 border-b border-[#DFE8E7] bg-white/95 backdrop-blur-md"
    >
      <div className="wrap flex min-h-[74px] items-center justify-between gap-4">
        {/* Brand Wordmark */}
        <Link
          href="/"
          aria-label="PROLX LTD home"
          className="flex shrink-0 items-center gap-2.5 rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007068]"
        >
          <img
            src="/brand/prolx.png"
            width={136}
            height={30}
            alt="PROLX LTD"
            className="h-auto w-[112px] sm:w-[132px]"
          />
        </Link>

        {/* Desktop Navigation */}
        <nav
          aria-label="Main navigation"
          className="hidden lg:flex items-center gap-1"
        >
          {/* Solutions Mega Menu Trigger */}
          <div className="relative">
            <button
              type="button"
              data-dropdown="Solutions"
              aria-expanded={open === "Solutions"}
              aria-controls="mega-menu-solutions"
              onClick={() => setOpen(open === "Solutions" ? "" : "Solutions")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                open === "Solutions" || pathname.startsWith("/services")
                  ? "bg-[#EAF5F3] text-[#007068]"
                  : "text-[#101B1D] hover:bg-[#F5F8F8] hover:text-[#007068]"
              }`}
            >
              Solutions
              <ChevronDown
                size={14}
                className={`transition-transform duration-200 ${open === "Solutions" ? "rotate-180" : ""}`}
              />
            </button>
          </div>

          <Link
            href="/portfolio"
            aria-current={isActive("/portfolio") ? "page" : undefined}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive("/portfolio")
                ? "bg-[#EAF5F3] text-[#007068]"
                : "text-[#101B1D] hover:bg-[#F5F8F8] hover:text-[#007068]"
            }`}
          >
            Our Work
          </Link>

          {/* About Us Dropdown Trigger */}
          <div className="relative">
            <button
              type="button"
              data-dropdown="About Us"
              aria-expanded={open === "About Us"}
              aria-controls="dropdown-about"
              onClick={() => setOpen(open === "About Us" ? "" : "About Us")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                open === "About Us" ||
                isActive("/about") ||
                isActive("/team") ||
                isActive("/corporate") ||
                isActive("/academy")
                  ? "bg-[#EAF5F3] text-[#007068]"
                  : "text-[#101B1D] hover:bg-[#F5F8F8] hover:text-[#007068]"
              }`}
            >
              About Us
              <ChevronDown
                size={14}
                className={`transition-transform duration-200 ${open === "About Us" ? "rotate-180" : ""}`}
              />
            </button>

            {open === "About Us" && (
              <div
                id="dropdown-about"
                className="absolute left-0 top-full mt-2 w-[310px] rounded-2xl border border-[#DFE8E7] bg-white p-2.5 shadow-xl shadow-[#101B1D]/10"
              >
                <div className="space-y-1">
                  {ABOUT_LINKS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch={false}
                        onClick={closeAll}
                        className="group flex items-start gap-3 rounded-xl p-2.5 transition-colors hover:bg-[#F5F8F8]"
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EAF5F3] text-[#007068] group-hover:bg-[#007068] group-hover:text-white transition-colors">
                          <Icon size={15} />
                        </span>
                        <span>
                          <span className="block text-sm font-semibold text-[#101B1D] group-hover:text-[#007068]">
                            {item.label}
                          </span>
                          <span className="block text-xs text-[#52696B]">{item.desc}</span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <Link
            href="/blog"
            aria-current={isActive("/blog") ? "page" : undefined}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive("/blog")
                ? "bg-[#EAF5F3] text-[#007068]"
                : "text-[#101B1D] hover:bg-[#F5F8F8] hover:text-[#007068]"
            }`}
          >
            Insights
          </Link>

          <Link
            href="/careers"
            aria-current={isActive("/careers") ? "page" : undefined}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive("/careers")
                ? "bg-[#EAF5F3] text-[#007068]"
                : "text-[#101B1D] hover:bg-[#F5F8F8] hover:text-[#007068]"
            }`}
          >
            Careers
          </Link>

          <Link
            href="/contact"
            aria-current={isActive("/contact") ? "page" : undefined}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive("/contact")
                ? "bg-[#EAF5F3] text-[#007068]"
                : "text-[#101B1D] hover:bg-[#F5F8F8] hover:text-[#007068]"
            }`}
          >
            Contact
          </Link>
        </nav>

        {/* Right-side Actions */}
        <div className="hidden lg:flex items-center gap-2.5">
          {isAuthenticated ? (
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#007068]/30 bg-[#EAF5F3] px-3.5 py-2 text-sm font-semibold text-[#007068] transition-colors hover:bg-[#007068] hover:text-white"
            >
              <LayoutDashboard size={15} aria-hidden="true" />
              My Dashboard
            </Link>
          ) : (
            /* Portal Dropdown */
            <div className="relative">
              <button
                type="button"
                data-dropdown="Portal"
                aria-expanded={open === "Portal"}
                aria-controls="dropdown-portal"
                onClick={() => setOpen(open === "Portal" ? "" : "Portal")}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  open === "Portal"
                    ? "border-[#007068] bg-[#EAF5F3] text-[#007068]"
                    : "border-[#DFE8E7] bg-white text-[#101B1D] hover:border-[#b7cdca] hover:bg-[#F5F8F8]"
                }`}
              >
                <PanelsTopLeft size={15} className="text-[#007068]" />
                Portal
                <ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${open === "Portal" ? "rotate-180" : ""}`}
                />
              </button>

              {open === "Portal" && (
                <div
                  id="dropdown-portal"
                  className="absolute right-0 top-full mt-2 w-[300px] rounded-2xl border border-[#DFE8E7] bg-white p-2.5 shadow-xl shadow-[#101B1D]/10"
                >
                  <div className="space-y-1">
                    {PORTAL_LINKS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.label}
                          href={item.href}
                          prefetch={false}
                          onClick={closeAll}
                          className="group flex items-start gap-3 rounded-xl p-2.5 transition-colors hover:bg-[#F5F8F8]"
                        >
                          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EAF5F3] text-[#007068] group-hover:bg-[#007068] group-hover:text-white transition-colors">
                            <Icon size={15} />
                          </span>
                          <span>
                            <span className="block text-sm font-semibold text-[#101B1D] group-hover:text-[#007068]">
                              {item.label}
                            </span>
                            <span className="block text-xs text-[#52696B]">{item.desc}</span>
                          </span>
                        </Link>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        window.dispatchEvent(new Event("show-pwa-install"));
                        closeAll();
                      }}
                      className="flex w-full items-center justify-between rounded-xl border-t border-[#DFE8E7] px-3 py-2.5 mt-1 text-left text-xs font-semibold text-[#007068] hover:bg-[#EAF5F3]"
                    >
                      <span>Install Mobile App (PWA)</span>
                      <ArrowUpRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <Link
            href="/contact"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#007068] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:bg-[#004C48] hover:-translate-y-0.5"
          >
            Let&apos;s Talk
            <ArrowUpRight size={15} />
          </Link>
        </div>

        {/* Mobile Menu Toggle */}
        <div className="flex lg:hidden items-center gap-2">
          <Link
            href="/contact"
            className="inline-flex items-center gap-1 rounded-lg bg-[#007068] px-3 py-2 text-xs font-semibold text-white"
          >
            Let&apos;s Talk
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
            onClick={() => {
              setMobileOpen(!mobileOpen);
              setOpen("");
            }}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DFE8E7] text-[#101B1D] hover:bg-[#F5F8F8]"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Desktop Solutions Mega Menu Panel */}
      {open === "Solutions" && (
        <div
          id="mega-menu-solutions"
          className="hidden lg:block absolute inset-x-0 top-full border-b border-[#DFE8E7] bg-white shadow-2xl shadow-[#101B1D]/10"
        >
          <div className="wrap py-7">
            <div className="grid grid-cols-12 gap-8">
              {/* Column 1: Software & Technology */}
              <div className="col-span-7">
                <div className="mb-3 flex items-center justify-between border-b border-[#DFE8E7] pb-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#007068]">
                    Software &amp; Technology
                  </span>
                  <span className="text-xs text-[#52696B]">Engineering &amp; Business Systems</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {SOFTWARE_SOLUTIONS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch={false}
                        onClick={closeAll}
                        className="group flex items-start gap-2.5 rounded-xl p-2.5 transition-colors hover:bg-[#F5F8F8]"
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EAF5F3] text-[#007068] group-hover:bg-[#007068] group-hover:text-white transition-colors">
                          <Icon size={15} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold text-[#101B1D] group-hover:text-[#007068] leading-snug">
                            {item.label}
                          </span>
                          <span className="block text-[11px] text-[#52696B] leading-snug mt-0.5">
                            {item.desc}
                          </span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Column 2: Creative & Digital */}
              <div className="col-span-5 border-l border-[#DFE8E7] pl-7">
                <div className="mb-3 flex items-center justify-between border-b border-[#DFE8E7] pb-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#007068]">
                    Creative &amp; Digital
                  </span>
                  <span className="text-xs text-[#52696B]">Design, Web &amp; Growth</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {CREATIVE_SOLUTIONS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch={false}
                        onClick={closeAll}
                        className="group flex items-start gap-2.5 rounded-xl p-2.5 transition-colors hover:bg-[#F5F8F8]"
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F5F8F8] text-[#007068] group-hover:bg-[#007068] group-hover:text-white transition-colors">
                          <Icon size={15} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold text-[#101B1D] group-hover:text-[#007068] leading-snug">
                            {item.label}
                          </span>
                          <span className="block text-[11px] text-[#52696B] leading-snug mt-0.5">
                            {item.desc}
                          </span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="mt-6 flex items-center justify-between rounded-xl border border-[#DFE8E7] bg-[#F5F8F8] px-5 py-3">
              <div className="flex items-center gap-6">
                <Link
                  href="/services"
                  onClick={closeAll}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] hover:underline"
                >
                  Explore All Solutions
                  <ArrowRight size={15} />
                </Link>
                <Link
                  href="/pricing"
                  onClick={closeAll}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#101B1D] hover:text-[#007068]"
                >
                  Pricing &amp; Packages
                </Link>
                <Link
                  href="/book-consultation"
                  onClick={closeAll}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#101B1D] hover:text-[#007068]"
                >
                  Book Free Discovery Call
                </Link>
              </div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-[#52696B]">
                {brand.signature}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          id="mobile-navigation"
          className="lg:hidden border-t border-[#DFE8E7] bg-white max-h-[calc(100dvh-74px)] overflow-y-auto shadow-xl"
        >
          <div className="wrap py-4 space-y-2">
            {/* Solutions Accordion */}
            <div className="rounded-xl border border-[#DFE8E7] overflow-hidden">
              <button
                type="button"
                aria-expanded={mobileSection === "Solutions"}
                onClick={() => setMobileSection(mobileSection === "Solutions" ? "" : "Solutions")}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-[#101B1D] bg-[#F5F8F8]"
              >
                <span>Solutions</span>
                <ChevronDown
                  size={16}
                  className={`transition-transform ${mobileSection === "Solutions" ? "rotate-180" : ""}`}
                />
              </button>
              {mobileSection === "Solutions" && (
                <div className="p-3 space-y-4 bg-white">
                  <div>
                    <p className="px-2 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                      Software &amp; Technology
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                      {SOFTWARE_SOLUTIONS.map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          prefetch={false}
                          onClick={closeAll}
                          className="rounded-lg px-2.5 py-2 text-sm text-[#101B1D] hover:bg-[#EAF5F3] hover:text-[#007068]"
                        >
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="px-2 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
                      Creative &amp; Digital
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                      {CREATIVE_SOLUTIONS.map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          prefetch={false}
                          onClick={closeAll}
                          className="rounded-lg px-2.5 py-2 text-sm text-[#101B1D] hover:bg-[#EAF5F3] hover:text-[#007068]"
                        >
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 border-t border-[#DFE8E7] pt-3 px-2">
                    <Link href="/services" onClick={closeAll} className="text-xs font-semibold text-[#007068]">
                      All Solutions →
                    </Link>
                    <Link href="/pricing" onClick={closeAll} className="text-xs font-semibold text-[#101B1D]">
                      Pricing →
                    </Link>
                    <Link href="/book-consultation" onClick={closeAll} className="text-xs font-semibold text-[#101B1D]">
                      Free Consultation →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Direct Primary Links */}
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/portfolio"
                onClick={closeAll}
                className="rounded-xl border border-[#DFE8E7] px-4 py-3 text-sm font-semibold text-[#101B1D] hover:bg-[#F5F8F8]"
              >
                Our Work
              </Link>
              <Link
                href="/blog"
                onClick={closeAll}
                className="rounded-xl border border-[#DFE8E7] px-4 py-3 text-sm font-semibold text-[#101B1D] hover:bg-[#F5F8F8]"
              >
                Insights
              </Link>
              <Link
                href="/careers"
                onClick={closeAll}
                className="rounded-xl border border-[#DFE8E7] px-4 py-3 text-sm font-semibold text-[#101B1D] hover:bg-[#F5F8F8]"
              >
                Careers
              </Link>
              <Link
                href="/contact"
                onClick={closeAll}
                className="rounded-xl border border-[#DFE8E7] px-4 py-3 text-sm font-semibold text-[#101B1D] hover:bg-[#F5F8F8]"
              >
                Contact
              </Link>
            </div>

            {/* About Us Accordion */}
            <div className="rounded-xl border border-[#DFE8E7] overflow-hidden">
              <button
                type="button"
                aria-expanded={mobileSection === "About Us"}
                onClick={() => setMobileSection(mobileSection === "About Us" ? "" : "About Us")}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-[#101B1D] bg-[#F5F8F8]"
              >
                <span>About Us</span>
                <ChevronDown
                  size={16}
                  className={`transition-transform ${mobileSection === "About Us" ? "rotate-180" : ""}`}
                />
              </button>
              {mobileSection === "About Us" && (
                <div className="p-2 grid grid-cols-1 gap-1 bg-white">
                  {ABOUT_LINKS.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={closeAll}
                      className="rounded-lg px-3 py-2 text-sm text-[#101B1D] hover:bg-[#EAF5F3]"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Portal Accordion / Authenticated My Dashboard */}
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                onClick={closeAll}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#007068]/30 bg-[#EAF5F3] px-4 py-3 text-sm font-semibold text-[#007068] hover:bg-[#007068] hover:text-white"
              >
                <LayoutDashboard size={16} aria-hidden="true" />
                My Dashboard
              </Link>
            ) : (
              <div className="rounded-xl border border-[#DFE8E7] overflow-hidden">
                <button
                  type="button"
                  aria-expanded={mobileSection === "Portal"}
                  onClick={() => setMobileSection(mobileSection === "Portal" ? "" : "Portal")}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-[#101B1D] bg-[#F5F8F8]"
                >
                  <span>Portals &amp; Verification</span>
                  <ChevronDown
                    size={16}
                    className={`transition-transform ${mobileSection === "Portal" ? "rotate-180" : ""}`}
                  />
                </button>
                {mobileSection === "Portal" && (
                  <div className="p-2 grid grid-cols-1 gap-1 bg-white">
                    {PORTAL_LINKS.map((item) => (
                      <Link
                        key={item.label}
                        href={item.href}
                        onClick={closeAll}
                        className="rounded-lg px-3 py-2 text-sm text-[#101B1D] hover:bg-[#EAF5F3]"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 pb-1 flex items-center justify-between">
              <CurrencySelector compact />
              <Link
                href="/book-consultation"
                onClick={closeAll}
                className="text-xs font-semibold text-[#007068]"
              >
                Book Free Call →
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
