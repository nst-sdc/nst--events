import Link from 'next/link';
import React from 'react';

export function TekronFooter() {
  const linkClass =
    'rounded-md px-1.5 py-1 text-[var(--tekron-text-muted)] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none';

  return (
    <footer className="border-t border-[var(--tekron-border)] bg-[var(--tekron-surface)]/70 text-[var(--tekron-text-muted)] backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div>
          <p className="text-sm font-extrabold tracking-tight text-white">
            TEKRON <span className="text-[var(--tekron-accent)]">3.0</span>
          </p>
          <p className="mt-1 text-xs text-[var(--tekron-text-muted)]">
            Official Techfest Platform · Crafted by NST Student Developer Club
          </p>
        </div>
        <nav aria-label="Tekron footer navigation" className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium">
          <Link href="/tekron" className={linkClass}>
            Explore Events
          </Link>
          <Link href="/tekron/schedule" className={linkClass}>
            Schedule
          </Link>
          <Link href="/tekron/leaderboards" className={linkClass}>
            Leaderboards
          </Link>
          <Link href="/tekron/me" className={linkClass}>
            My Tekron
          </Link>
          <Link href="/tekron/support" className={linkClass}>
            Support
          </Link>
          <Link href="/tekron/sign-in" className={linkClass}>
            Sign In
          </Link>
        </nav>
      </div>
    </footer>
  );
}
