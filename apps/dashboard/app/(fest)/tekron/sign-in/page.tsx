'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useEffect, useState } from 'react';
import { API_BASE_URL } from '../../../../lib/api';
import { tekronFetch } from '../../../../lib/tekron-fetch';

const GENERIC_AUTH_ERROR = 'Sign-in could not be completed. Please try again.';

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  authentication_failed: 'Google sign-in failed. Please try again.',
  access_denied: 'Google sign-in was cancelled. Click Continue with Google whenever you are ready.',
  INSTITUTIONAL_DOMAIN_NOT_ALLOWED:
    'This Google account is not permitted to sign in right now. Please try another account.',
  STUDENT_ACCESS_NOT_AUTHORIZED:
    'Your account is not authorized to access this portal.',
  'Account deactivated':
    'This account has been deactivated. Contact the Tekron organisers if you believe this is a mistake.',
};

const AUTH_ERROR_HEADINGS: Record<string, string> = {
  authentication_failed: 'Authentication failed',
  access_denied: 'Google sign-in cancelled',
  INSTITUTIONAL_DOMAIN_NOT_ALLOWED: 'Account could not be signed in',
  STUDENT_ACCESS_NOT_AUTHORIZED: 'Account could not be signed in',
  'Account deactivated': 'Account deactivated',
};

function getAuthErrorHeading(raw: string): string {
  const trimmed = raw.trim();
  const matchedKey = Object.keys(AUTH_ERROR_HEADINGS).find(
    (k) => k.toUpperCase() === trimmed.toUpperCase()
  );
  return matchedKey ? AUTH_ERROR_HEADINGS[matchedKey] : 'Unable to sign in';
}

export function getAuthErrorMessage(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return Object.prototype.hasOwnProperty.call(AUTH_ERROR_MESSAGES, trimmed)
    ? AUTH_ERROR_MESSAGES[trimmed]
    : GENERIC_AUTH_ERROR;
}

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
  const errorMessage =
    rawError && dismissedError !== rawError ? getAuthErrorMessage(rawError) : null;
  const errorHeading = errorMessage && rawError ? getAuthErrorHeading(rawError) : null;
  const googleHref = `${API_BASE_URL}/auth/google?returnTo=${encodeURIComponent(returnTo)}`;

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
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-6 py-16">
      <div className="rounded-2xl border border-zinc-800 bg-[#0b0f19] p-8 shadow-2xl">
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
          Tekron 3.0
        </p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white">
          Join Tekron 3.0
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-400">
          Open to students from ADYPU and colleges and universities across India. Sign in with
          Google to register, join teams, access your QR pass, and download certificates.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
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

        <a
          href={googleHref}
          onClick={handleDismiss}
          className="mt-7 flex w-full items-center justify-center rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          {errorMessage ? 'Try again with Google' : 'Continue with Google'}
        </a>

        <p className="mt-5 text-center text-xs text-zinc-500">
          Want to browse first?{' '}
          <Link href="/tekron" className="font-medium text-blue-400 hover:underline">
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
        <main className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center px-6 py-16 text-sm text-zinc-400">
          Loading sign-in…
        </main>
      }
    >
      <SignInCard />
    </Suspense>
  );
}
