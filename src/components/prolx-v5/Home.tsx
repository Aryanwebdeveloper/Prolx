import "./style.css";
import { office } from "./location";
import { People, type Member } from "./People";

export default function HomeContent({
  members,
  bakeryHref,
  spectrumHref = "/portfolio/spectrum-marketers",
  posts = [],
  contact = { email: "hello@prolx.cloud", whatsappUrl: "https://wa.me/923300356046" },
  showReview = true,
  review,
}: {
  members: Member[];
  bakeryHref: string;
  spectrumHref?: string;
  posts?: Array<{ slug: string; title: string }>;
  contact?: { email: string; whatsappUrl: string };
  showReview?: boolean;
  review?: { quote: string; excerpt: string; url: string };
}) {
  return (
    <div className="px5">
      <main id="main">
        <section className="hero">
          <div className="wrap split">
            <div className="intro">
              <span className="tag">
                <i></i> Software studio · Pakistan
              </span>
              <h1>
                Websites &amp; software
                <br />
                for <em>your business.</em>
              </h1>
              <p>
                We build online stores, customer portals and tools that keep
                your team’s daily work in one place.
              </p>
              <div className="actions">
                <a className="btn" href="/contact">
                  Start a project{" "}
                  <b>
                    <svg
                      className="out5"
                      viewBox="0 0 20 20"
                      aria-hidden="true"
                    >
                      <path
                        d="M4 16 16 4M5 4h11v11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                      />
                    </svg>
                  </b>
                </a>
                <a className="link" href="#work">
                  See our work ↓
                </a>
              </div>
            </div>
            <div className="art" aria-hidden="true">
              <img
                src="/prolx-v5/ring.webp"
                alt=""
                width="1250"
                height="1150"
              />
            </div>
          </div>
        </section>
        <div className="trust">
          <div className="wrap">
            <span>
              <svg viewBox="0 0 24 24">
                <path d="M20 10Q20 15 12 22Q4 15 4 10A8 8 0 1 1 20 10Z" />
                <circle cx="12" cy="10" r="2.6" />
              </svg>
              {office}
            </span>
            <a href="/corporate#certificate">
              <svg viewBox="0 0 24 24">
                <path d="M12 2L21 6V11Q21 18 12 22Q3 18 3 11V6ZM8 12L11 15L16 9" />
              </svg>
              SECP registered{" "}
              <u>
                View certificate{" "}
                <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M4 16 16 4M5 4h11v11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                </svg>
              </u>
            </a>
          </div>
        </div>
        <section id="work" className="wrap block5">
          <div className="row">
            <h2>
              Selected work<span>.</span>
            </h2>
            <a href="/portfolio">
              All projects{" "}
              <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M4 16 16 4M5 4h11v11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
              </svg>
            </a>
          </div>
          <div className="work">
            <a className="tile" href="/portfolio/mitms">
              <div className="visual road">
                <small>
                  MITMS <span> / </span> FRANCE
                </small>
                <svg viewBox="0 0 580 310" aria-hidden="true">
                  <defs>
                    <pattern
                      id="mesh5"
                      width="28"
                      height="28"
                      patternUnits="userSpaceOnUse"
                    >
                      <circle
                        cx="2"
                        cy="2"
                        r="1"
                        fill="#84c4c0"
                        opacity=".35"
                      />
                    </pattern>
                  </defs>
                  <rect width="580" height="310" fill="url(#mesh5)" />
                  <g fill="none" stroke="#a5d5ce" opacity=".19">
                    <path d="M-50 263L169 44L270 145L483 -68M125 340L371 94L605 328M10 133L259 382M202 -20L547 325M327 341L582 86M-30 89L570 89M90 254L590 254M-50 202L590 202M118 -12L118 352M426 -12L426 330" />
                  </g>
                  <path
                    d="M-15 267H62L169 160H282L346 96H464L592 -32"
                    stroke="#54e3c3"
                    strokeWidth="4"
                    fill="none"
                  />
                  <g fill="#123f42" stroke="#a7ffe5" strokeWidth="5">
                    <circle cx="118" cy="211" r="8" />
                    <circle cx="426" cy="96" r="8" />
                  </g>
                  <g fill="white" fontSize="17">
                    <text x="84" y="249">
                      Dispatch
                    </text>
                    <text x="395" y="73">
                      Delivery
                    </text>
                  </g>
                  <g transform="translate(226 160)">
                    <circle r="30" fill="#aeffe9" />
                    <path
                      d="M-16 -10H4V7H-16ZM4 -5H11L17 2V7H4Z"
                      stroke="#0c393a"
                      fill="none"
                      strokeWidth="2.4"
                    />
                    <circle cx="-9" cy="8" r="4" fill="#0c393a" />
                    <circle cx="11" cy="8" r="4" fill="#0c393a" />
                  </g>
                </svg>
              </div>
              <h3>
                MITMS{" "}
                <span>
                  <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M4 16 16 4M5 4h11v11"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                  </svg>
                </span>
              </h3>
              <p>From dispatch to proof of delivery.</p>
            </a>
            <a className="tile" href={bakeryHref}>
              <div className="visual bake">
                <img
                  src="/prolx-v5/bakery.webp"
                  alt="Bake Bazaar Mart storefront and checkout"
                  loading="lazy"
                />
              </div>
              <h3>
                Bake Bazaar Mart{" "}
                <span>
                  <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M4 16 16 4M5 4h11v11"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                  </svg>
                </span>
              </h3>
              <p>A bakery store built for mobile shopping.</p>
            </a>
          </div>
          <a className="spectrum" href={spectrumHref}>
            <strong>Spectrum Marketers</strong>
            <span>Orders and inventory for a beauty distributor</span>
            <b>
              <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M4 16 16 4M5 4h11v11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
              </svg>
            </b>
          </a>
        </section>
        <section id="services" className="wrap duo block5">
          <div>
            <h2>
              What we build<span>.</span>
            </h2>
            <a className="link" href="/services">
              All services{" "}
              <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M4 16 16 4M5 4h11v11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
              </svg>
            </a>
          </div>
          <div className="list">
            <a href="/services/website-development">
              Business websites{" "}
              <b>
                <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M4 16 16 4M5 4h11v11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                </svg>
              </b>
            </a>
            <a href="/services/ecommerce-development">
              Online stores{" "}
              <b>
                <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M4 16 16 4M5 4h11v11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                </svg>
              </b>
            </a>
            <a href="/services/custom-business-software">
              Custom business software{" "}
              <b>
                <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M4 16 16 4M5 4h11v11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                </svg>
              </b>
            </a>
            <a href="/services/saas-development">
              SaaS products{" "}
              <b>
                <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M4 16 16 4M5 4h11v11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                </svg>
              </b>
            </a>
          </div>
        </section>
        {showReview && (
          <section className="quote">
            <div className="wrap duo">
              <div>
                <span className="tag">Client feedback</span>
                <p>On working with Aryan Waheed</p>
                <a
                  className="link"
                  href={
                    review?.url ||
                    "https://www.fiverr.com/aryan_webexpert/develop-a-full-stack-web-application-saas-business-using-next-js-react-supabase"
                  }
                >
                  Aryan’s Fiverr gig{" "}
                  <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M4 16 16 4M5 4h11v11"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                  </svg>
                </a>
              </div>
              <div>
                <blockquote>
                  “{review?.excerpt || "What I particularly appreciate is his ability to listen, understand complex business requirements, and continuously improve his work."}”
                </blockquote>
                <details>
                  <summary>Read full review</summary>
                  <p>
                    {review?.quote ||
                      "Aryan is more than just a talented developer; he is a genuine partner who truly cares about the success of your project. We are working together on a highly ambitious and complex SaaS platform, and his dedication, technical expertise, patience, professionalism, and willingness to go above and beyond deserve special recognition. What I particularly appreciate is his ability to listen, understand complex business requirements, and continuously improve his work. Finding someone who combines technical skills with such a strong human and professional approach is rare. I highly recommend Aryan and look forward to continuing our long term collaboration. Well-deserved 5 stars!"}
                  </p>
                </details>
              </div>
            </div>
          </section>
        )}
        <section className="wrap block5">
          <div className="row">
            <h2>
              Our team<span>.</span>
            </h2>
            <a href="/team">
              Meet everyone{" "}
              <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M4 16 16 4M5 4h11v11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
              </svg>
            </a>
          </div>
          <People members={members} limit={4} />
        </section>
        <section className="wrap duo block5">
          <div>
            <h2>
              Project guides<span>.</span>
            </h2>
            <a className="link" href="/blog">
              All insights{" "}
              <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M4 16 16 4M5 4h11v11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
              </svg>
            </a>
          </div>
          <div className="list">
            {posts.length > 0 ? (
              posts.slice(0, 2).map((post) => (
                <a href={`/blog/${post.slug}`} key={post.slug}>
                  {post.title}{" "}
                  <b>
                    <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                      <path
                        d="M4 16 16 4M5 4h11v11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                      />
                    </svg>
                  </b>
                </a>
              ))
            ) : (
              <a href="/blog">
                Explore our latest articles{" "}
                <b>
                  <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M4 16 16 4M5 4h11v11"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                  </svg>
                </b>
              </a>
            )}
          </div>
        </section>
        <section className="close5">
          <div className="wrap row">
            <h2>
              What would you
              <br />
              like to build?
            </h2>
            <div>
              <a className="btn" href="/contact">
                Start a project{" "}
                <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M4 16 16 4M5 4h11v11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                </svg>
              </a>
              <p>
                <a href={`mailto:${contact.email}`}>{contact.email}</a> ·{" "}
                <a href={contact.whatsappUrl}>
                  WhatsApp{" "}
                  <svg className="out5" viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M4 16 16 4M5 4h11v11"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                  </svg>
                </a>
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
