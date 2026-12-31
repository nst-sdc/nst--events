'use client';

import Link from 'next/link';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { TekronAuthButton } from '../TekronAuthButton';
import { eras, useEra } from '../useEra';
import ui from '../participant.module.css';
import s from '../landing.module.css';

const links = [
  ['Home', '/tekron#home'],
  ['Events', '/tekron#events'],
  ['Hackathon', '/tekron/hackathon'],
  ['Schedule', '/tekron/schedule'],
  ['Leaderboard', '/tekron/leaderboards'],
  ['About', '/tekron#about'],
] as const;

function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <Link href="/tekron#home" onClick={onClick} className={s.brand} aria-label="Tekron home">
      <span aria-hidden="true" />
      Tekron
    </Link>
  );
}

export function LandingShell({
  children,
  pathname,
}: {
  children: React.ReactNode;
  pathname: string;
}) {
  const home = pathname === '/tekron';
  const [selected, select] = useEra();
  const era = eras[selected];
  const [active, setActive] = useState('home');
  useEffect(() => {
    if (!home) return;
    const sections = ['home', 'events', 'about'].map((id) => document.getElementById(id));
    const update = () => {
      const current = sections
        .filter((section) => section && section.getBoundingClientRect().top <= 130)
        .at(-1);
      setActive(current?.id ?? 'home');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [home]);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 40);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  useEffect(() => {
    if (!open) return;
    function close(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    function outside(e: Event) {
      if (!header.current?.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener('keydown', close);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      window.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);
  const menu = links.map(([name, href]) => (
    <Link
      key={href}
      href={href}
      aria-current={href === (home ? '/tekron#' + active : pathname) ? 'page' : undefined}
      onClick={() => setOpen(false)}
    >
      {name}
    </Link>
  ));
  const more = (
    <>
      <Link href="/tekron/me" onClick={() => setOpen(false)}>
        My Tekron
      </Link>
      <Link href="/tekron/support" onClick={() => setOpen(false)}>
        Support
      </Link>
    </>
  );
  return (
    <div className={s.festival} id="home" tabIndex={-1} data-era={era.id}>
      <a className={s.skip} href={home ? '#events' : '#participant-content'}>
        {home ? 'Skip to events' : 'Skip to content'}
      </a>
      <header ref={header} className={s.header} data-solid={scrolled || open}>
        <div className={s.bar}>
          <Brand onClick={() => setOpen(false)} />
          <nav aria-label="Tekron primary navigation">{menu}</nav>
          <div className={s.access}>
            <Link href="/tekron/me" className={s.portal}>
              My Tekron <ArrowUpRight />
            </Link>
            {pathname !== '/tekron/sign-in' && <TekronAuthButton compactClassName={s.session} />}
            <button
              ref={toggle}
              className={s.menuToggle}
              type="button"
              aria-expanded={open}
              aria-controls="tekron-mobile"
              aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        {open && (
          <nav className={s.mobileMenu} id="tekron-mobile" aria-label="Tekron mobile navigation">
            {menu}
            {more}
          </nav>
        )}
      </header>
      {home ? (
        <main className={s.landing}>{children}</main>
      ) : (
        <div className={ui.workspace} id="participant-content" tabIndex={-1}>
          <div className={ui.routeBar}>
            <Link href="/tekron#events">← Explore events</Link>
            <label className={ui.eraPicker}>
              <span>{era.year}</span>
              <select
                aria-label="Festival era"
                value={selected}
                onChange={(e) => select(Number(e.target.value))}
              >
                {eras.map((option, i) => (
                  <option key={option.id} value={i}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {children}
        </div>
      )}
      <footer className={s.footer}>
        <div className={s.inner}>
          <Brand />
          <nav aria-label="Tekron footer navigation">
            {menu}
            {more}
          </nav>
          <button
            type="button"
            className={s.textLink}
            onClick={() => {
              document.getElementById('home')?.focus({ preventScroll: true });
              window.scrollTo({ top: 0 });
            }}
          >
            Back to top ↑
          </button>
        </div>
      </footer>
    </div>
  );
}
