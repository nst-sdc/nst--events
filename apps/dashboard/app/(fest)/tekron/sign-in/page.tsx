'use client';
import { tekronFetch } from '../../../../lib/tekron-fetch';
import { tekronSignInUrl } from '../../../../lib/tekron-sign-in';
import s from '../../../../components/tekron/participant.module.css';

import { getAuthErrorHeading, getAuthErrorMessage } from './auth-error';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useEffect, useState } from 'react';

function safeReturnTo(raw: string | null): string {
  if (!raw) return '/tekron/me';
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.startsWith('/login') ||
    trimmed.startsWith('/tekron/sign-in') ||
    trimmed.startsWith('/auth/')
  ) {
    return '/tekron/me';
  }
  return trimmed;
}

function clearErrorQueryParam() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('error')) return;
  url.searchParams.delete('error');
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
}

function SignInCard() {
  const params = useSearchParams();
  const router = useRouter();
  const returnTo = safeReturnTo(params?.get('returnTo') ?? null);
  const rawError = params?.get('error') ?? null;
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const errorMessage = rawError && dismissedError !== rawError ? getAuthErrorMessage(rawError) : null;
  const errorHeading = errorMessage && rawError ? getAuthErrorHeading(rawError) : null;
  const googleHref = tekronSignInUrl(returnTo);

  useEffect(() => {
    if (rawError) {
      return;
    }
    let active = true;
    tekronFetch('/users/me', { redirectOnSessionDead: false })
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          router.replace(returnTo);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [rawError, returnTo, router]);

  const handleDismiss = () => {
    setDismissedError(rawError);
    clearErrorQueryParam();
  };

  return (
    <main className={s.narrow}>
      <div className={s.panel}>
        <span className={s.kicker}>Participant access</span>
        <h1>Join Tekron 3.0</h1>
        <p className={s.sub}>
          Sign in with Google to register, join a team and access your QR passes and certificates.
        </p>
        {errorMessage && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm leading-relaxed text-red-200"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold text-red-100">{errorHeading}</p>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss error"
                className="shrink-0 text-xs font-semibold text-red-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-red-200/90">{errorMessage}</p>
          </div>
        )}

        <a href={googleHref} onClick={handleDismiss} className={s.primary}>
          {errorMessage ? 'Try again with Google' : 'Continue with Google'}
        </a>

        <p className="mt-5 text-center text-sm text-[color:var(--muted)]">
          Want to browse first?{' '}
          <Link
            href="/tekron#events"
            className="whitespace-nowrap font-medium text-[color:var(--accent)] hover:underline"
          >
            Explore Events →
          </Link>
        </p>
        <p className="mt-2 text-center text-xs text-zinc-500">
          NST campus portal?{' '}
          <Link href="/login" className="font-medium text-zinc-300 hover:text-white hover:underline">
            Campus sign-in →
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function TekronSignInPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center px-6 py-16 text-sm text-[color:var(--muted)]">
          Loading sign-in…
        </main>
      }
    >
      <SignInCard />
    </Suspense>
  );
}
