"use client";
import { useState } from "react";
export function Portrait({ name, src }: { name: string; src: string | null }) {
  const [broken, set] = useState(false);
  const initials = (() => {
    const parts = (name || "")
      .trim()
      .split(/[\s_-]+/)
      .filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return (parts[0] || "PL").slice(0, 2).toUpperCase();
  })();
  return src && !broken ? (
    <img
      ref={(node) => {
        if (node?.complete && !node.naturalWidth) set(true);
      }}
      width="120"
      height="120"
      src={src}
      alt={name}
      onError={() => set(true)}
    />
  ) : (
    <span aria-hidden>{initials}</span>
  );
}
export function CopyNumber({ value }: { value: string }) {
  const [label, set] = useState("Copy CUIN");
  return (
    <button
      className="action secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("CUIN copied");
        } catch {
          set("Select and copy " + value);
        }
      }}
      aria-live="polite"
    >
      {label}
    </button>
  );
}
