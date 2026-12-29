import { PublicIntro } from "./PublicIntro";
type Service = { href: string; title: string; summary: string };
export function ServiceIndex({ services }: { services: Service[] }) {
  return (
    <PublicIntro label="Services" title="What do you need?">
      <div className="px5-services">
        {services.map((s) => (
          <a href={s.href} key={s.href}>
            <h3>
              {s.title} <span>→</span>
            </h3>
            <p>{s.summary}</p>
          </a>
        ))}
      </div>
      <a className="btn" href="/contact">
        Help me choose
      </a>
    </PublicIntro>
  );
}
