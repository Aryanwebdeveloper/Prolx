import Link from "next/link";
import { ArrowRight, Layers3 } from "lucide-react";
import type { Project } from "@/lib/public-content";

export function More({ href, children }: { href: string; children: React.ReactNode }) { return <Link className="text-link" href={href}>{children}<ArrowRight size={16}/></Link>; }
export function ProjectFeature({project}: {project: Project}) {
  return <article className="feature-work"><Link aria-label={`View ${project.name}`} href={`/portfolio/${project.slug}`}>{project.featured_image_url ? <img loading="lazy" src={project.featured_image_url} alt={project.name} /> : <span className="work-placeholder"><Layers3 size={48}/></span>}</Link><div><span className="tag">{project.category}</span><h3>{project.name}</h3><p>{project.summary}</p><div className="tag-list">{project.tech_stack?.split(",").filter(Boolean).map(t=><span key={t}>{t.trim()}</span>)}</div><More href={`/portfolio/${project.slug}`}>Explore project</More></div></article>;
}
export function CollectionNotice({ error, empty, href }: { error: boolean; empty: string; href: string }) {
  return <div className="notice" role="status"><p>{error ? "This collection is temporarily unavailable." : empty}</p>{error ? <a className="text-link" href={href}>Try again <ArrowRight size={16}/></a> : <More href="/contact">Talk to our team</More>}</div>;
}

