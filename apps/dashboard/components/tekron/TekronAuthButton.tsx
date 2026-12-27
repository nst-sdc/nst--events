'use client';
import { tekronSignInUrl } from '../../lib/tekron-sign-in';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';

import { API_BASE_URL, refreshToken } from '../../lib/api';
import { getWebAuthStore } from '../../lib/auth-store';
import { tekronFetch } from '../../lib/tekron-fetch';

interface MeUser {
  id: string;
  fullName?: string;
  full_name?: string;
  email: string;
}

export function TekronAuthButton({
  returnTo,
  compactClassName,
}: {
  returnTo?: string;
  compactClassName?: string;
}) {
  const [user, setUser] = useState<MeUser | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const authStore = getWebAuthStore();
    const checkSession = async () => {
      try {
        if (!authStore.accessToken) {
          const ref = await refreshToken();
          if (!active) return;
          if (ref.status !== 'SUCCESS') return;
          authStore.setAccessToken(ref.token);
        }
        const res = await tekronFetch('/users/me', { redirectOnSessionDead: false });
        if (!active || !res.ok) return;
        const data = await res.json();
        const u = data?.user ?? data;
        if (active && u && u.email) setUser(u);
      } catch {
        // Stay signed out on passive check failure; never redirect public pages.
      } finally {
        if (active) setLoaded(true);
      }
    };
    void checkSession();
    return () => {
      active = false;
    };
  }, []);

  const signInUrl = () => {
    const dest =
      returnTo ||
      (typeof window !== 'undefined' && window.location.pathname === '/tekron'
        ? '/tekron/me'
        : typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}${window.location.hash}`
          : '/tekron/me');
    return tekronSignInUrl(dest);
  };

  const handleSignOut = async () => {
    const authStore = getWebAuthStore();
    authStore.setLoggingOut(true);
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' },
    }).catch(() => {});
    authStore.logout('/tekron');
    setUser(null);
  };

  if (compactClassName) {
    if (!loaded)
      return (
        <span className={compactClassName} aria-label="Checking session">
          …
        </span>
      );
    return user ? (
      <button
        type="button"
        className={compactClassName}
        onClick={handleSignOut}
        title={user.fullName || user.full_name || user.email}
      >
        Sign out
      </button>
    ) : (
      <a className={compactClassName} href={signInUrl()} aria-label="Sign in with Google">
        Sign in
      </a>
    );
  }

  if (!loaded) {
    return (
      <span className="rounded-lg border border-zinc-800 px-3 py-2 text-xs text-zinc-400">
        Checking session…
      </span>
    );
  }

  if (user) {
    const displayName = user.fullName || user.full_name || user.email;
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/tekron/me"
          className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-blue-500/60 hover:text-white transition-colors"
        >
          {displayName}
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className="rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => window.location.assign(signInUrl())}
      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
    >
      Sign in with Google
    </button>
  );
}
