'use client';

import React, { useEffect, useRef, useState } from 'react';
import { tekronFetch } from '../../lib/tekron-fetch';

export function FeedbackButton({ eventId, eventTitle }: { eventId: string; eventTitle: string }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    let active = true;
    tekronFetch(`/v1/me/feedback/${encodeURIComponent(eventId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.submitted) setDone(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [eventId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || done) return;
    submittingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await tekronFetch(`/v1/me/feedback/${eventId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, comment }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.code === 'FEEDBACK_ALREADY_SUBMITTED') {
          setDone(true);
          setOpen(false);
          return;
        }
        setError(data?.detail || data?.title || 'Could not submit feedback');
        return;
      }
      setDone(true);
      setOpen(false);
    } catch {
      setError('Network error while submitting feedback.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  if (done) {
    return <span className="text-[11px] font-medium text-emerald-400">Feedback submitted ✓</span>;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs font-medium text-amber-400 hover:underline"
      >
        Rate Event
      </button>

      {open && (
        <div role="dialog" aria-modal="true" aria-label={`Feedback for ${eventTitle}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={(e) => void handleSubmit(e)} className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-6 text-zinc-100">
            <h3 className="text-lg font-bold text-white">Event Feedback</h3>
            <p className="mt-1 text-xs text-zinc-400">{eventTitle}</p>

            <div className="mt-4 flex gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className={`rounded-lg px-3 py-2 text-sm font-bold ${
                    star <= rating ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {star}★
                </button>
              ))}
            </div>

            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Optional comment about the event..."
              className="mt-4 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
            {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
            <div className="mt-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-semibold text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {busy ? 'Submitting…' : 'Submit Feedback'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
