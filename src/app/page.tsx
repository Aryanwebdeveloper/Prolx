import HomeContent from "@/components/prolx-v5/Home";
import ProlxNavbar from "@/components/prolx-navbar";
import ProlxFooter from "@/components/prolx-footer";
import { JsonLd } from "@/components/brand-layout";
import { brand, pageMeta } from "@/lib/brand";
import { publicSettings } from "@/lib/public-settings";
import { articles, people } from "@/lib/public-directory";
import { founderReview, publicProjects } from "@/lib/public-content";

export const metadata = pageMeta(
  "/",
  "Websites and software for your business",
  "Custom software, ecommerce and transport management for teams in Pakistan and abroad.",
);

export default async function Home() {
  const [contact, postsRes, peopleRes, projectsRes] = await Promise.all([
    publicSettings(),
    articles(),
    people(),
    publicProjects(),
  ]);

  const rawMembers = peopleRes.data || [];
  const featuredMembers = rawMembers.filter((m) => m.feature_on_homepage);
  const homeMembers = (featuredMembers.length > 0 ? featuredMembers : rawMembers).map(
    (m, idx) => ({
      id: `member-${idx}-${m.full_name}`,
      full_name: m.full_name,
      photo_url: m.photo_url,
      is_active: true,
      is_visible: true,
      publication_status: "published",
    })
  );

  const projects = projectsRes.data || [];
  const bakery = projects.find(
    (p) =>
      p.slug?.includes("bake") || p.name?.toLowerCase().includes("bake bazaar")
  );
  const spectrum = projects.find(
    (p) =>
      p.slug?.includes("spectrum") ||
      p.name?.toLowerCase().includes("spectrum")
  );
  const bakeryHref = bakery?.slug
    ? `/portfolio/${bakery.slug}`
    : "/portfolio/bake-bazaar-mart";
  const spectrumHref = spectrum?.slug
    ? `/portfolio/${spectrum.slug}`
    : "/portfolio/spectrum-marketers";

  const publishedPosts = (postsRes.data || []).slice(0, 2).map((p) => ({
    slug: p.slug,
    title: p.title,
  }));

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <ProlxNavbar />
      <HomeContent
        members={homeMembers}
        bakeryHref={bakeryHref}
        spectrumHref={spectrumHref}
        posts={publishedPosts}
        contact={{ email: contact.email, whatsappUrl: contact.whatsappUrl }}
        showReview={founderReview.approval !== "hidden"}
        review={founderReview}
      />
      <ProlxFooter />
      <JsonLd
        value={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": `${brand.origin}/#company`,
              name: brand.legal,
              alternateName: brand.name,
              url: brand.origin,
              logo: `${brand.origin}/brand/prolx.png`,
              email: brand.email,
              foundingDate: "2026-11-05",
              address: {
                "@type": "PostalAddress",
                streetAddress: "IT Park",
                addressLocality: "Havelian, Abbottabad",
                addressCountry: "PK",
              },
            },
            {
              "@type": "WebSite",
              name: brand.name,
              url: brand.origin,
            },
          ],
        }}
      />
    </>
  );
}
