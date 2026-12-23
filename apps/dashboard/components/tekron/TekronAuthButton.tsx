'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';

import { API_BASE_URL } from '../../lib/api';
import { getWebAuthStore } from '../../lib/auth-store';
import { tekronFetch } from '../../lib/tekron-fetch';

interface MeUser {
  id: string;
  fullName?: string;
  full_name?: string;
  email: string;
}

export function TekronAuthButton({ returnTo }: { returnTo?: string }) {
  const [user, setUser] = useState<MeUser | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    tekronFetch('/users/me', { redirectOnSessionDead: false })
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const u = data?.user ?? data;
        if (u && u.email) setUser(u);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSignIn = () => {
    const dest =
      returnTo ||
      (typeof window !== 'undefined' && window.location.pathname === '/tekron'
        ? '/tekron/me'
        : typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : '/tekron/me');
    window.location.assign(`${API_BASE_URL}/auth/google?returnTo=${encodeURIComponent(dest)}`);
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
      onClick={handleSignIn}
      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
    >
      Sign in with Google
    </button>
  );
}
