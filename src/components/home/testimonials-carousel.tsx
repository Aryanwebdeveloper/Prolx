"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

export type Review = {
  id: string;
  quote: string;
  client_name: string;
  company?: string | null;
  role?: string | null;
  rating?: number | null;
  country?: string | null;
  category?: string | null;
  highlightBadge?: string | null;
  href?: string | null;
};

const STAR_PATH =
  "M12 2.5l2.86 5.79 6.39.93-4.62 4.51 1.09 6.36L12 17.08l-5.72 3.01 1.09-6.36L2.75 9.22l6.39-.93L12 2.5z";

function StarRow({ fill }: { fill: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((idx) => (
        <svg
          key={idx}
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill={fill}
          className="shrink-0"
        >
          <path d={STAR_PATH} />
        </svg>
      ))}
    </span>
  );
}

function StarRating({ rating }: { rating: number }) {
  const clamped = Math.max(0, Math.min(5, Number(rating)));
  const percent = `${(clamped / 5) * 100}%`;
  const displayValue = clamped.toFixed(1);

  return (
    <div
      className="inline-flex items-center gap-1.5"
      aria-label={`Rated ${displayValue} out of 5 stars`}
    >
      <div className="relative inline-flex leading-none">
        <StarRow fill="#E2E8F0" />
        <div
          className="absolute inset-y-0 left-0 overflow-hidden"
          style={{ width: percent }}
        >
          <StarRow fill="#F59E0B" />
        </div>
      </div>
      <span className="font-mono text-[11px] font-semibold tabular-nums text-[#101B1D]">
        {displayValue}
      </span>
    </div>
  );
}

function HighlightAccent({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#101B1D]">
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="#F59E0B"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d={STAR_PATH} />
      </svg>
      <span>{label}</span>
    </span>
  );
}

function ReviewCard({ item }: { item: Review }) {
  const category = item.category?.trim() || item.role?.trim() || "Software Delivery";
  const countryOrOrg = item.country?.trim() || item.company?.trim() || "";
  const hasRating =
    item.rating != null && Number(item.rating) > 0 && Number(item.rating) <= 5;

  return (
    <figure className="flex w-[276px] sm:w-[290px] shrink-0 flex-col justify-between rounded-xl border border-[#DFE8E7] bg-white p-4 shadow-[0_1px_2px_rgba(16,27,29,0.04)] transition-colors hover:border-[#007068]/40">
      <div>
        <div className="flex items-center justify-between gap-2">
          {hasRating ? (
            <StarRating rating={Number(item.rating)} />
          ) : (
            <HighlightAccent label={item.highlightBadge || "Project Highlight"} />
          )}
          <span className="truncate rounded-full bg-[#EAF5F3] px-2 py-0.5 text-[10px] font-medium text-[#007068]">
            {category}
          </span>
        </div>

        <blockquote className="mt-2.5 line-clamp-3 text-[13px] leading-relaxed text-[#101B1D]">
          {item.quote}
        </blockquote>
      </div>

      <figcaption className="mt-3 flex items-center justify-between gap-2 border-t border-[#EDF3F2] pt-2.5">
        {item.href ? (
          <Link
            href={item.href}
            className="truncate text-xs font-semibold text-[#101B1D] hover:text-[#007068] transition-colors"
          >
            {item.client_name}
          </Link>
        ) : (
          <span className="truncate text-xs font-semibold text-[#101B1D]">
            {item.client_name}
          </span>
        )}
        {countryOrOrg && (
          <span className="shrink-0 text-[11px] text-[#52696B]">
            {countryOrOrg}
          </span>
        )}
      </figcaption>
    </figure>
  );
}

export default function TestimonialsCarousel({
  testimonials,
  fadeFromClass = "from-[#F5F8F8]",
  mode = "reviews",
}: {
  testimonials: Review[];
  fadeFromClass?: string;
  mode?: "reviews" | "highlights";
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [swipeMode, setSwipeMode] = useState(false);
  const [isOffscreen, setIsOffscreen] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setIsOffscreen(!entry.isIntersecting),
      { threshold: 0.02 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const items = testimonials
    .filter((t) => t.quote?.trim() && t.client_name?.trim())
    .slice(0, 15);
  const useContinuousMarquee = items.length >= 2 && !reducedMotion && !swipeMode;
  const isAnimationPaused = paused || hovered || focused || isOffscreen;

  const scrollStep = (direction: -1 | 1) => {
    setSwipeMode(true);
    setPaused(true);
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      const step = 304;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      const atStart = el.scrollLeft <= 8;
      el.scrollTo({
        left:
          direction > 0 && atEnd
            ? 0
            : direction < 0 && atStart
              ? el.scrollWidth
              : el.scrollLeft + direction * step,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    });
  };

  const handleTogglePlay = () => {
    if (paused || swipeMode) {
      setSwipeMode(false);
      setPaused(false);
    } else {
      setPaused(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      scrollStep(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      scrollStep(1);
    }
  };

  return (
    <div
      ref={containerRef}
      className="mt-6"
      role="region"
      aria-label={mode === "highlights" ? "Completed project highlights" : "Client reviews"}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setFocused(false);
        }
      }}
      onTouchStart={() => {
        if (!swipeMode) setSwipeMode(true);
      }}
    >
      <div className="relative overflow-hidden">
        {/* Subtle left/right fade masks */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 z-10 w-8 sm:w-20 bg-gradient-to-r ${fadeFromClass} to-transparent`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 right-0 z-10 w-8 sm:w-20 bg-gradient-to-l ${fadeFromClass} to-transparent`}
        />

        {useContinuousMarquee ? (
          <div className="py-1">
            <div
              className="flex w-max gap-3.5 animate-marquee-reviews"
              style={{ animationPlayState: isAnimationPaused ? "paused" : "running" }}
            >
              {[...items, ...items].map((item, idx) => (
                <ReviewCard
                  key={`${item.id}-${idx}`}
                  item={item}
                />
              ))}
            </div>
          </div>
        ) : (
          <div
            ref={scrollRef}
            className="flex gap-3.5 overflow-x-auto py-1 px-1 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {items.map((item) => (
              <div key={item.id} className="snap-start">
                <ReviewCard item={item} />
              </div>
            ))}
          </div>
        )}
      </div>

      {items.length > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Scroll reviews left"
              onClick={() => scrollStep(-1)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DFE8E7] bg-white text-[#101B1D] transition-colors hover:border-[#007068] hover:text-[#007068] focus-visible:outline-2 focus-visible:outline-[#007068]"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              aria-label="Scroll reviews right"
              onClick={() => scrollStep(1)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DFE8E7] bg-white text-[#101B1D] transition-colors hover:border-[#007068] hover:text-[#007068] focus-visible:outline-2 focus-visible:outline-[#007068]"
            >
              <ChevronRight size={15} />
            </button>
            {!reducedMotion && (
              <button
                type="button"
                aria-pressed={paused || swipeMode}
                aria-label={paused || swipeMode ? "Resume auto-scroll" : "Pause auto-scroll"}
                onClick={handleTogglePlay}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DFE8E7] bg-white px-2.5 text-[11px] font-medium text-[#52696B] transition-colors hover:border-[#007068] hover:text-[#007068] focus-visible:outline-2 focus-visible:outline-[#007068]"
              >
                {paused || swipeMode ? <Play size={12} /> : <Pause size={12} />}
                <span>{paused || swipeMode ? "Auto-scroll" : "Pause"}</span>
              </button>
            )}
          </div>

          <span className="text-[11px] text-[#52696B]">
            Hover or swipe to browse · {items.length}{" "}
            {mode === "highlights"
              ? items.length === 1
                ? "project highlight"
                : "project highlights"
              : items.length === 1
                ? "client review"
                : "client reviews"}
          </span>
        </div>
      )}
    </div>
  );
}
