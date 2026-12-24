import React from 'react';

const API_INTERNAL =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:3001';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface VerifiedCertificate {
  id: string;
  status: 'VALID' | 'REVOKED';
  name: string;
  eventTitle: string;
  eventStartTime?: string | null;
  kind?: string | null;
  placementLabel?: string | null;
  issuedAt?: string | null;
  revokedAt?: string | null;
}

function fmtDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default async function VerifyCertificatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const trimmedId = (id || '').trim();

  let state: 'invalid_id' | 'not_found' | 'error' | 'ok' = 'not_found';
  let cert: VerifiedCertificate | null = null;

  if (!UUID_RE.test(trimmedId)) {
    state = 'invalid_id';
  } else {
    try {
      const res = await fetch(`${API_INTERNAL}/v1/verify/${encodeURIComponent(trimmedId)}`, {
        headers: {
          'X-Client-Platform': 'web',
          'X-App-Version': '1.0.0',
          Accept: 'application/json',
        },
        cache: 'no-store',
      });
      if (res.ok) {
        cert = (await res.json()) as VerifiedCertificate;
        state = 'ok';
      } else if (res.status === 404) {
        state = 'not_found';
      } else if (res.status === 400) {
        state = 'invalid_id';
      } else {
        state = 'error';
      }
    } catch {
      state = 'error';
    }
  }

  const issuedDate = fmtDate(cert?.issuedAt);
  const eventDate = fmtDate(cert?.eventStartTime);
  const revokedDate = fmtDate(cert?.revokedAt);

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-6 text-zinc-100">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl">
        {state === 'invalid_id' && (
          <div className="text-center">
            <h1 className="text-xl font-bold text-red-400">Invalid Certificate ID</h1>
            <p className="mt-2 text-sm text-zinc-400">
              Please check the verification link and try again.
            </p>
          </div>
        )}

        {state === 'not_found' && (
          <div className="text-center">
            <h1 className="text-xl font-bold text-red-400">Certificate Not Found</h1>
            <p className="mt-2 text-sm text-zinc-400">
              No issued certificate matches this verification ID.
            </p>
          </div>
        )}

        {state === 'error' && (
          <div className="text-center">
            <h1 className="text-xl font-bold text-amber-300">Verification Unavailable</h1>
            <p className="mt-2 text-sm text-zinc-400">
              Unable to verify this certificate right now. Please try again shortly.
            </p>
          </div>
        )}

        {state === 'ok' && cert && (
          <div>
            <span
              className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${
                cert.status === 'VALID'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-red-500/20 text-red-300'
              }`}
            >
              {cert.status === 'VALID' ? 'VALID' : 'REVOKED'}
            </span>
            <h1 className="mt-4 text-2xl font-extrabold text-white">{cert.name}</h1>
            <p className="mt-1 text-sm text-zinc-300">{cert.eventTitle}</p>
            {cert.kind && (
              <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
                {cert.kind === 'WINNER' ? 'Achievement Certificate' : 'Participation Certificate'}
              </p>
            )}
            {cert.placementLabel && (
              <p className="mt-1 text-sm font-semibold text-blue-400">{cert.placementLabel}</p>
            )}
            {(eventDate || issuedDate) && (
              <dl className="mt-4 space-y-1 border-t border-zinc-800 pt-3 text-xs text-zinc-400">
                {eventDate && (
                  <div className="flex justify-between">
                    <dt>Event date</dt>
                    <dd className="text-zinc-200">{eventDate}</dd>
                  </div>
                )}
                {issuedDate && (
                  <div className="flex justify-between">
                    <dt>Issued on</dt>
                    <dd className="text-zinc-200">{issuedDate}</dd>
                  </div>
                )}
              </dl>
            )}
            {cert.status === 'REVOKED' && (
              <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                <p className="font-semibold">
                  This certificate was revoked{revokedDate ? ` on ${revokedDate}` : ''}.
                </p>
              </div>
            )}
            <p className="mt-4 text-xs text-zinc-500 break-all">Certificate ID: {cert.id}</p>
          </div>
        )}
      </div>
    </main>
  );
}
