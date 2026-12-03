"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export function AvatarImage({
  src,
  name,
  sizeClass,
  initials,
}: {
  src?: string | null;
  name: string;
  sizeClass: string;
  initials: string;
}) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className={cn("shrink-0 rounded-full object-cover ring-1 ring-border", sizeClass)}
      />
    );
  }

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-[#008C83]/15 font-semibold text-[#008C83] dark:bg-[#008C83]/30 dark:text-[#5EEAD4]",
        sizeClass
      )}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

