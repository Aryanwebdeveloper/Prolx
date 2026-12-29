"use client";

import { useState } from "react";

export function PersonAvatar({
  photo,
  fallbackPhoto,
  initials,
}: {
  photo: string | null;
  fallbackPhoto?: string | null;
  initials: string;
}) {
  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  const activeSrc = !primaryFailed && photo
    ? photo
    : !fallbackFailed && fallbackPhoto
      ? fallbackPhoto
      : null;

  if (activeSrc) {
    return (
      <img
        ref={(node) => {
          if (node?.complete && node.naturalWidth === 0) {
            if (!primaryFailed && photo) setPrimaryFailed(true);
            else setFallbackFailed(true);
          }
        }}
        src={activeSrc}
        alt=""
        decoding="async"
        width={110}
        height={110}
        onError={() => {
          if (!primaryFailed && photo) setPrimaryFailed(true);
          else setFallbackFailed(true);
        }}
      />
    );
  }

  return <span aria-hidden="true">{initials}</span>;
}
