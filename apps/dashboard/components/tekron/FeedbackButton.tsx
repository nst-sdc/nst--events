'use client';
import ui from './participant.module.css';
import { ParticipantDialog } from './ParticipantDialog';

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
      const res = await tekronFetch(`/v1/me/feedback/${encodeURIComponent(eventId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, comment }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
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
    return <span className="text-xs font-medium text-emerald-400">Feedback submitted ✓</span>;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-sm font-medium text-[color:var(--accent)] hover:underline"
      >
        Rate Event
      </button>

      {open && (
        <ParticipantDialog
          label={`Feedback for ${eventTitle}`}
          onClose={() => setOpen(false)}
          locked={busy}
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="w-full max-w-md rounded-2xl border border-[var(--tekron-border-strong)] bg-[var(--panel)] p-6 text-zinc-100"
          >
            <h3 className="text-lg font-bold text-white">Event Feedback</h3>
            <p className="mt-1 text-sm text-[color:var(--muted)]">{eventTitle}</p>

            <div className={ui.rating} role="group" aria-label="Rating out of five">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  aria-pressed={star === rating}
                  disabled={busy}
                  type="button"
                  onClick={() => setRating(star)}
                  className={`rounded-lg px-3 py-2 text-sm font-bold ${
                    star <= rating
                      ? 'bg-[var(--accent)] text-zinc-950'
                      : 'bg-[var(--tekron-surface-raised)] text-[color:var(--muted)]'
                  }`}
                >
                  {star}★
                </button>
              ))}
            </div>

            <textarea
              aria-label="Optional comment"
              disabled={busy}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Optional comment about the event..."
              className="mt-4 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white"
            />
            {error && (
              <p role="alert" className="mt-2 text-sm text-red-300">
                {error}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => setOpen(false)}
                className="rounded-lg border border-[var(--tekron-border-strong)] px-3.5 py-2 text-sm font-semibold text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-[var(--highlight)] disabled:opacity-50"
              >
                {busy ? 'Submitting…' : 'Submit Feedback'}
              </button>
            </div>
          </form>
        </ParticipantDialog>
      )}
    </>
  );
}
