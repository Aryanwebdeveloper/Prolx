"use client";
import { useState, useRef, type ReactNode } from "react";
import Link from "next/link";
import { recordPublicEvent } from "@/lib/public-events";
const projects = [
  [
    "MITMS",
    "Transport management · France",
    "mitms",
    "/work/mitms-drive.webp",
    "MITMS driver route on a laptop and companion device",
    "MITMS",
  ],
  [
    "Bake Bazaar Mart",
    "Bakery e-commerce",
    "bake-bazaar-mart",
    "/work/bakery-store.webp",
    "Bake Bazaar Mart storefront on laptop and phone",
    "Bake Bazaar",
  ],
  [
    "Spectrum Marketers",
    "Beauty distribution · Pakistan",
    "spectrum-marketers",
    "/mobile-iPad_Pro_11_.webp",
    "Spectrum Marketers beauty store homepage",
    "Spectrum",
  ],
];
export function Stage({ children }: { children: ReactNode }) {
  const [seen, mark] = useState([0]);
  const [i, set] = useState(0),
    start = useRef([0, 0]);
  function choose(x: number) {
    if (i !== x) {
      mark((old) => (old.includes(x) ? old : [...old, x]));
      set(x);
      recordPublicEvent("project_select");
    }
  }
  const p = projects[i];
  return (
    <div className="stage" data-choice={i}>
      <Link
        href={"/portfolio/" + p[2]}
        aria-label={"Explore " + p[0]}
        onTouchStart={(e) => {
          const t = e.touches[0];
          start.current = [t.clientX, t.clientY];
        }}
        onTouchEnd={(e) => {
          const t = e.changedTouches[0],
            dx = t.clientX - start.current[0];
          if (
            Math.abs(dx) >
            Math.max(44, Math.abs(t.clientY - start.current[1]) * 1.6)
          ) {
            if (e.cancelable) e.preventDefault();
            choose((i + (dx < 0 ? 1 : 2)) % 3);
          }
        }}
      >
        <figure>
          <div className="desk">
            {children}
            {projects.map(
              ([name, , slug, src, alt], j) =>
                seen.includes(j) && (
                  <picture data-product={j} key={name} aria-hidden={i !== j}>
                    {j === 2 && (
                      <source
                        media="(max-width:600px)"
                        srcSet="/mobile-iPhone_17_Pro_Max%20(3).webp"
                      />
                    )}
                    <img
                      fetchPriority={j === 0 ? "high" : "low"}
                      width={j === 0 ? 1286 : 460}
                      height={j === 0 ? 470 : 322}
                      alt={alt}
                      src={src}
                    />
                  </picture>
                ),
            )}
          </div>
          <figcaption aria-live="polite">
            <span key={i}>{p[1]} ↗</span>
          </figcaption>
        </figure>
      </Link>
      <div className="picks" role="group" aria-label="Featured projects">
        {projects.map(([name, , , , , short], j) => (
          <button
            key={name}
            aria-label={name}
            aria-pressed={i === j}
            onClick={() => choose(j)}
            onKeyDown={(e) => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key))
                return;
              e.preventDefault();
              const next =
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? 2
                    : (j + (e.key === "ArrowRight" ? 1 : 2)) % 3;
              choose(next);
              e.currentTarget
                .parentElement!.querySelectorAll("button")
                [next].focus();
            }}
          >
            <small>0{j + 1}</small>
            <span>{name}</span>
            <b>{short}</b>
          </button>
        ))}
      </div>
    </div>
  );
}
const steps = [
  [
    "Planning",
    "planning",
    "Choose who will drive and which vehicle to assign before releasing the route.",
  ],
  [
    "Driver checks",
    "checks",
    "Check that the inspection has cleared the vehicle for departure.",
  ],
  [
    "Delivery",
    "delivery",
    "Review the sign-off fields to see what proof the recipient needs to provide.",
  ],
  [
    "Office review",
    "office",
    "The office checks late arrivals and missed time slots to decide which trips need attention.",
  ],
];
export function Chapters() {
  const [i, set] = useState(0);
  return (
    <div className="chapter">
      <div className="picks">
        {steps.map(([name], j) => (
          <button key={name} onClick={() => set(j)} aria-pressed={i === j}>
            {name}
          </button>
        ))}
      </div>
      <figure aria-live="polite">
        <a href={"/work/mitms-" + steps[i][1] + ".webp"}>
          <img
            src={"/work/mitms-" + steps[i][1] + ".webp"}
            alt={
              "MITMS · " +
              steps[i][0] +
              (i === 3 ? " interface in French" : " interface")
            }
            width="780"
            height="440"
          />
        </a>
        <figcaption>{steps[i][2]}</figcaption>
      </figure>
    </div>
  );
}
