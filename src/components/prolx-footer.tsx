import {brand} from "@/lib/brand";
import Link from "next/link";
import { CurrencySelector } from "./currency-context";
import { publicSettings } from "@/lib/public-settings";
export default async function Footer() {
  const s = await publicSettings();
  return (
    <footer className="vfoot">
      <div className="vw">
        <div>
          <Link href="/">
            <img src="/brand/prolx.png" width="126" height="27" alt="Prolx" />
          </Link>
          <p>{brand.address}</p>
          <a href={"mailto:" + s.email}>{s.email}</a>
          <CurrencySelector compact />
        </div>
        {Object.entries({
          Services: [
            "services",
            "pricing",
            "portfolio",
            "testimonials",
            "book-consultation",
          ],
          About: ["about", "team", "careers", "academy", "blog", "corporate"],
          Help: [
            "contact",
            "support",
            "faqs",
            "certificates",
            "sign-in",
            "privacy",
            "terms",
          ],
        }).map(([label, links]) => (
          <div key={label}>
            <strong>{label}</strong>
            {links.map((x) => (
              <Link href={"/" + x} key={x}>
                {x === "corporate"
                  ? "Company registration"
                  : x === "sign-in"
                    ? "Portal"
                    : x === "blog"
                      ? "Insights"
                      : x.replaceAll("-", " ")}
              </Link>
            ))}
          </div>
        ))}
      </div>
    </footer>
  );
}
