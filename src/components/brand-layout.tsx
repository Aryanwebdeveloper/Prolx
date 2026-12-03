import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import ProlxNavbar from "./prolx-navbar";
import ProlxFooter from "./prolx-footer";

export function Action({ href, children, secondary = false }: { href: string; children: React.ReactNode; secondary?: boolean }) {
  return <Link className={secondary ? "action secondary" : "action"} href={href}>{children}<ArrowUpRight size={17} aria-hidden /></Link>;
}
export function Heading({ label, title, intro }: { label?: string; title: string; intro?: string }) {
  return <header className="section-heading">{label && <span className="kicker">{label}</span>}<h2>{title}</h2>{intro && <p>{intro}</p>}</header>;
}
export function PublicPage({ title, intro, section, children }: { title: string; intro?: string; section: string; children: React.ReactNode }) {
  return <><a className="skip-link" href="#main">Skip to content</a><ProlxNavbar/><main id="main"><header className="page-head"><div className="wrap"><nav aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={13}/>{section}</nav><h1>{title}</h1>{intro && <p>{intro}</p>}</div></header><div className="wrap page-content">{children}</div></main><ProlxFooter/></>;
}
export function JsonLd({ value }: { value: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(value).replace(/</g, "\\u003c") }} />;
}
