'use client';
import { tekronSignInUrl } from '../../../../lib/tekron-sign-in';
import s from '../../../../components/tekron/participant.module.css';

import { getAuthErrorMessage } from './auth-error';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { Suspense, useState } from 'react';

function safeReturnTo(raw: string | null): string {
  if (!raw) return '/tekron/me';
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.startsWith('/login') ||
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
  const returnTo = safeReturnTo(params?.get('returnTo') ?? null);
  const rawError = params?.get('error') ?? null;
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const errorMessage = rawError && dismissedError !== rawError ? getAuthErrorMessage(rawError) : null;
  const googleHref = tekronSignInUrl(returnTo);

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
            className="mt-5 flex items-start justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm leading-relaxed text-red-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss error"
              className="shrink-0 font-semibold text-red-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        <a href={googleHref} onClick={handleDismiss} className={s.primary}>
          Continue with Google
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
