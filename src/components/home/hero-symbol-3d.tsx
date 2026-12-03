"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Code2,
  GitBranch,
  Layers,
  PackageCheck,
  Pause,
  Play,
  Smartphone,
} from "lucide-react";

/**
 * Exact PROLX segmented circular symbol geometry derived from public/brand/symbol.png:
 * - Inner ring (r=54): two symmetrical opposing teal arcs (#007068 -> #008E94) on left & right
 *   with top & bottom gaps (~70deg each).
 * - Outer ring (r=86):
 *   1) Top-left Orange arc (#FA6B3C) spanning ~90deg from 12 o'clock counter-clockwise to 9 o'clock.
 *   2) Bottom-right Red arc (#ED333E) spanning ~85deg from ~2 o'clock clockwise to ~5 o'clock.
 * - Zero grey rings, zero faded colors, crisp radial end-caps, subtle 3D depth extrusion.
 */
const DEPTH_LAYERS = [
  { z: -6, opacity: 0.28, isFront: false },
  { z: -3, opacity: 0.45, isFront: false },
  { z: 0, opacity: 1, isFront: true },
];

// Helper to compute crisp SVG arc path from angleStart to angleEnd (degrees, 0 = 3 o'clock, clockwise)
function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(startDeg));
  const y1 = cy + r * Math.sin(rad(startDeg));
  const x2 = cx + r * Math.cos(rad(endDeg));
  const y2 = cy + r * Math.sin(rad(endDeg));
  const delta = ((endDeg - startDeg) % 360 + 360) % 360;
  const largeArc = delta > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

const INNER_LEFT_ARC = describeArc(120, 120, 52, 128, 232); // 104deg left bracket
const INNER_RIGHT_ARC = describeArc(120, 120, 52, 308, 52); // 104deg right bracket
const OUTER_ORANGE_ARC = describeArc(120, 120, 86, 180, 270); // Top-left 90deg orange arc
const OUTER_RED_ARC = describeArc(120, 120, 86, -16, 68); // Bottom-right 84deg red arc

export default function HeroSymbol3D() {
  const stageRef = useRef<HTMLDivElement>(null);
  const outerRingRef = useRef<SVGGElement>(null);
  const innerRingRef = useRef<SVGGElement>(null);
  const orbitGroupRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const stateRef = useRef({
    outerAngle: 0,
    innerAngle: 0,
    targetTiltX: 5,
    targetTiltY: -7,
    currentTiltX: 5,
    currentTiltY: -7,
    isPointerInside: false,
    isOffscreen: false,
  });

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        stateRef.current.isOffscreen = !entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reducedMotion || paused) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const s = stateRef.current;
      if (!s.isOffscreen && !document.hidden) {
        // Smooth, unhurried concentric rotation preserving brand readability
        s.outerAngle = (s.outerAngle + dt * 10) % 360;
        s.innerAngle = (s.innerAngle - dt * 5.5) % 360;

        const t = now * 0.0009;
        if (!s.isPointerInside) {
          s.targetTiltX = 4.5 + Math.sin(t * 0.85) * 4;
          s.targetTiltY = -6 + Math.cos(t * 0.7) * 6;
        }

        // Spring-damped tilt interpolation
        const lerp = 1 - Math.exp(-dt * 6);
        s.currentTiltX += (s.targetTiltX - s.currentTiltX) * lerp;
        s.currentTiltY += (s.targetTiltY - s.currentTiltY) * lerp;

        if (outerRingRef.current) {
          outerRingRef.current.style.transform = `rotate(${s.outerAngle.toFixed(2)}deg)`;
        }
        if (innerRingRef.current) {
          innerRingRef.current.style.transform = `rotate(${s.innerAngle.toFixed(2)}deg)`;
        }
        if (orbitGroupRef.current) {
          orbitGroupRef.current.style.transform = `perspective(1000px) rotateX(${s.currentTiltX.toFixed(2)}deg) rotateY(${s.currentTiltY.toFixed(2)}deg)`;
        }
        if (shadowRef.current) {
          shadowRef.current.style.transform = `translateX(${(-s.currentTiltY * 0.7).toFixed(1)}px) scale(${(
            1 - Math.abs(s.currentTiltX) * 0.004
          ).toFixed(3)})`;
        }

        // Gentle controlled floating on the 4 corner software cards
        cardRefs.current.forEach((card, idx) => {
          if (!card) return;
          const phase = idx * 1.45;
          const dy = Math.sin(t * 1.15 + phase) * 3.5;
          card.style.transform = `translate3d(0, ${dy.toFixed(2)}px, 0)`;
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [paused, reducedMotion]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paused || reducedMotion || e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    stateRef.current.isPointerInside = true;
    stateRef.current.targetTiltY = nx * 20;
    stateRef.current.targetTiltX = -ny * 16;
  };

  const handlePointerLeave = () => {
    stateRef.current.isPointerInside = false;
    stateRef.current.targetTiltX = 4.5;
    stateRef.current.targetTiltY = -6;
  };

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative overflow-hidden rounded-2xl border border-[#DFE8E7] bg-[#FAFBFB] p-4 sm:p-5 shadow-[0_1px_2px_rgba(16,27,29,0.04),0_14px_34px_-14px_rgba(16,27,29,0.08)]"
    >
      {/* Clean subtle architectural grid only — no muddied color blurs */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(0, 112, 104, 0.038) 1px, transparent 1px), linear-gradient(to bottom, rgba(0, 112, 104, 0.038) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }}
      />

      {/* Top Stage Header */}
      <div className="relative z-20 flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#52696B]">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#DFE8E7] bg-white px-2.5 py-1 text-[#101B1D] shadow-2xs">
          <span className="h-2 w-2 rounded-full bg-[#007068]" />
          PROLX Core Architecture
        </span>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label={paused ? "Resume brand symbol motion" : "Pause brand symbol motion"}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE8E7] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#101B1D] shadow-2xs transition-colors hover:border-[#007068] hover:text-[#007068]"
        >
          {paused || reducedMotion ? <Play size={11} /> : <Pause size={11} />}
          {paused || reducedMotion ? "Play" : "Pause"}
        </button>
      </div>

      {/* Main Stage: Centered 3D Symbol with Non-Overlapping Corner Software Cards */}
      <div className="relative z-10 my-3 flex min-h-[240px] sm:min-h-[370px] items-center justify-center">
        {/* Soft floor shadow beneath symbol */}
        <div
          ref={shadowRef}
          aria-hidden
          className="pointer-events-none absolute bottom-5 sm:bottom-12 h-5 w-36 rounded-full bg-[#101B1D]/12 blur-md transition-transform duration-300"
        />

        {/* Exact PROLX Segmented Symbol with subtle 3D extrusion */}
        <div
          ref={orbitGroupRef}
          className="relative h-[168px] w-[168px] sm:h-[192px] sm:w-[192px] select-none"
          style={{ transformStyle: "preserve-3d" }}
          role="img"
          aria-label="Animated PROLX circular brand symbol with opposing teal arcs and orange and red outer segments"
        >
          {DEPTH_LAYERS.map(({ z, opacity, isFront }) => (
            <svg
              key={z}
              viewBox="0 0 240 240"
              className="pointer-events-none absolute inset-0 h-full w-full"
              style={{
                transform: `translateZ(${z}px)`,
                opacity,
                filter: isFront
                  ? "drop-shadow(0 8px 14px rgba(16, 27, 29, 0.12))"
                  : undefined,
              }}
            >
              <defs>
                <linearGradient id={`prolx-teal-${z}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#008E94" />
                  <stop offset="100%" stopColor="#007068" />
                </linearGradient>
                <linearGradient id={`prolx-orange-${z}`} x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#FA6B3C" />
                  <stop offset="100%" stopColor="#FF7E52" />
                </linearGradient>
                <linearGradient id={`prolx-red-${z}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#ED333E" />
                  <stop offset="100%" stopColor="#D92631" />
                </linearGradient>
              </defs>

              {/* Outer Brand Arcs: Orange (top-left) + Red (bottom-right) */}
              <g
                ref={isFront ? outerRingRef : undefined}
                style={{ transformOrigin: "120px 120px" }}
              >
                <path
                  d={OUTER_ORANGE_ARC}
                  fill="none"
                  stroke={isFront ? `url(#prolx-orange-${z})` : "#C84F28"}
                  strokeWidth="15"
                  strokeLinecap="butt"
                />
                <path
                  d={OUTER_RED_ARC}
                  fill="none"
                  stroke={isFront ? `url(#prolx-red-${z})` : "#B51E27"}
                  strokeWidth="15"
                  strokeLinecap="butt"
                />
              </g>

              {/* Inner Opposing Teal Brackets */}
              <g
                ref={isFront ? innerRingRef : undefined}
                style={{ transformOrigin: "120px 120px" }}
              >
                <path
                  d={INNER_LEFT_ARC}
                  fill="none"
                  stroke={isFront ? `url(#prolx-teal-${z})` : "#004C48"}
                  strokeWidth="21"
                  strokeLinecap="butt"
                />
                <path
                  d={INNER_RIGHT_ARC}
                  fill="none"
                  stroke={isFront ? `url(#prolx-teal-${z})` : "#004C48"}
                  strokeWidth="21"
                  strokeLinecap="butt"
                />
              </g>
            </svg>
          ))}
        </div>

        {/* 4 Floating Illustrative Software Cards (Desktop/Tablet — clear corner spacing, zero overlap) */}
        <div className="pointer-events-none absolute inset-0 hidden sm:block">
          {/* Top-Left: Business Analytics */}
          <div
            ref={(el) => {
              cardRefs.current[0] = el;
            }}
            className="absolute left-0 top-1 w-[176px] rounded-xl border border-[#DFE8E7] bg-white p-2.5 shadow-[0_6px_20px_-6px_rgba(16,27,29,0.08)]"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#101B1D]">
                <Activity size={13} className="text-[#007068]" />
                Business Analytics
              </span>
              <span className="rounded bg-[#EAF5F3] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#007068]">
                UI
              </span>
            </div>
            <div className="mt-2 flex h-5 items-end gap-1">
              {[38, 56, 44, 72, 62, 86, 94].map((h, idx) => (
                <span
                  key={idx}
                  className="flex-1 rounded-t bg-[#007068]"
                  style={{ height: `${h}%`, opacity: 0.4 + idx * 0.09 }}
                />
              ))}
            </div>
          </div>

          {/* Top-Right: Inventory & Orders */}
          <div
            ref={(el) => {
              cardRefs.current[1] = el;
            }}
            className="absolute right-0 top-1 w-[176px] rounded-xl border border-[#DFE8E7] bg-white p-2.5 shadow-[0_6px_20px_-6px_rgba(16,27,29,0.08)]"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#101B1D]">
              <PackageCheck size={13} className="text-[#007068]" />
              Inventory &amp; Orders
            </div>
            <div className="mt-1.5 space-y-1 text-[10px] text-[#52696B]">
              <div className="flex items-center justify-between">
                <span>SKU Sync</span>
                <span className="font-mono font-semibold text-[#007068]">Synced</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Dispatch Queue</span>
                <span className="font-mono font-semibold text-[#FA6B3C]">Active</span>
              </div>
            </div>
          </div>

          {/* Bottom-Left: Software Architecture */}
          <div
            ref={(el) => {
              cardRefs.current[2] = el;
            }}
            className="absolute bottom-1 left-0 w-[184px] rounded-xl border border-[#101B1D] bg-[#101B1D] p-2.5 text-white shadow-[0_8px_22px_-8px_rgba(16,27,29,0.28)]"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <Code2 size={13} className="text-[#7FD3C9]" />
              Software Architecture
            </div>
            <div className="mt-1.5 font-mono text-[10px] text-[#B8D4D2]">
              Next.js · TypeScript · Postgres
            </div>
          </div>

          {/* Bottom-Right: Workflow Automation */}
          <div
            ref={(el) => {
              cardRefs.current[3] = el;
            }}
            className="absolute bottom-1 right-0 w-[184px] rounded-xl border border-[#DFE8E7] bg-white p-2.5 shadow-[0_6px_20px_-6px_rgba(16,27,29,0.08)]"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#101B1D]">
                <GitBranch size={13} className="text-[#FA6B3C]" />
                Workflow Automation
              </span>
              <Smartphone size={12} className="text-[#52696B]" />
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-[10px] text-[#52696B]">
              <span className="rounded bg-[#F5F8F8] px-1.5 py-0.5 font-medium">Intake</span>
              <span>→</span>
              <span className="rounded bg-[#EAF5F3] px-1.5 py-0.5 font-medium text-[#007068]">
                Approve
              </span>
              <span>→</span>
              <span className="rounded bg-[#F5F8F8] px-1.5 py-0.5 font-medium">Invoice</span>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Compact 2x2 Software Cards (below symbol, zero overlap) */}
      <div className="relative z-10 mt-2 mb-3 grid grid-cols-2 gap-2 sm:hidden">
        <div className="rounded-lg border border-[#DFE8E7] bg-white p-2 text-[10px]">
          <span className="flex items-center gap-1 font-semibold text-[#101B1D]">
            <Activity size={11} className="text-[#007068]" /> Business Analytics
          </span>
          <span className="mt-0.5 block text-[#52696B]">Illustrative telemetry UI</span>
        </div>
        <div className="rounded-lg border border-[#DFE8E7] bg-white p-2 text-[10px]">
          <span className="flex items-center gap-1 font-semibold text-[#101B1D]">
            <PackageCheck size={11} className="text-[#007068]" /> Inventory &amp; Orders
          </span>
          <span className="mt-0.5 block text-[#52696B]">SKU sync &amp; dispatch</span>
        </div>
        <div className="rounded-lg border border-[#101B1D] bg-[#101B1D] p-2 text-[10px] text-white">
          <span className="flex items-center gap-1 font-semibold">
            <Code2 size={11} className="text-[#7FD3C9]" /> Architecture
          </span>
          <span className="mt-0.5 block font-mono text-[9px] text-[#B8D4D2]">Next.js · Postgres</span>
        </div>
        <div className="rounded-lg border border-[#DFE8E7] bg-white p-2 text-[10px]">
          <span className="flex items-center gap-1 font-semibold text-[#101B1D]">
            <GitBranch size={11} className="text-[#FA6B3C]" /> Automation
          </span>
          <span className="mt-0.5 block text-[#52696B]">Intake → Approve → Bill</span>
        </div>
      </div>

      {/* Bottom Caption */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-t border-[#DFE8E7] pt-3 text-[11px] text-[#52696B]">
        <span className="inline-flex items-center gap-1.5 font-mono">
          <Layers size={12} className="text-[#007068]" />
          Illustrative system preview · Move pointer to tilt
        </span>
        <span className="font-mono text-[10px] font-semibold text-[#007068]">
          TECHNOLOGY | PRODUCTS | SOLUTIONS
        </span>
      </div>
    </div>
  );
}
