'use client';

import React, { useEffect, useState } from 'react';
import { Pause, Play, Sparkles } from 'lucide-react';
import { tekronFetch } from '@/lib/tekron-fetch';

interface AutomationState {
  editionId: string;
  status: string;
  autoAdvance: boolean;
  nextStep: string;
  nextStepAt: string | null;
  serverTime: string;
}

export function AutomationBanner({
  editionId,
  canToggle,
}: {
  editionId: string;
  canToggle: boolean;
}) {
  const [state, setState] = useState<AutomationState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    tekronFetch(`/v1/staff/hackathons/${editionId}/automation`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok || !active) return;
        const data = (await res.json()) as AutomationState;
        if (active) {
          setState(data);
          setError(null);
        }
      })
      .catch(() => {
        // Non-fatal: keep command center usable if status banner fails.
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [editionId]);

  const toggle = async () => {
    if (!state || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await tekronFetch(`/v1/staff/hackathons/${editionId}/automation`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoAdvance: !state.autoAdvance }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.detail || 'Could not update automation setting.');
        return;
      }
      setState(data as AutomationState);
    } catch {
      setError('Network error while updating automation.');
    } finally {
      setBusy(false);
    }
  };

  if (!state) return null;
  const active = state.status === 'ACTIVE' && state.autoAdvance;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
        active
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
          : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Sparkles
          className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-amber-400'}`}
          aria-hidden
        />
        <div className="min-w-0">
          <p className="font-semibold">
            {active ? 'Auto-pilot ON — schedule runs automatically' : 'Auto-pilot PAUSED'}
          </p>
          <p className="text-[11px] opacity-85">
            Next: {state.nextStep}
            {state.nextStepAt
              ? ` · ${new Date(state.nextStepAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`
              : ''}
          </p>
          {error && (
            <p role="alert" className="mt-1 text-[11px] text-rose-300">
              {error}
            </p>
          )}
        </div>
      </div>
      {canToggle && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void toggle()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950/80 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-900 disabled:opacity-50"
        >
          {state.autoAdvance ? (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden /> Pause auto-pilot
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden /> Resume auto-pilot
            </>
          )}
        </button>
      )}
    </div>
  );
}
