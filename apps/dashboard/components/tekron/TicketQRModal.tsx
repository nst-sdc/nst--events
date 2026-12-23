'use client';

import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { tekronFetch } from '../../lib/tekron-fetch';

interface TicketQRModalProps {
  registrationId: string | null;
  eventTitle: string;
  onClose: () => void;
}

async function computeTicketToken(secret: string, regId: string, nowMs: number): Promise<string> {
  const step = Math.floor(nowMs / 1000 / 30);
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${regId}:${step}`));
  const bytes = new Uint8Array(sig).slice(0, 16);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${regId}.${hex}`;
}

export function TicketQRModal({ registrationId, eventTitle, onClose }: TicketQRModalProps) {
  const [ticketSecret, setTicketSecret] = useState<string | null>(null);
  const [ticketCode, setTicketCode] = useState<string>('');
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [qrToken, setQrToken] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!registrationId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setTicketSecret(null);
    setQrToken('');

    tekronFetch(`/v1/me/tickets/${encodeURIComponent(registrationId)}/secret`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || data.title || 'Unable to load ticket secret');
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setTicketSecret(data.ticketSecret);
        setTicketCode(data.ticketCode || '');
        if (data.serverTime) {
          const parsed = Date.parse(data.serverTime);
          if (!Number.isNaN(parsed)) {
            setClockOffsetMs(parsed - Date.now());
          }
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load ticket');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [registrationId]);

  useEffect(() => {
    if (!registrationId || !ticketSecret) return;
    let active = true;

    const refresh = async () => {
      const serverNow = Date.now() + clockOffsetMs;
      const rem = 30 - (Math.floor(serverNow / 1000) % 30);
      setSecondsLeft(rem);
      try {
        const tok = await computeTicketToken(ticketSecret, registrationId, serverNow);
        if (active) setQrToken(tok);
      } catch {
        if (active) setError('Browser WebCrypto is required to render rotating QR.');
      }
    };

    void refresh();
    const timer = setInterval(() => void refresh(), 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [registrationId, ticketSecret, clockOffsetMs]);

  if (!registrationId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-zinc-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3 text-left">
          <div>
            <p className="text-xs uppercase tracking-wider text-blue-400">Entry Pass</p>
            <h3 className="text-lg font-bold text-white">{eventTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            Close
          </button>
        </div>

        <div className="mt-5">
          {loading ? (
            <div className="py-12 text-sm text-zinc-400">Generating live QR pass…</div>
          ) : error ? (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
              {error}
            </div>
          ) : qrToken ? (
            <div className="space-y-4">
              <div className="mx-auto inline-block rounded-xl bg-white p-4">
                <QRCodeSVG value={qrToken} size={200} level="M" />
              </div>
              <div>
                <p className="text-xs text-zinc-400">Manual Ticket Code</p>
                <p className="mt-0.5 font-mono text-lg font-bold tracking-widest text-white">
                  {ticketCode}
                </p>
              </div>
              <p className="text-xs text-zinc-400">
                Refreshes automatically in <span className="font-semibold text-blue-400">{secondsLeft}s</span>
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
