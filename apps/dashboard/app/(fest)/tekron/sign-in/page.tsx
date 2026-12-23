'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { Suspense } from 'react';
import { API_BASE_URL } from '../../../../lib/api';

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

function SignInCard() {
  const params = useSearchParams();
  const returnTo = safeReturnTo(params?.get('returnTo') ?? null);
  const googleHref = `${API_BASE_URL}/auth/google?returnTo=${encodeURIComponent(returnTo)}`;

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

        <a
          href={googleHref}
          className="mt-7 flex w-full items-center justify-center rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          Continue with Google
        </a>

        <p className="mt-5 text-center text-xs text-zinc-500">
          Want to browse first?{' '}
          <Link href="/tekron" className="font-medium text-blue-400 hover:underline">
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
        <main className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center px-6 py-16 text-sm text-zinc-400">
          Loading sign-in…
        </main>
      }
    >
      <SignInCard />
    </Suspense>
  );
}
