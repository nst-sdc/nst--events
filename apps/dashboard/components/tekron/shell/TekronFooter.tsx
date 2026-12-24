import Link from 'next/link';
import React from 'react';

export function TekronFooter() {
  return (
    <footer className="border-t border-zinc-800/80 bg-[#07090f] text-zinc-400">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div>
          <p className="text-sm font-extrabold tracking-tight text-white">
            TEKRON <span className="text-blue-500">3.0</span>
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Official Techfest Platform · Crafted by NST Student Developer Club
          </p>
        </div>
        <nav aria-label="Tekron footer navigation" className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
          <Link href="/tekron" className="hover:text-white transition-colors">
            Explore Events
          </Link>
          <Link href="/tekron/schedule" className="hover:text-white transition-colors">
            Schedule
          </Link>
          <Link href="/tekron/leaderboards" className="hover:text-white transition-colors">
            Leaderboards
          </Link>
          <Link href="/tekron/me" className="hover:text-white transition-colors">
            My Tekron
          </Link>
          <Link href="/tekron/support" className="hover:text-white transition-colors">
            Support
          </Link>
          <Link href="/tekron/sign-in" className="hover:text-white transition-colors">
            Sign In
          </Link>
        </nav>
      </div>
    </footer>
  );
}
