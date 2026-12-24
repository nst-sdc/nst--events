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
        className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-2xl font-bold text-blue-400"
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
      className="h-24 w-24 shrink-0 rounded-full border border-zinc-700 object-cover"
    />
  );
}
