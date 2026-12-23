'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useEffect, useState } from 'react';
import { API_BASE_URL } from '../../../../lib/api';
import { tekronFetch } from '../../../../lib/tekron-fetch';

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

function resolveTekronAuthError(code: string | null): { title: string; detail: string } | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  if (normalized === 'ACCESS_DENIED') {
    return {
      title: 'Google sign-in cancelled',
      detail: 'You cancelled Google sign-in or did not grant permission. Try again or switch accounts when ready.',
    };
  }
  if (normalized === 'AUTHENTICATION_FAILED') {
    return {
      title: 'Authentication failed',
      detail: 'Google could not verify your sign-in. Please retry or switch to another Google account.',
    };
  }
  if (normalized === 'INSTITUTIONAL_DOMAIN_NOT_ALLOWED') {
    return {
      title: 'Account could not be signed in',
      detail: 'Tekron is open to all colleges via verified Google accounts. Please retry or switch accounts.',
    };
  }
  if (normalized === 'ACCOUNT DEACTIVATED') {
    return {
      title: 'Account deactivated',
      detail: 'This account has been deactivated. Contact the Tekron team if you believe this is a mistake.',
    };
  }
  return {
    title: 'Unable to sign in',
    detail: 'An unexpected authentication error occurred. Please retry or switch Google accounts.',
  };
}

function SignInCard() {
  const params = useSearchParams();
  const router = useRouter();
  const returnTo = safeReturnTo(params?.get('returnTo') ?? null);
  const errorParam = params?.get('error') ?? null;
  const [dismissedError, setDismissedError] = useState(false);
  const googleHref = `${API_BASE_URL}/auth/google?returnTo=${encodeURIComponent(returnTo)}`;
  const authError = dismissedError ? null : resolveTekronAuthError(errorParam);

  useEffect(() => {
    if (errorParam) {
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
  }, [errorParam, returnTo, router]);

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

        {authError && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold text-red-100">{authError.title}</p>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setDismissedError(true)}
                className="text-xs text-red-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-red-200/90">{authError.detail}</p>
          </div>
        )}

        <a
          href={googleHref}
          className="mt-7 flex w-full items-center justify-center rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          {authError ? 'Try again with Google' : 'Continue with Google'}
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
