"use client";

import React, { useEffect, useRef, useState } from "react";

export function HeroRing3D() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(false);
  const [inView, setInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);

    // One-time 700ms alignment settle
    const t = window.setTimeout(() => setSettled(true), 40);
    return () => {
      mq.removeEventListener("change", sync);
      window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (!entry.isIntersecting) setTilt({ rx: 0, ry: 0 });
      },
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (reducedMotion || !inView || e.pointerType === "touch") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-ny * 8).toFixed(2)),
      ry: Number((nx * 9).toFixed(2)),
    });
  }

  const transformStyle = reducedMotion
    ? "perspective(960px) rotateX(8deg) rotateY(-8deg)"
    : settled
      ? `perspective(960px) rotateX(${8 + tilt.rx}deg) rotateY(${-8 + tilt.ry}deg)`
      : "perspective(960px) rotateX(18deg) rotateY(-22deg) scale(0.96)";

  return (
    <div
      ref={wrapRef}
      className="heroRingWrap"
      aria-hidden="true"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
    >
      <div
        className="heroRingStage"
        style={{
          transform: transformStyle,
          transition: reducedMotion
            ? "none"
            : settled
              ? "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)"
              : "transform 700ms cubic-bezier(0.22, 1, 0.36, 1), opacity 700ms ease-out",
          opacity: reducedMotion || settled ? 1 : 0.82,
        }}
      >
        <svg
          className="heroRingSvg"
          viewBox="0 0 520 520"
          role="presentation"
          focusable="false"
        >
          <defs>
            <linearGradient id="prolx-satin-main" x1="12%" y1="8%" x2="86%" y2="92%">
              <stop offset="0%" stopColor="#004442" />
              <stop offset="28%" stopColor="#007f78" />
              <stop offset="56%" stopColor="#66d0bb" />
              <stop offset="80%" stopColor="#006e66" />
              <stop offset="100%" stopColor="#003631" />
            </linearGradient>
            <linearGradient id="prolx-bevel-edge" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#b8f2e6" />
              <stop offset="50%" stopColor="#1ca095" />
              <stop offset="100%" stopColor="#004945" />
            </linearGradient>
            <linearGradient id="prolx-coral" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ff8866" />
              <stop offset="55%" stopColor="#fa6841" />
              <stop offset="100%" stopColor="#cc3f1b" />
            </linearGradient>
            <radialGradient id="prolx-ambient-shadow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0b2e2b" stopOpacity="0.22" />
              <stop offset="65%" stopColor="#0b2e2b" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#0b2e2b" stopOpacity="0" />
            </radialGradient>
            <g id="prolx-o-arcs" fill="none" strokeLinecap="butt">
              {/* Primary segmented Prolx O inner-thick teal arcs */}
              <circle
                cx="260"
                cy="252"
                r="166"
                strokeWidth="46"
                strokeDasharray="365 156"
                transform="rotate(-63 260 252)"
              />
              {/* Outer orbital teal arc */}
              <circle
                cx="260"
                cy="252"
                r="216"
                strokeWidth="21"
                strokeDasharray="340 1018"
                transform="rotate(180 260 252)"
              />
            </g>
          </defs>

          {/* Soft ambient ground shadow */}
          <ellipse cx="264" cy="466" rx="158" ry="22" fill="url(#prolx-ambient-shadow)" />

          {/* Extruded 3D depth stack */}
          {Array.from({ length: 16 }, (_, i) => (
            <use
              key={i}
              href="#prolx-o-arcs"
              x={(15 - i) * 0.35}
              y={16 - i}
              stroke={
                i === 15
                  ? "url(#prolx-satin-main)"
                  : i === 14
                    ? "url(#prolx-bevel-edge)"
                    : i > 10
                      ? "#085b55"
                      : "#043c38"
              }
            />
          ))}

          {/* Existing small coral accent arc with subtle depth */}
          <circle
            cx="263"
            cy="260"
            r="216"
            fill="none"
            stroke="#9a2c12"
            strokeWidth="22"
            strokeDasharray="340 1018"
            transform="rotate(2 263 260)"
            opacity="0.55"
          />
          <circle
            cx="260"
            cy="252"
            r="216"
            fill="none"
            stroke="url(#prolx-coral)"
            strokeWidth="22"
            strokeDasharray="340 1018"
            transform="rotate(2 260 252)"
          />
        </svg>
      </div>
    </div>
  );
}
