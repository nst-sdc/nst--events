'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { TekronAuthButton } from '../TekronAuthButton';

const NAV_LINKS = [
  { href: '/tekron', label: 'Explore', exact: true },
  { href: '/tekron/hackathon', label: 'Hackathon', exact: false },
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
    <header className="sticky top-0 z-40 border-b border-[var(--tekron-border)] bg-[var(--tekron-surface-glass)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link
          href="/tekron"
          className="flex flex-col rounded-lg px-1 py-0.5 leading-none transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none"
        >
          <span className="text-lg font-extrabold tracking-tight text-white">
            TEKRON <span className="text-[var(--tekron-accent)]">3.0</span>
          </span>
          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--tekron-text-muted)]">
            by NST SDC
          </span>
        </Link>

        {/* Desktop Nav */}
        <nav aria-label="Tekron primary navigation" className="hidden items-center gap-1 rounded-full border border-[var(--tekron-border)] bg-white/[0.03] p-1 md:flex">
          {NAV_LINKS.map((item) => {
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none ${
                  active
                    ? 'bg-[var(--tekron-accent-soft)] text-[var(--tekron-accent-hover)] shadow-sm'
                    : 'text-[var(--tekron-text-secondary)] hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="hidden items-center gap-3 md:flex">
          <Link
            href="/tekron/me"
            aria-current={pathname.startsWith('/tekron/me') ? 'page' : undefined}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none ${
              pathname.startsWith('/tekron/me')
                ? 'bg-[var(--tekron-accent-soft)] text-[var(--tekron-accent-hover)]'
                : 'text-[var(--tekron-text-secondary)] hover:bg-white/[0.05] hover:text-white'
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
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--tekron-border)] bg-white/[0.03] text-[var(--tekron-text-secondary)] transition-colors hover:bg-white/[0.08] hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <nav
          id="tekron-mobile-nav"
          aria-label="Tekron mobile navigation"
          className="border-t border-[var(--tekron-border)] bg-[var(--tekron-surface)]/95 px-4 py-4 backdrop-blur-xl md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => {
              const active = isActive(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none ${
                    active
                      ? 'bg-[var(--tekron-accent-soft)] text-[var(--tekron-accent-hover)]'
                      : 'text-[var(--tekron-text-secondary)] hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/tekron/me"
              aria-current={pathname.startsWith('/tekron/me') ? 'page' : undefined}
              onClick={() => setMobileOpen(false)}
              className={`rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none ${
                pathname.startsWith('/tekron/me')
                  ? 'bg-[var(--tekron-accent-soft)] text-[var(--tekron-accent-hover)]'
                  : 'text-[var(--tekron-text-secondary)] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              My Tekron
            </Link>
          </div>
          <div className="mt-4 border-t border-[var(--tekron-border)] pt-4">
            <TekronAuthButton />
          </div>
        </nav>
      )}
    </header>
  );
}
