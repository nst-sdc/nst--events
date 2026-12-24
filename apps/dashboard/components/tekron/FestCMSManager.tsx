'use client';

import { toLocalInput, toISOOrNull } from '../../lib/tekron-time';
import React, { useCallback, useEffect, useState } from 'react';
import { tekronFetch } from '../../lib/tekron-fetch';

interface SponsorItem {
  id: string;
  name: string;
  logoUrl: string;
  link?: string | null;
  tier: string;
  sortOrder: number;
  visible: boolean;
}

interface ScheduleItem {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  venue?: string | null;
  sortOrder: number;
  visible: boolean;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
  sortOrder: number;
  visible: boolean;
}

export function FestCMSManager({ festSlug = 'tekron' }: { festSlug?: string }) {
  const [tab, setTab] = useState<'sponsors' | 'schedule' | 'faqs'>('sponsors');
  const [sponsors, setSponsors] = useState<SponsorItem[]>([]);
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'sponsors' | 'schedule' | 'faqs'; id: string } | null>(null);

  // Sponsor form state (create or edit)
  const [editSpId, setEditSpId] = useState<string | null>(null);
  const [spName, setSpName] = useState('');
  const [spLogo, setSpLogo] = useState('');
  const [spLink, setSpLink] = useState('');
  const [spTier, setSpTier] = useState('Gold');
  const [spOrder, setSpOrder] = useState('0');
  const [spVisible, setSpVisible] = useState(true);

  // Schedule form state (create or edit)
  const [editScId, setEditScId] = useState<string | null>(null);
  const [scTitle, setScTitle] = useState('');
  const [scStart, setScStart] = useState('');
  const [scEnd, setScEnd] = useState('');
  const [scVenue, setScVenue] = useState('');
  const [scOrder, setScOrder] = useState('0');
  const [scVisible, setScVisible] = useState(true);

  // FAQ form state (create or edit)
  const [editFqId, setEditFqId] = useState<string | null>(null);
  const [fqQuestion, setFqQuestion] = useState('');
  const [fqAnswer, setFqAnswer] = useState('');
  const [fqOrder, setFqOrder] = useState('0');
  const [fqVisible, setFqVisible] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await tekronFetch(`/v1/staff/fests/${festSlug}/cms`);
      if (res.status === 403) {
        setFeedback({ ok: false, text: 'Fest CMS management requires SRC role.' });
        return;
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setFeedback({ ok: false, text: d.detail || 'Failed to load Fest CMS data.' });
        return;
      }
      const data = await res.json();
      setSponsors(Array.isArray(data?.sponsors) ? data.sponsors : []);
      setSchedule(Array.isArray(data?.schedule) ? data.schedule : []);
      setFaqs(Array.isArray(data?.faqs) ? data.faqs : []);
    } catch {
      setFeedback({ ok: false, text: 'Failed to load Fest CMS data.' });
    } finally {
      setLoading(false);
    }
  }, [festSlug]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const resetSponsorForm = () => {
    setEditSpId(null);
    setSpName('');
    setSpLogo('');
    setSpLink('');
    setSpTier('Gold');
    setSpOrder('0');
    setSpVisible(true);
  };

  const resetScheduleForm = () => {
    setEditScId(null);
    setScTitle('');
    setScStart('');
    setScEnd('');
    setScVenue('');
    setScOrder('0');
    setScVisible(true);
  };

  const resetFaqForm = () => {
    setEditFqId(null);
    setFqQuestion('');
    setFqAnswer('');
    setFqOrder('0');
    setFqVisible(true);
  };

  const handleSaveSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const url = editSpId
        ? `/v1/staff/sponsors/${editSpId}`
        : `/v1/staff/fests/${festSlug}/sponsors`;
      const res = await tekronFetch(url, {
        method: editSpId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: spName.trim(),
          logoUrl: spLogo.trim(),
          link: spLink.trim() || null,
          tier: spTier.trim() || 'Partner',
          sortOrder: Number(spOrder) || 0,
          visible: spVisible,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setFeedback({ ok: false, text: d.detail || 'Failed to save sponsor' });
        return;
      }
      setFeedback({ ok: true, text: editSpId ? 'Sponsor updated.' : 'Sponsor added.' });
      resetSponsorForm();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const sDate = new Date(toISOOrNull(scStart) ?? NaN);
    const eDate = new Date(toISOOrNull(scEnd) ?? NaN);
    if (Number.isNaN(sDate.getTime()) || Number.isNaN(eDate.getTime()) || eDate <= sDate) {
      setFeedback({ ok: false, text: 'Schedule end time must be after start time.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const url = editScId
        ? `/v1/staff/schedule/${editScId}`
        : `/v1/staff/fests/${festSlug}/schedule`;
      const res = await tekronFetch(url, {
        method: editScId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: scTitle.trim(),
          startsAt: sDate.toISOString(),
          endsAt: eDate.toISOString(),
          venue: scVenue.trim() || null,
          sortOrder: Number(scOrder) || 0,
          visible: scVisible,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setFeedback({ ok: false, text: d.detail || 'Failed to save schedule item' });
        return;
      }
      setFeedback({ ok: true, text: editScId ? 'Schedule item updated.' : 'Schedule item added.' });
      resetScheduleForm();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveFAQ = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const url = editFqId
        ? `/v1/staff/faqs/${editFqId}`
        : `/v1/staff/fests/${festSlug}/faqs`;
      const res = await tekronFetch(url, {
        method: editFqId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: fqQuestion.trim(),
          answer: fqAnswer.trim(),
          sortOrder: Number(fqOrder) || 0,
          visible: fqVisible,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setFeedback({ ok: false, text: d.detail || 'Failed to save FAQ' });
        return;
      }
      setFeedback({ ok: true, text: editFqId ? 'FAQ updated.' : 'FAQ added.' });
      resetFaqForm();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (kind: 'sponsors' | 'schedule' | 'faqs', id: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await tekronFetch(`/v1/staff/${kind}/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setFeedback({ ok: false, text: d.detail || 'Failed to delete CMS item.' });
        return;
      }
      setConfirmDelete(null);
      setFeedback({ ok: true, text: 'Item removed.' });
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
        <h2 className="text-lg font-bold text-white">Fest Content Management (SRC)</h2>
        <div className="flex gap-2">
          {(['sponsors', 'schedule', 'faqs'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                tab === t ? 'bg-blue-600 text-white' : 'bg-zinc-950 text-zinc-400'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 text-xs ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-zinc-400">Loading CMS items…</p>
      ) : tab === 'sponsors' ? (
        <div className="space-y-4">
          <form onSubmit={handleSaveSponsor} className="grid gap-3 sm:grid-cols-6">
            <input
              required
              value={spName}
              onChange={(e) => setSpName(e.target.value)}
              placeholder="Sponsor Name"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <input
              required
              type="url"
              value={spLogo}
              onChange={(e) => setSpLogo(e.target.value)}
              placeholder="Logo URL"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="url"
              value={spLink}
              onChange={(e) => setSpLink(e.target.value)}
              placeholder="Website URL (optional)"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <input
              value={spTier}
              onChange={(e) => setSpTier(e.target.value)}
              placeholder="Tier (Gold)"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              value={spOrder}
              onChange={(e) => setSpOrder(e.target.value)}
              placeholder="Order"
              aria-label="Sponsor display order"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={spVisible}
                  onChange={(e) => setSpVisible(e.target.checked)}
                />
                Visible
              </label>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white"
              >
                {editSpId ? 'Save Sponsor' : 'Add Sponsor'}
              </button>
              {editSpId && (
                <button
                  type="button"
                  onClick={resetSponsorForm}
                  className="rounded-lg border border-zinc-700 px-2 py-2 text-xs text-zinc-300"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
          <ul className="divide-y divide-zinc-800 text-xs">
            {sponsors.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong className="text-white">{s.name}</strong> ({s.tier}) • Order #{s.sortOrder}{' '}
                  {!s.visible && <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-400">HIDDEN</span>}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditSpId(s.id);
                      setSpName(s.name);
                      setSpLogo(s.logoUrl);
                      setSpLink(s.link || '');
                      setSpTier(s.tier);
                      setSpOrder(String(s.sortOrder));
                      setSpVisible(s.visible);
                    }}
                    className="text-blue-400 hover:underline"
                  >
                    Edit
                  </button>
                  {confirmDelete?.id === s.id ? (
                    <button
                      type="button"
                      onClick={() => void handleDelete('sponsors', s.id)}
                      className="font-semibold text-red-400 hover:underline"
                    >
                      Confirm Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ kind: 'sponsors', id: s.id })}
                      className="text-red-300 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : tab === 'schedule' ? (
        <div className="space-y-4">
          <form onSubmit={handleSaveSchedule} className="grid gap-3 sm:grid-cols-6">
            <input
              required
              value={scTitle}
              onChange={(e) => setScTitle(e.target.value)}
              placeholder="Session Title"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <input
              required
              type="datetime-local" title="India Standard Time (IST)"
              value={scStart}
              onChange={(e) => setScStart(e.target.value)}
              aria-label="Schedule start time"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <input
              required
              type="datetime-local" title="India Standard Time (IST)"
              value={scEnd}
              onChange={(e) => setScEnd(e.target.value)}
              aria-label="Schedule end time"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <input
              value={scVenue}
              onChange={(e) => setScVenue(e.target.value)}
              placeholder="Venue"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              value={scOrder}
              onChange={(e) => setScOrder(e.target.value)}
              placeholder="Order"
              aria-label="Schedule display order"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={scVisible}
                  onChange={(e) => setScVisible(e.target.checked)}
                />
                Visible
              </label>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white"
              >
                {editScId ? 'Save Schedule' : 'Add Schedule'}
              </button>
              {editScId && (
                <button
                  type="button"
                  onClick={resetScheduleForm}
                  className="rounded-lg border border-zinc-700 px-2 py-2 text-xs text-zinc-300"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
          <ul className="divide-y divide-zinc-800 text-xs">
            {schedule.map((sc) => (
              <li key={sc.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong className="text-white">{sc.title}</strong> • {sc.venue || 'Campus'} • Order #{sc.sortOrder}{' '}
                  {!sc.visible && <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-400">HIDDEN</span>}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditScId(sc.id);
                      setScTitle(sc.title);
                      setScStart(toLocalInput(sc.startsAt));
                      setScEnd(toLocalInput(sc.endsAt));
                      setScVenue(sc.venue || '');
                      setScOrder(String(sc.sortOrder));
                      setScVisible(sc.visible);
                    }}
                    className="text-blue-400 hover:underline"
                  >
                    Edit
                  </button>
                  {confirmDelete?.id === sc.id ? (
                    <button
                      type="button"
                      onClick={() => void handleDelete('schedule', sc.id)}
                      className="font-semibold text-red-400 hover:underline"
                    >
                      Confirm Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ kind: 'schedule', id: sc.id })}
                      className="text-red-300 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleSaveFAQ} className="space-y-2">
            <input
              required
              value={fqQuestion}
              onChange={(e) => setFqQuestion(e.target.value)}
              placeholder="Question"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <div className="flex flex-wrap items-center gap-2">
              <input
                required
                value={fqAnswer}
                onChange={(e) => setFqAnswer(e.target.value)}
                placeholder="Answer"
                className="min-w-[200px] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                value={fqOrder}
                onChange={(e) => setFqOrder(e.target.value)}
                placeholder="Order"
                aria-label="FAQ display order"
                className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <label className="flex items-center gap-1 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={fqVisible}
                  onChange={(e) => setFqVisible(e.target.checked)}
                />
                Visible
              </label>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
              >
                {editFqId ? 'Save FAQ' : 'Add FAQ'}
              </button>
              {editFqId && (
                <button
                  type="button"
                  onClick={resetFaqForm}
                  className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
          <ul className="divide-y divide-zinc-800 text-xs">
            {faqs.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong className="text-white">{f.question}</strong> — {f.answer} • Order #{f.sortOrder}{' '}
                  {!f.visible && <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-400">HIDDEN</span>}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditFqId(f.id);
                      setFqQuestion(f.question);
                      setFqAnswer(f.answer);
                      setFqOrder(String(f.sortOrder));
                      setFqVisible(f.visible);
                    }}
                    className="text-blue-400 hover:underline"
                  >
                    Edit
                  </button>
                  {confirmDelete?.id === f.id ? (
                    <button
                      type="button"
                      onClick={() => void handleDelete('faqs', f.id)}
                      className="font-semibold text-red-400 hover:underline"
                    >
                      Confirm Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ kind: 'faqs', id: f.id })}
                      className="text-red-300 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
