'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { Bell, Search, WifiOff, X } from 'lucide-react';
import {
  StaffContext,
  useStaffSession,
  type Workspace,
  gateLink,
} from '@/components/tekron/staff/workspace';
import { StaffWelcome } from '@/components/tekron/staff/Overview';
import { tekronFetch } from '@/lib/tekron-fetch';

import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Clock3,
  Home,
  LayoutGrid,
  Menu,
  Moon,
  PanelLeft,
  Check,
  Pin,
  Sun,
} from 'lucide-react';
import { base, staffTools as destinations } from '@/components/tekron/staff/tools';
import { TekronAuthButton } from '@/components/tekron/TekronAuthButton';
import { pruneGateQueues } from '@/components/tekron/staff/gateQueue';
import './workspace.css';
type Item = { title: string; detail: string; href: string };
type Notice = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

function Clock() {
  const [time, setTime] = useState('');
  useEffect(() => {
    const formatter = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const update = () => setTime(formatter.format(new Date()));
    const start = setTimeout(update, 0);
    const timer = setInterval(update, 15000);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
    };
  }, []);
  return (
    <span className="tk-clock">
      <Clock3 size={15} />
      {time} IST
    </span>
  );
}
function Logo() {
  return (
    <Link className="tk-logo" href={base} aria-label="Tekron staff home">
      <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
        <rect width="36" height="36" rx="10" fill="#103d32" />
        <path fill="#c4f875" d="M8 8h23l-3 5H5zm6 7h7l-5 14H9zm9 0h5l-4 10h-5z" />
      </svg>
      <b>TEKRON</b>
      <span>Staff</span>
    </Link>
  );
}
async function read(path: string, signal: AbortSignal) {
  const res = await tekronFetch('/v1/' + path, { signal });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

function Finder({ access }: { access: Workspace }) {
  const path = usePathname();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [items, setItems] = useState<Item[]>([]);
  const [message, setMessage] = useState('Loading records…');
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const term = query.trim();
      if (term.length < 2 || !destinations(access).some((t) => t.href === base + '/tasks')) {
        setItems([]);
        setMessage('');
        return;
      }
      setMessage('Searching…');
      try {
        const rows: { kind: string; title: string; id: string }[] = await read(
          'staff/search?q=' + encodeURIComponent(term),
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setItems(
          rows
            .filter((r) =>
              ['tasks', 'shifts', 'incidents', 'operations', 'support', 'roster'].includes(r.kind),
            )
            .map((r) => ({
              title: r.title,
              detail: r.kind,
              href: base + '/' + r.kind + '?record=' + encodeURIComponent(r.id),
            })),
        );
        setMessage(rows.length === 25 ? 'First 25 records. Refine your search.' : '');
      } catch {
        if (!controller.signal.aborted) setMessage('Records unavailable. Tools remain available.');
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, access]);
  const events = access.events.map((e) => ({
    title: e.title,
    detail: e.department + ' · Event',
    href: e.desk
      ? base + '/events/' + e.id
      : e.scan || e.kit
        ? gateLink(e)
        : base + '/events/' + e.id,
  }));
  const q = query.trim().toLowerCase();
  const matches = [...destinations(access), ...events, ...items].filter((i) =>
    (i.title + ' ' + i.detail).toLowerCase().includes(q),
  );
  if (q && access.caps['cms.manage'])
    matches.unshift({
      title: 'Find participant, team or ticket',
      detail: 'Select event in participant desk',
      href: base + '/desk?q=' + encodeURIComponent(query),
    });
  if (q && access.caps['payment.view_status'])
    matches.unshift({
      title: 'Search payments',
      detail: 'Participant or order',
      href: base + '/payments?q=' + encodeURIComponent(query),
    });
  return (
    <>
      <input
        autoFocus
        type="search"
        aria-label="Search staff workspace"
        placeholder="Search tools, events, people and duties"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setItems([]);
          setIndex(0);
        }}
        onKeyDown={(e) => {
          const links = e.currentTarget
            .closest('dialog')
            ?.querySelectorAll<HTMLAnchorElement>('[data-result]');
          if (!links?.length) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            links[index]?.click();
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
            setIndex(next);
            links[next]?.scrollIntoView?.({ block: 'nearest' });
          }
        }}
        className="my-3 w-full rounded-lg border border-slate-600 bg-slate-950 p-3"
      />
      <p role="status" className="text-xs text-slate-400">
        {message ||
          (matches.length > 40
            ? 'Showing the first 40 matches. Refine your search.'
            : matches.length + ' matches')}
      </p>
      {matches.slice(0, 40).map((item, i) => {
        // The gate and desk read their initial event and filters on mount.
        const Destination = item.href.startsWith(path + '?') ? 'a' : Link;
        return (
          <Destination
            key={i}
            href={item.href}
            data-result=""
            data-selected={i === index}
            className="tk-result"
          >
            {item.title}
            <span className="block text-xs text-slate-400">{item.detail}</span>
          </Destination>
        );
      })}
    </>
  );
}

function Inbox({ refresh }: { refresh: () => void }) {
  const [rows, setRows] = useState<Notice[]>([]);
  const [message, setMessage] = useState('Loading notifications…');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    read('notifications', c.signal)
      .then(({ data }) => {
        if (!c.signal.aborted) {
          setRows(data ?? []);
          setMessage(data?.length ? '' : 'No notifications.');
        }
      })
      .catch(() => setMessage('Unable to load notifications.'));
    return () => c.abort();
  }, []);
  async function mark(id: string) {
    setBusy(true);
    try {
      const res = await tekronFetch('/v1/notifications/' + encodeURIComponent(id) + '/read', {
        method: 'PATCH',
      });
      if (!res.ok) throw new Error();
      setRows((old) =>
        old.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)),
      );
      setMessage('');
      refresh();
    } catch {
      setMessage('Unable to mark notification as read.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p role="status">{message}</p>
      {rows.map((n) => (
        <article key={n.id} className="space-y-1 border-b border-slate-700 py-3">
          <h3 className="font-bold">{n.title}</h3>
          <p className="break-words text-sm text-slate-300">{n.body}</p>
          <time className="text-xs text-slate-400">
            {new Date(n.created_at).toLocaleString('en-IN', {
              timeZone: 'Asia/Kolkata',
            })}{' '}
            IST
          </time>
          {!n.read_at && (
            <button
              disabled={busy}
              className="ml-3 text-sm text-cyan-300"
              onClick={() => void mark(n.id)}
            >
              Mark read
            </button>
          )}
        </article>
      ))}
    </>
  );
}

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const session = useStaffSession();
  const denied = ['401', '403'].includes(session.error?.message ?? '');
  const access = denied ? null : session.data;
  useEffect(() => {
    if (access || denied) pruneGateQueues(access ?? null);
  }, [access, denied]);
  const count = access?.unread ?? 0;
  const [online, setOnline] = useState(true);

  const [folded, setFolded] = useState(false);
  const [pins, setPins] = useState<string[]>([]);
  const [hash, setHash] = useState('');
  const [dark, setDark] = useState(true);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setHash(window.location.hash);
    const start = setTimeout(() => {
      sync();
      try {
        setFolded(localStorage.getItem('tekron.staff.collapsed') === '1');
        const savedTheme = localStorage.getItem('tekron.staff.theme');
        setDark(savedTheme !== 'light');
        setPins((localStorage.getItem('tekron.staff.pins') || '').split('|').filter(Boolean));
        setClosedGroups(
          (localStorage.getItem('tekron.staff.closedGroups') || '').split('|').filter(Boolean),
        );
      } catch {
        /* Storage is optional. */
      }
    }, 0);
    window.addEventListener('hashchange', sync);
    return () => {
      clearTimeout(start);
      window.removeEventListener('hashchange', sync);
    };
  }, []);
  function toggleGroup(group: string) {
    const next = closedGroups.includes(group)
      ? closedGroups.filter((g) => g !== group)
      : [...closedGroups, group];
    setClosedGroups(next);
    try {
      localStorage.setItem('tekron.staff.closedGroups', next.join('|'));
    } catch {
      /* Session only. */
    }
  }
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    try {
      localStorage.setItem('tekron.staff.theme', next ? 'dark' : 'light');
    } catch {
      /* Session only. */
    }
  }
  function pin(href: string) {
    const next = pins.includes(href) ? pins.filter((p) => p !== href) : [href, ...pins].slice(0, 4);
    setPins(next);
    try {
      localStorage.setItem('tekron.staff.pins', next.join('|'));
    } catch {
      /* Session only. */
    }
  }
  const [panel, setPanel] = useState<
    'Search' | 'Account notifications' | 'All tools' | 'Account' | null
  >(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    const start = setTimeout(sync, 0);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      clearTimeout(start);
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        !document.querySelector('dialog[open]') &&
        access &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k'
      ) {
        e.preventDefault();
        setPanel('Search');
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [access]);
  useEffect(() => {
    if (panel && access && !dialog.current?.open) dialog.current?.showModal();
    if (!access && dialog.current?.open) dialog.current.close();
  }, [panel, access]);

  const links = access ? destinations(access) : [];

  const current =
    links.find((l) => l.href === path + hash) ?? links.find((l) => l.href.split('?')[0] === path);
  const role = access?.roles[0]?.replaceAll('_', ' ') || 'Staff';
  const pinned = links.filter((l) => pins.includes(l.href));
  function navigation(mobile: boolean) {
    const groups = [...(pinned.length ? ['Pinned'] : []), ...new Set(links.map((l) => l.detail))];
    return (
      <nav aria-label={mobile ? 'Mobile tools' : 'Staff tools'} className="tk-nav">
        {groups.map((group) => {
          const rows =
            group === 'Pinned'
              ? pinned
              : links.filter((l) => l.detail === group && !pins.includes(l.href));
          const isClosed =
            closedGroups.includes(group) && !rows.some((r) => current?.href === r.href);
          return (
            rows.length > 0 && (
              <div key={group} className="tk-nav-group">
                <button
                  type="button"
                  className="tk-nav-group-btn"
                  aria-expanded={!isClosed}
                  onClick={() => toggleGroup(group)}
                >
                  <span>{group}</span>
                  {isClosed ? (
                    <ChevronRight size={12} aria-hidden />
                  ) : (
                    <ChevronDown size={12} aria-hidden />
                  )}
                </button>
                {!isClosed &&
                  rows.map(({ href, title, icon: Icon }) => (
                    <div className="tk-nav-row" key={href} data-active={current?.href === href}>
                      <Link
                        href={href}
                        title={title}
                        aria-label={title}
                        aria-current={current?.href === href ? 'page' : undefined}
                        onClick={() => setHash(href.includes('#') ? '#' + href.split('#')[1] : '')}
                      >
                        <Icon size={17} aria-hidden />
                        <span>{title}</span>
                      </Link>
                      <button
                        type="button"
                        aria-pressed={pins.includes(href)}
                        title={pins.includes(href) ? 'Unpin ' + title : 'Pin ' + title}
                        aria-label={pins.includes(href) ? 'Unpin ' + title : 'Pin ' + title}
                        onClick={() => pin(href)}
                      >
                        <Pin size={13} />
                      </button>
                    </div>
                  ))}
              </div>
            )
          );
        })}
      </nav>
    );
  }
  return (
    <div
      className="tk-work"
      data-authorized={!!access}
      data-folded={folded}
      data-theme={dark ? 'dark' : 'light'}
    >
      <a className="tk-skip" href="#staff-content">
        Skip to workspace
      </a>
      {access && (
        <>
          <aside className="tk-rail">
            <Logo />
            {navigation(false)}
            <Link href="/tekron" title="Festival site" className="tk-escape">
              <ArrowUpRight size={18} />
              <span>Festival site</span>
            </Link>
          </aside>
          <header className="tk-top">
            <button
              className="tk-icon tk-collapse"
              type="button"
              aria-label={folded ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => {
                setFolded(!folded);
                try {
                  localStorage.setItem('tekron.staff.collapsed', folded ? '0' : '1');
                } catch {
                  /* Session only. */
                }
              }}
            >
              <PanelLeft size={19} />
            </button>
            <button
              className="tk-icon tk-mobile"
              type="button"
              aria-label="Open navigation"
              onClick={() => setPanel('All tools')}
            >
              <Menu size={20} />
            </button>
            <div className="tk-crumb">
              <span>Tekron 3.0</span>
              <ChevronRight size={14} />
              <b>{current?.title ?? 'Staff'}</b>
            </div>
            <button
              type="button"
              className="tk-search"
              aria-label="Search tools and records"
              onClick={() => setPanel('Search')}
            >
              <Search size={17} />
              <span>Search workspace</span>
              <kbd>⌘ K</kbd>
            </button>
            <Clock />
            <button
              className="tk-icon"
              type="button"
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={dark ? 'Light theme' : 'Dark theme'}
              onClick={toggleTheme}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              className="tk-icon tk-bell"
              type="button"
              aria-label={'Inbox, ' + count + ' unread'}
              onClick={() => setPanel('Account notifications')}
            >
              <Bell size={19} />
              {count > 0 && <i>{count > 99 ? '99+' : count}</i>}
            </button>
            <button
              className="tk-user"
              type="button"
              aria-label={'Account, ' + role}
              onClick={() => setPanel('Account')}
            >
              <span>{role.slice(0, 2)}</span>
              <b>{role}</b>
            </button>
          </header>
          <div className="tk-dock">
            <Link href={base} aria-current={path === base ? 'page' : undefined}>
              <Home size={19} />
              Home
            </Link>
            {[
              ...new Set([
                ...pinned,
                ...links.filter((l) =>
                  ['/checkin', '/tasks', '/shifts', '/judging', '/mentor'].some((end) =>
                    l.href.endsWith(end),
                  ),
                ),
              ]),
            ]
              .filter((l) => l.href !== base)
              .slice(0, 3)
              .map(({ href, icon: Icon, title }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={current?.href === href ? 'page' : undefined}
                >
                  <Icon size={19} />
                  {title}
                </Link>
              ))}
            <button type="button" onClick={() => setPanel('All tools')}>
              <LayoutGrid size={19} />
              Tools
            </button>
          </div>
        </>
      )}
      {!online && (
        <p className="tk-offline" role="alert">
          <WifiOff size={16} />
          Offline · Live updates unavailable
        </p>
      )}
      <div id="staff-content" tabIndex={-1} className="tk-body">
        {access ? (
          <StaffContext.Provider
            key={access.userId + JSON.stringify(access.caps) + access.roles.join('|')}
            value={access}
          >
            {session.error && (
              <p role="alert">
                Showing the previous briefing.{' '}
                <button onClick={() => void session.refetch()}>Retry</button>
              </p>
            )}
            {children}
          </StaffContext.Provider>
        ) : (
          <StaffWelcome>
            {session.isPending ? (
              <p role="status">Checking staff access…</p>
            ) : denied ? (
              <>
                <h2>{session.error?.message === '401' ? 'Staff sign-in' : 'No Staff Access'}</h2>
                <TekronAuthButton returnTo={path} />
              </>
            ) : (
              <>
                <p role="alert">Unable to load your staff workspace.</p>
                <button className="tk-go" onClick={() => void session.refetch()}>
                  Retry
                </button>
              </>
            )}
          </StaffWelcome>
        )}
      </div>
      <dialog
        ref={dialog}
        aria-label={panel ?? 'Staff tools'}
        className="tk-dialog"
        onClose={() => setPanel(null)}
        onClick={(e) => {
          if ((e.target as Element).closest('a')) dialog.current?.close();
        }}
      >
        <header>
          <h2>{panel}</h2>
          <button
            type="button"
            aria-label="Close panel"
            className="tk-icon"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </header>
        {access && panel === 'Search' && <Finder access={access} />}
        {access && panel === 'Account notifications' && (
          <Inbox refresh={() => void session.refetch()} />
        )}
        {access && panel === 'All tools' && (
          <>
            {navigation(true)}
            <Link className="tk-escape" href="/tekron">
              <ArrowUpRight size={18} />
              Festival site
            </Link>
          </>
        )}
        {access && panel === 'Account' && (
          <div className="tk-account">
            <TekronAuthButton returnTo={path} />
            {[...new Set(access.roles)].map((name) => (
              <p key={name}>
                <Check size={16} />
                {name.replaceAll('_', ' ')}
              </p>
            ))}
            <Link href={base + '/sessions'}>Manage sessions →</Link>
          </div>
        )}
      </dialog>
    </div>
  );
}
