"use client";

import { useState } from "react";
import {
  Briefcase,
  CalendarClock,
  DollarSign,
  FolderKanban,
  Globe,
  Layers,
  Mail,
  MessageSquareQuote,
  Newspaper,
  Settings,
  UserCheck,
  Users,
} from "lucide-react";
import BlogManagerPanel from "@/components/admin/blog-manager-panel";
import CareersManagerPanel from "@/components/admin/careers-manager-panel";
import ConsultationsPanel from "@/components/admin/consultations-panel";
import ContactSubmissionsPanel from "@/components/admin/contact-submissions-panel";
import PortfolioManagerPanel from "@/components/admin/portfolio-manager-panel";
import PricingManagerPanel from "@/components/admin/pricing-manager-panel";
import ServicesManagerPanel from "@/components/admin/services-manager-panel";
import SettingsPanel from "@/components/admin/settings-panel";
import TestimonialsManagerPanel from "@/components/admin/testimonials-manager-panel";
import { cn } from "@/lib/utils";

type CmsTab =
  | "services"
  | "portfolio"
  | "blog"
  | "testimonials"
  | "pricing"
  | "contacts"
  | "consultations"
  | "careers"
  | "settings";

const TABS: { id: CmsTab; label: string; icon: typeof Globe }[] = [
  { id: "services", label: "Services", icon: Layers },
  { id: "portfolio", label: "Portfolio & Cases", icon: FolderKanban },
  { id: "blog", label: "Blog", icon: Newspaper },
  { id: "testimonials", label: "Testimonials", icon: MessageSquareQuote },
  { id: "pricing", label: "Pricing", icon: DollarSign },
  { id: "contacts", label: "Inquiries", icon: Mail },
  { id: "consultations", label: "Consultations", icon: CalendarClock },
  { id: "careers", label: "Careers", icon: Briefcase },
  { id: "settings", label: "Site Settings", icon: Settings },
];

export function CmsHub({ initialTab = "services" }: { initialTab?: CmsTab }) {
  const [tab, setTab] = useState<CmsTab>(initialTab);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 rounded-xl border bg-card p-1.5 shadow-sm">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
                active
                  ? "bg-[#008C83] text-white shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon size={13} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "services" && <ServicesManagerPanel />}
      {tab === "portfolio" && <PortfolioManagerPanel />}
      {tab === "blog" && <BlogManagerPanel />}
      {tab === "testimonials" && <TestimonialsManagerPanel />}
      {tab === "pricing" && <PricingManagerPanel />}
      {tab === "contacts" && <ContactSubmissionsPanel />}
      {tab === "consultations" && <ConsultationsPanel />}
      {tab === "careers" && <CareersManagerPanel />}
      {tab === "settings" && <SettingsPanel />}
    </div>
  );
}

