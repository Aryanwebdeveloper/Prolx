"use client";

import React, { useRef, useState } from "react";
import { X } from "lucide-react";
import { Portrait } from "./public-controls";

export type PublicPersonItem = {
  full_name: string;
  role?: string | null;
  bio?: string | null;
  photo_url?: string | null;
};

function formatDisplayName(raw: string): string {
  return (raw || "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

export function PeopleGridInteractive({ rows }: { rows: PublicPersonItem[] }) {
  const [selected, setSelected] = useState<PublicPersonItem | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  function openProfile(person: PublicPersonItem) {
    setSelected(person);
    requestAnimationFrame(() => {
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    });
  }

  function closeProfile() {
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    setSelected(null);
  }

  return (
    <>
      <div className="peopleGrid">
        {rows.map((m, i) => {
          const displayName = formatDisplayName(m.full_name);
          const hasProfileDetails = Boolean(m.role?.trim() || m.bio?.trim());
          return (
            <article key={`${m.full_name}-${i}`} className="personCard">
              {hasProfileDetails ? (
                <button
                  type="button"
                  onClick={() => openProfile({ ...m, full_name: displayName })}
                  className="personCardBtn"
                  aria-label={`View profile for ${displayName}`}
                >
                  <Portrait name={displayName} src={m.photo_url ?? null} />
                  <h3>{displayName}</h3>
                </button>
              ) : (
                <div className="personCardBtn">
                  <Portrait name={displayName} src={m.photo_url ?? null} />
                  <h3>{displayName}</h3>
                </div>
              )}
            </article>
          );
        })}
      </div>

      <dialog
        ref={dialogRef}
        aria-label={selected ? `${selected.full_name} profile` : "Team member profile"}
        onCancel={(e) => {
          e.preventDefault();
          closeProfile();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) closeProfile();
        }}
        className="rounded-2xl border border-[#DFE8E7] bg-white p-6 max-w-md w-[calc(100%-32px)] shadow-xl backdrop:bg-[#102b2980]"
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="personModalAvatar">
                  <Portrait name={selected.full_name} src={selected.photo_url ?? null} />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-[#101B1D]">{selected.full_name}</h3>
                  {selected.role && (
                    <p className="text-sm font-medium text-[#007068]">{selected.role}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={closeProfile}
                aria-label="Close profile"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DFE8E7] text-[#52696B] hover:text-[#101B1D]"
              >
                <X size={18} />
              </button>
            </div>
            {selected.bio && (
              <p className="text-sm leading-relaxed text-[#465e5c]">{selected.bio}</p>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
