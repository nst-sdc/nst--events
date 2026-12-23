import React from 'react';

const API_INTERNAL = process.env.API_INTERNAL_URL || 'http://localhost:3001';

interface VerifiedCertificate {
  id: string;
  status: 'VALID' | 'REVOKED';
  name: string;
  eventTitle: string;
  placementLabel?: string | null;
}

export default async function VerifyCertificatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let cert: VerifiedCertificate | null = null;
  try {
    const res = await fetch(`${API_INTERNAL}/v1/verify/${encodeURIComponent(id)}`, {
      headers: { 'X-App-Version': '1.0.0', 'X-Client-Platform': 'web' },
      cache: 'no-store',
    });
    if (res.ok) cert = await res.json();
  } catch {
    cert = null;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-6 text-zinc-100">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl">
        {!cert ? (
          <div className="text-center">
            <h1 className="text-xl font-bold text-red-400">Certificate Not Found</h1>
            <p className="mt-2 text-sm text-zinc-400">No certificate matches ID {id}.</p>
          </div>
        ) : (
          <div>
            <span
              className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${
                cert.status === 'VALID'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-red-500/20 text-red-300'
              }`}
            >
              {cert.status}
            </span>
            <h1 className="mt-4 text-2xl font-extrabold text-white">{cert.name}</h1>
            <p className="mt-1 text-sm text-zinc-300">{cert.eventTitle}</p>
            {cert.placementLabel && (
              <p className="mt-2 text-sm font-semibold text-blue-400">{cert.placementLabel}</p>
            )}
            <p className="mt-4 text-xs text-zinc-500">Certificate ID: {cert.id}</p>
          </div>
        )}
      </div>
    </main>
  );
}
