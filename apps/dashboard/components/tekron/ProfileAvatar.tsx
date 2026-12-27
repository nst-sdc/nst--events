'use client';

import React, { useState } from 'react';

interface ProfileAvatarProps {
  src: string | null;
  alt: string;
  initials: string;
}

export function ProfileAvatar({ src, alt, initials }: ProfileAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return (
      <div
        aria-hidden="true"
        className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border border-[var(--tekron-border-strong)] bg-[var(--panel)] text-2xl font-bold text-[color:var(--accent)]"
      >
        {initials}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className="h-24 w-24 shrink-0 rounded-full border border-[var(--tekron-border-strong)] object-cover"
    />
  );
}
