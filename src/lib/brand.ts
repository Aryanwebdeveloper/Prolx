import type { Metadata } from "next";
import { office } from "@/components/prolx-v5/location";

export const brand = {
  name: "Prolx",
  shortName: "PROLX",
  legal: "PROLX (SMC-PRIVATE) LIMITED",
  cuin: "0364906",
  incorporationDate: "November 5, 2026",
  registrationAuthority:
    "Securities and Exchange Commission of Pakistan (SECP)",
  legalFramework: "Companies Act, 2017",
  signature: "TECHNOLOGY | PRODUCTS | SOLUTIONS",
  origin: "https://prolx.cloud",
  academy: "/academy",
  email:
    process.env.NEXT_PUBLIC_CONTACT_EMAIL ||
    process.env.PUBLIC_CONTACT_EMAIL ||
    "hello@prolx.cloud",
  whatsappNumber: "+92 330 0356046",
  whatsappUrl: "https://wa.me/923300356046",
  location: office,
  address: office,
  registry: "https://leap.secp.gov.pk/#/verify-company-info/0364906",
};

export function pageMeta(
  path: string,
  title: string,
  description: string,
  image = "/brand/social.png",
  alt = "Prolx",
): Metadata {
  const fullTitle = title === brand.name ? title : `${title} | ${brand.name}`;
  return {
    title: fullTitle,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      title: fullTitle,
      description,
      url: path,
      siteName: brand.name,
      images: [{ url: image, alt }],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [{ url: image, alt }],
    },
  };
}

export function serviceSlug(service: {
  name: string;
  id?: string;
  slug?: string;
}) {
  if (service.slug) return service.slug;
  return (
    service.name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") ||
    service.id ||
    "solution"
  );
}

export function externalUrl(value?: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}
