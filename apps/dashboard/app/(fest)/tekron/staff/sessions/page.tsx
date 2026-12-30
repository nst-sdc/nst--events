'use client';

import React, { useEffect, useState } from 'react';
import { tekronFetch } from '@/lib/tekron-fetch';

type Device = { id: string; device: string; started: string; expires: string };

export default function Sessions() {
  const [refresh, reload] = useState(0);
  const [devices, setDevices] = useState<Device[]>([]);
  const [message, setMessage] = useState('Loading sessions…');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState('');
  useEffect(() => {
    let active = true;
    tekronFetch('/v1/staff/sessions')
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (active) {
          setDevices(data);
          setMessage(data.length ? '' : 'No active sessions.');
        }
      })
      .catch(() => {
        if (active) setMessage('Could not load active sessions.');
      });
    return () => {
      active = false;
    };
  }, [refresh]);
  async function revoke(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await tekronFetch('/v1/staff/sessions/' + encodeURIComponent(id), {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error();
      setDevices((list) => list.filter((d) => d.id !== id));
      setMessage('Session revoked. Existing access lasts until the current access token expires.');
    } catch {
      setMessage('Unable to revoke. Reload to check whether this session is still active.');
    } finally {
      setSelected('');
      setBusy(false);
    }
  }
  return (
    <main className="bg-slate-950 p-6 text-white">
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold">My active sessions</h1>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setSelected('');
            setDevices([]);
            setMessage('Loading sessions…');
            reload((n) => n + 1);
          }}
          className="tk-outline"
        >
          Refresh sessions
        </button>
        <p role="status">{message}</p>
        {devices.map((d) => (
          <article key={d.id} className="space-y-3 rounded-lg border border-slate-700 p-4">
            <p className="break-all text-sm">{d.device}</p>
            <p className="text-xs text-slate-400">
              Last issued {new Date(d.started).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
              · Expires {new Date(d.expires).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
            </p>
            {selected === d.id ? (
              <div className="flex flex-wrap items-center gap-4">
                <p>This may sign you out here too.</p>
                <button className="text-rose-300" disabled={busy} onClick={() => void revoke(d.id)}>
                  Confirm revocation
                </button>
                <button disabled={busy} onClick={() => setSelected('')}>
                  Cancel
                </button>
              </div>
            ) : (
              <button
                disabled={busy}
                className="rounded border border-rose-400 p-2 text-rose-300"
                onClick={() => setSelected(d.id)}
              >
                Revoke session
              </button>
            )}
          </article>
        ))}
      </div>
    </main>
  );
}
