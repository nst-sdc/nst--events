'use client';
import { useRef, useState } from 'react';
import { tekronFetch } from '@/lib/tekron-fetch';
import { StaffConfirmModal } from '../staff/ui';
import type { BroadcastRow } from './commandTypes';

const audiences = {
  ALL_REGISTERED: 'Everyone registered',
  NO_PPT_YET: 'Teams missing a presentation',
  R1_SUBMITTED: 'Round 1 submissions',
  SHORTLISTED: 'Shortlisted teams',
  R2_CONFIRMED: 'Confirmed for Round 2',
  NOT_FINAL_SUBMITTED: 'Teams missing a final submission',
  WINNERS: 'Winners',
};
type Props = {
  canSendAll?: boolean;
  edition: string;
  campus: { id: string; displayName: string };
  history: BroadcastRow[];
  refresh: () => Promise<void>;
};
export function BroadcastComposer({
  edition,
  campus,
  history,
  refresh,
  canSendAll = false,
}: Props) {
  const path = '/v1/staff/hackathons/' + encodeURIComponent(edition) + '/broadcasts';
  const [audience, setAudience] = useState<keyof typeof audiences>('NO_PPT_YET');
  const [all, setAll] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const scope = all ? 'All campuses' : campus.displayName;
  async function submit(send: boolean) {
    if (locked.current || (send && !preview)) return;
    locked.current = true;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      if (!send) {
        const params = new URLSearchParams({ audience });
        if (!all) params.set('campusId', campus.id);
        const response = await tekronFetch(path + '?' + params);
        const data = await response.json();
        if (!response.ok || !Number.isInteger(data.recipientCount))
          return setError(data.detail || 'Recipient count unavailable.');
        if (data.recipientCount < 1)
          return setError('No matching recipients. Check the audience and campus.');
        setPreview(data.recipientCount);
        return;
      }
      const body = JSON.stringify({
        campusId: all ? null : campus.id,
        audience,
        subject: subject.trim(),
        body: message.trim(),
      });
      if (attempt.current?.body !== body) attempt.current = { body, key: crypto.randomUUID() };
      const response = await tekronFetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': attempt.current.key },
        body,
      });
      const data = await response.json();
      if (!response.ok) return setError(data.detail || 'Unable to queue broadcast.');
      attempt.current = null;
      setSubject('');
      setMessage('');
      setNotice('Queued for ' + data.recipientCount + ' recipients. Delivery is pending.');
      try {
        await refresh();
      } catch {
        setError('History is unavailable. The broadcast is already queued.');
      }
    } catch {
      setError(
        send
          ? 'Confirmation unavailable. Retry the same message to check its status.'
          : 'Unable to count recipients. Try again.',
      );
    } finally {
      if (send) setPreview(null);
      locked.current = false;
      setBusy(false);
    }
  }
  const field = 'w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-sm';
  return (
    <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
      <h2 className="text-base font-semibold text-white">Targeted broadcast</h2>
      <fieldset disabled={busy} className="space-y-3">
        <label className="block text-sm">
          Audience
          <select
            className={field}
            value={audience}
            onChange={(e) => setAudience(e.target.value as keyof typeof audiences)}
          >
            {Object.entries(audiences).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {canSendAll && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
            Include all campuses
          </label>
        )}
        <p className="text-sm text-zinc-300">Sending to {scope}</p>
        <input
          className={field}
          aria-label="Subject"
          placeholder="Subject"
          maxLength={160}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
        <textarea
          className={field}
          aria-label="Message"
          placeholder="Message"
          rows={4}
          maxLength={4000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <button
          type="button"
          disabled={subject.trim().length < 3 || message.trim().length < 3}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white disabled:opacity-50"
          onClick={() => void submit(false)}
        >
          Review broadcast
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <StaffConfirmModal
        open={preview !== null}
        busy={busy}
        title={'Send to ' + preview + ' recipients?'}
        description={
          scope +
          ' · ' +
          audiences[audience] +
          ' · Email and in-app notifications. The count may change before sending.'
        }
        confirmLabel="Send broadcast"
        onClose={() => setPreview(null)}
        onConfirm={() => void submit(true)}
      >
        <strong className="block break-words">{subject}</strong>
        <p className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-sm">{message}</p>
      </StaffConfirmModal>
      {history.slice(0, 5).map((row) => (
        <p
          key={row.id}
          className="flex justify-between gap-2 border-t border-zinc-800 pt-3 text-xs"
        >
          <span>{row.subject}</span>
          <span>{row.recipientCount} queued</span>
        </p>
      ))}
    </section>
  );
}
