import { publicSettings } from "@/lib/public-settings";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { brand } from "@/lib/brand";

export default async function FooterContact() {
  const { email, phone, whatsappUrl, address, socials } =
    await publicSettings();

  return (
    <div className="mt-4 space-y-2.5 text-sm text-[#52696B]">
      <div className="flex items-start gap-2.5">
        <MapPin size={15} className="mt-0.5 shrink-0 text-[#007068]" />
        <span>
          {address}{" "}
          <a className="block text-link" href="/corporate">
            Registered with SECP, Pakistan
          </a>
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <Mail size={15} className="shrink-0 text-[#007068]" />
        <a
          href={`mailto:${email}`}
          className="hover:text-[#007068] transition-colors"
        >
          {email}
        </a>
      </div>
      {phone && (
        <div className="flex items-center gap-2.5">
          <Phone size={15} className="shrink-0 text-[#007068]" />
          <a
            href={`tel:${phone.replace(/[^+\d]/g, "")}`}
            className="hover:text-[#007068] transition-colors"
          >
            {phone}
          </a>
        </div>
      )}
      <div className="flex items-center gap-2.5">
        <MessageCircle size={15} className="shrink-0 text-[#007068]" />
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-[#007068] hover:underline"
        >
          Chat on WhatsApp
        </a>
      </div>
      {socials.length > 0 && (
        <div className="flex flex-wrap gap-3 pt-2">
          {socials.map((s) => (
            <a
              key={s.name}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md border border-[#DFE8E7] bg-white px-2.5 py-1 text-xs font-medium capitalize text-[#101B1D] hover:border-[#007068] hover:text-[#007068] transition-colors"
            >
              {s.name}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
