import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { people } from "@/lib/public-directory";
import { Team } from "@/components/prolx-v5/Team";
import ProlxNavbar from "@/components/prolx-navbar";
import ProlxFooter from "@/components/prolx-footer";
import { JsonLd } from "@/components/brand-layout";
import { brand, pageMeta } from "@/lib/brand";

export async function generateMetadata() {
  const { error } = await people();
  return {
    ...pageMeta(
      "/team",
      "Leadership & Team",
      "Meet the leadership, software engineers, product designers, and specialists behind PROLX (SMC-PRIVATE) LIMITED.",
    ),
    ...(error ? { robots: { index: false } } : {}),
  };
}

export default async function TeamPage() {
  const { data, error } = await people();
  const members = (data || []).map((m, idx) => ({
    id: `team-${idx}-${m.full_name}`,
    full_name: m.full_name,
    photo_url: m.photo_url,
    is_active: true,
    is_visible: true,
    publication_status: "published",
  }));

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <ProlxNavbar />
      <main id="main">
        <JsonLd
          value={{
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: brand.origin },
              { "@type": "ListItem", position: 2, name: "Meet our team." },
            ],
          }}
        />
        <Team members={members} failed={Boolean(error)} />

        <div className="wrap pb-16">
          <section className="flex flex-col gap-4 rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-7 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="kicker">Grow With Us</span>
              <h2 className="mt-1 text-2xl font-semibold text-[#101B1D]">
                Interested in joining the PROLX team?
              </h2>
              <p className="mt-1 text-sm text-[#52696B]">
                Explore open positions, internships, and practical training
                tracks.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/careers" className="action">
                Explore Careers
                <ArrowRight size={15} />
              </Link>
              <Link href="/academy" className="action secondary">
                PROLX Academy
              </Link>
            </div>
          </section>
        </div>
      </main>
      <ProlxFooter />
    </>
  );
}
