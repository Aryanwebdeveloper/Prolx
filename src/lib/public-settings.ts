import { cache } from "react";
import { getCachedPublicSiteSettings } from "./public-data-cache";
import { brand, externalUrl } from "./brand";

export const publicSettings = cache(async () => {
  const data = await getCachedPublicSiteSettings();
  const rawEmail =
    typeof data.contact_email === "string" ? data.contact_email.trim() : "";
  const isValidPublicEmail =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) &&
    rawEmail !== "contact@prolx.com" &&
    !rawEmail.endsWith(".coud") &&
    !rawEmail.endsWith("prolx.digital");

  const email = isValidPublicEmail ? rawEmail : brand.email;

  const rawPhone =
    typeof data.contact_phone === "string" ? data.contact_phone.trim() : "";
  const phone =
    rawPhone &&
    rawPhone.replace(/\D/g, "") !== "03300356046" &&
    !rawPhone.includes("555")
      ? rawPhone
      : brand.whatsappNumber;

  const rawWhatsapp =
    typeof data.whatsapp_url === "string" ? data.whatsapp_url.trim() : "";
  const whatsappUrl = externalUrl(rawWhatsapp) || brand.whatsappUrl;

  const address = brand.address;

  const socials = [
    "linkedin",
    "github",
    "instagram",
    "facebook",
    "twitter",
  ].flatMap((name) => {
    const href = externalUrl(data[name + "_url"]);
    return href ? [{ name, href }] : [];
  });

  return { email, phone, whatsappUrl, address, socials };
});
