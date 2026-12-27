'use client';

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
  const [result, setResult] = useState<TicketResult | null>(null);
  const [fullScreen, setFullScreen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!registrationId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (fullScreen) setFullScreen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [registrationId, fullScreen, onClose]);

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
  }, [registrationId]);

  if (!registrationId) return null;

  const loading = result?.forId !== registrationId;
  const error = loading ? null : result?.error;
  const ticketToken = loading ? '' : result?.ticketToken || '';
  const ticketCode = loading ? '' : result?.ticketCode || '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${eventTitle} entry pass`}
        className={`w-full rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-zinc-100 shadow-2xl ${
          fullScreen ? 'max-w-lg' : 'max-w-sm'
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3 text-left">
          <div>
            <p className="text-xs uppercase tracking-wider text-blue-400">Entry Pass</p>
            <h3 className="text-lg font-bold text-white">{eventTitle}</h3>
          </div>
          <div className="flex items-center gap-1.5">
            {ticketToken && (
              <button
                type="button"
                onClick={() => setFullScreen((v) => !v)}
                className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                {fullScreen ? 'Shrink' : 'Enlarge'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              Close
            </button>
          </div>
        </div>

        <div className="mt-5">
          {loading ? (
            <div className="py-12 text-sm text-zinc-400">Loading entry pass…</div>
          ) : error ? (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
              {error}
            </div>
          ) : ticketToken ? (
            <div className="space-y-4">
              <div className="mx-auto inline-block rounded-xl bg-white p-4">
                <QRCodeSVG
                  value={ticketToken}
                  size={fullScreen ? 300 : 200}
                  level="M"
                  marginSize={4}
                  bgColor="#ffffff"
                  fgColor="#000000"
                  title="Tekron event entry pass QR code"
                />
              </div>
              {ticketCode && (
                <div>
                  <p className="text-xs text-zinc-400">Manual Ticket Code</p>
                  <div className="mt-0.5 flex items-center justify-center gap-2">
                    <p className="font-mono text-lg font-bold tracking-widest text-white">
                      {ticketCode}
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(ticketCode);
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 1800);
                        } catch {
                          // ignore clipboard error
                        }
                      }}
                      className="rounded border border-zinc-700 px-2 py-0.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800"
                    >
                      {copiedCode ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
              <p className="text-xs text-zinc-400">
                Single-entry pass. Turn up screen brightness for faster scanning at the gate.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
