'use client';
import { ParticipantDialog } from './ParticipantDialog';

import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { tekronFetch } from '../../lib/tekron-fetch';

const STATIC_TICKET_TOKEN_PATTERN = /^[a-z0-9]{32,64}$/;

interface TicketQRModalProps {
  registrationId: string | null;
  eventTitle: string;
  onClose: () => void;
}

interface TicketResult {
  forId: string;
  ticketToken: string;
  ticketCode: string;
  error: string | null;
}

export function TicketQRModal({ registrationId, eventTitle, onClose }: TicketQRModalProps) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<TicketResult | null>(null);

  useEffect(() => {
    if (!registrationId) return;
    let active = true;

    tekronFetch(`/v1/me/tickets/${encodeURIComponent(registrationId)}/secret?format=qr`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || data.title || 'Unable to load ticket pass');
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        const tok = typeof data.token === 'string' ? data.token.trim() : '';
        if (!STATIC_TICKET_TOKEN_PATTERN.test(tok)) {
          throw new Error('Ticket pass is unavailable.');
        }
        setResult({
          forId: registrationId,
          ticketToken: tok,
          ticketCode: data.ticketCode || '',
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (active) {
          setResult({
            forId: registrationId,
            ticketToken: '',
            ticketCode: '',
            error: err instanceof Error ? err.message : 'Unable to load ticket',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [registrationId, retry]);

  if (!registrationId) return null;

  const loading = result?.forId !== registrationId;
  const error = loading ? null : result?.error;
  const ticketToken = loading ? '' : result?.ticketToken || '';
  const ticketCode = loading ? '' : result?.ticketCode || '';

  return (
    <ParticipantDialog label={`Entry pass for ${eventTitle}`} onClose={onClose}>
      <div className="w-full max-w-sm rounded-2xl border border-[var(--tekron-border-strong)] bg-[var(--tekron-surface)] p-6 text-center text-[var(--tekron-text-primary)] shadow-[var(--tekron-shadow-card)]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--tekron-border)] pb-3 text-left">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold uppercase tracking-wider text-[var(--tekron-accent-hover)]">
              Entry Pass
            </p>
            <h3 className="text-lg font-bold tracking-tight text-white">{eventTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--tekron-border-strong)] px-3 py-1.5 text-sm font-medium text-[var(--tekron-text-secondary)] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none"
          >
            Close
          </button>
        </div>

        <div className="mt-5">
          {loading ? (
            <div className="flex flex-col items-center gap-4 py-4" aria-label="Loading entry pass">
              <div className="aspect-square w-full max-w-[232px] animate-pulse rounded-xl bg-white/[0.06] motion-reduce:animate-none" />
              <div className="h-4 w-32 animate-pulse rounded bg-white/[0.06] motion-reduce:animate-none" />
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
              <p role="alert">{error}</p>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setResult(null);
                  setRetry((n) => n + 1);
                }}
              >
                Try again
              </button>
            </div>
          ) : ticketToken ? (
            <div className="space-y-4">
              <div className="mx-auto inline-block max-w-full rounded-xl bg-white p-2">
                <QRCodeSVG
                  value={ticketToken}
                  size={200}
                  level="M"
                  marginSize={4}
                  bgColor="#ffffff"
                  fgColor="#000000"
                  title="Tekron event entry pass QR code"
                />
              </div>
              {ticketCode && (
                <div>
                  <p className="text-sm text-[color:var(--muted)]">Manual Ticket Code</p>
                  <p className="mt-0.5 font-mono text-lg font-bold tracking-widest text-white">
                    {ticketCode}
                  </p>
                </div>
              )}
              <p className="text-sm text-[color:var(--muted)]">
                Single-entry pass. Present inside Tekron at the event gate.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </ParticipantDialog>
  );
}
