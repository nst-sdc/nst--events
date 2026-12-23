'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { TekronAuthButton } from '../TekronAuthButton';

const NAV_LINKS = [
  { href: '/tekron', label: 'Explore', exact: true },
  { href: '/tekron/schedule', label: 'Schedule', exact: false },
  { href: '/tekron/leaderboards', label: 'Leaderboard', exact: false },
  { href: '/tekron#about', label: 'About', exact: false },
] as const;

export function TekronNavbar() {
  const pathname = usePathname() || '/tekron';
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const isActive = (href: string, exact: boolean) => {
    if (href.includes('#')) return false;
    return exact ? pathname === href : pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#07090f]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link
          href="/tekron"
          className="flex flex-col leading-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md"
        >
          <span className="text-lg font-extrabold tracking-tight text-white">
            TEKRON <span className="text-blue-500">3.0</span>
          </span>
          <span className="text-[10px] font-medium uppercase tracking-widest text-zinc-400">
            by NST SDC
          </span>
        </Link>

        {/* Desktop Nav */}
        <nav aria-label="Tekron primary navigation" className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3.5 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  active
                    ? 'bg-blue-600/15 text-blue-400'
                    : 'text-zinc-300 hover:bg-zinc-800/60 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="hidden md:flex items-center gap-3">
          <Link
            href="/tekron/me"
            className={`rounded-md px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              pathname.startsWith('/tekron/me')
                ? 'text-blue-400'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            My Tekron
          </Link>
          <TekronAuthButton />
        </div>

        {/* Mobile Menu Button */}
        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-controls="tekron-mobile-nav"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 text-zinc-200 hover:bg-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 md:hidden"
        >
          {mobileOpen ? (
            <span aria-hidden="true" className="text-lg font-bold">✕</span>
          ) : (
            <span aria-hidden="true" className="text-lg font-bold">☰</span>
          )}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <nav
          id="tekron-mobile-nav"
          aria-label="Tekron mobile navigation"
          className="border-t border-zinc-800 bg-[#07090f] px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => {
              const active = isActive(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-md px-3 py-2.5 text-sm font-medium ${
                    active
                      ? 'bg-blue-600/15 text-blue-400'
                      : 'text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/tekron/me"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-3 py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-900"
            >
              My Tekron
            </Link>
          </div>
          <div className="mt-4 border-t border-zinc-800 pt-4">
            <TekronAuthButton />
          </div>
        </nav>
      )}
    </header>
  );
}
