import React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function safeExternalUrl(
  raw?: string | null,
  httpsOnly = false,
  allowedHosts?: readonly string[]
): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.username || parsed.password) return null;
    if (httpsOnly && parsed.protocol !== 'https:') return null;
    if (!httpsOnly && parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (allowedHosts && allowedHosts.length > 0) {
      const host = parsed.hostname.toLowerCase();
      if (!allowedHosts.includes(host)) return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
