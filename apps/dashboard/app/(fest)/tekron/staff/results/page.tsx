'use client';

import { StaffConfirmModal } from '@/components/tekron/staff/ui';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface StaffEvent {
  id: string;
  title: string;
  registrationType?: string;
  festVisibility?: string;
  departmentName?: string | null;
}

interface ResultEntry {
  id?: string;
  placement: number | null;
  label: string;
  userId: string;
  userName?: string | null;
  teamId: string;
  teamName?: string | null;
  points: number;
  prizeNote: string;
  prizeHandedOver?: boolean;
  handoverNote?: string | null;
}

interface ResultGroup {
  id: string;
  kind: 'SHORTLIST' | 'FINAL';
  status: string;
  revision?: string;
  version: number;
  publishedAt?: string | null;
  entries: Array<{
    id: string;
    placement: number | null;
    label?: string | null;
    userId?: string | null;
    userName?: string | null;
    teamId?: string | null;
    teamName?: string | null;
    points: number;
    prizeNote?: string | null;
    prizeHandedOver: boolean;
    handoverNote?: string | null;
  }>;
}

interface EligiblePerson {
  userId: string;
  fullName: string;
  email: string;
}

interface EligibleTeam {
  teamId: string;
  teamName: string;
  joinCode: string;
}

export default function TekronStaffResultsPage() {
  const [events, setEvents] = useState<StaffEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [kind, setKind] = useState<'SHORTLIST' | 'FINAL'>('SHORTLIST');

  const [results, setResults] = useState<ResultGroup[]>([]);
  const [people, setPeople] = useState<EligiblePerson[]>([]);
  const [teams, setTeams] = useState<EligibleTeam[]>([]);
  const [draftEntries, setDraftEntries] = useState<ResultEntry[]>([]);

  const [loading, setLoading] = useState(true);
  const [resultsReady, setResultsReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [eligible, setEligible] = useState<number | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [handoverNotes, setHandoverNotes] = useState<Record<string, string>>({});
  const [adjUserId, setAdjUserId] = useState('');
  const [adjPoints, setAdjPoints] = useState('0');
  const [adjReason, setAdjReason] = useState('');
  const [adjBusy, setAdjBusy] = useState(false);

  useEffect(() => {
    let active = true;
    tekronFetch('/v1/fests/tekron')
      .then(async (res) => {
        const festId = res.ok ? (await res.json())?.fest?.id : null;
        if (!active || !festId) throw new Error('Fest unavailable');
        return tekronFetch(`/v1/staff/events?festId=${encodeURIComponent(festId)}`);
      })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setError('Unable to load authorized staff events.');
          return;
        }
        const data = await res.json();
        const list: StaffEvent[] = Array.isArray(data?.events) ? data.events : [];
        setEvents(list);
        const params = new URLSearchParams(window.location.search);
        const requested = params.get('eventId');
        if (requested && !list.some((e) => e.id === requested))
          setError('This event is unavailable.');
        else if (list.length) setSelectedEventId(requested || list[0].id);
        if (params.get('kind') === 'FINAL') setKind('FINAL');
      })
      .catch(() => {
        if (active) setError('Network error while loading events.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const [reloadTick, setReloadTick] = useState(0);

  const fetchEventResults = useCallback(() => {
    setResultsReady(false);
    setReloadTick((t) => t + 1);
  }, []);

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId || !adjUserId || !adjReason.trim()) return;
    const pts = Number(adjPoints);
    if (!Number.isInteger(pts) || pts === 0) {
      setError('Points adjustment must be a non-zero integer.');
      return;
    }
    setAdjBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch('/v1/staff/points/adjust', {
        method: 'POST',
        body: JSON.stringify({
          eventId: selectedEventId,
          userId: adjUserId,
          points: pts,
          reason: adjReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.detail || data?.title || 'Failed to adjust points (SRC role required).');
        return;
      }
      setNotice(`Adjusted points by ${pts > 0 ? `+${pts}` : pts} for participant.`);
      setAdjPoints('0');
      setAdjReason('');
    } catch {
      setError('Network error while adjusting points.');
    } finally {
      setAdjBusy(false);
    }
  };

  const changeEvent = (id: string) => {
    setResultsReady(false);
    setSelectedEventId(id);
    setResults([]);
    setDraftEntries([]);
    setPeople([]);
    setTeams([]);
    setNotice(null);
    setConfirmWithdraw(false);
    setWithdrawReason('');
  };

  useEffect(() => {
    if (!selectedEventId) return;
    let active = true;
    tekronFetch(`/v1/staff/events/${selectedEventId}/results`)
      .then(async (res) => {
        if (!active) return;
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(data?.detail || data?.title || 'Failed to load results.');
          return;
        }
        setError(null);
        const groups: ResultGroup[] = Array.isArray(data?.results) ? data.results : [];
        setResults(groups);
        setResultsReady(true);
        setDirty(false);
        setPeople(Array.isArray(data?.eligiblePeople) ? data.eligiblePeople : []);
        setTeams(Array.isArray(data?.eligibleTeams) ? data.eligibleTeams : []);
        const activeGroup = groups.find((g) => g.kind === kind);
        setDraftEntries(
          activeGroup
            ? activeGroup.entries.map((e) => ({
                id: e.id,
                placement: e.placement,
                label: e.label ?? '',
                userId: e.userId ?? '',
                userName: e.userName,
                teamId: e.teamId ?? '',
                teamName: e.teamName,
                points: e.points,
                prizeNote: e.prizeNote ?? '',
                prizeHandedOver: e.prizeHandedOver,
                handoverNote: e.handoverNote,
              }))
            : [],
        );
      })
      .catch(() => {
        if (active) setError('Network error while loading event results.');
      });
    return () => {
      active = false;
    };
  }, [selectedEventId, kind, reloadTick]);

  const activeGroup = results.find((g) => g.kind === kind);
  const addEntry = () => {
    setDirty(true);
    setDraftEntries((prev) => [
      ...prev,
      {
        placement: prev.length + 1,
        label: `Rank ${prev.length + 1}`,
        userId: '',
        teamId: '',
        points: kind === 'FINAL' ? Math.max(0, 100 - prev.length * 25) : 0,
        prizeNote: '',
      },
    ]);
  };

  const handleSaveDraft = async () => {
    if (!selectedEventId || !resultsReady || busy) return;
    if (
      !draftEntries.length ||
      draftEntries.some(
        (entry) =>
          Boolean(entry.userId) === Boolean(entry.teamId) ||
          !Number.isInteger(entry.points) ||
          entry.points < 0 ||
          (entry.placement !== null && (!Number.isInteger(entry.placement) || entry.placement < 1)),
      )
    ) {
      setError(
        'Choose one participant or team per row, a positive whole rank and non-negative whole points.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        revision: activeGroup?.revision ?? 'new',
        entries: draftEntries.map((e) => ({
          placement: e.placement,
          label: e.label.trim() || null,
          userId: e.userId || null,
          teamId: e.teamId || null,
          points: Number(e.points) || 0,
          prizeNote: e.prizeNote.trim() || null,
        })),
      };
      const res = await tekronFetch(`/v1/staff/events/${selectedEventId}/results/${kind}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || data?.title || 'Failed to save draft.');
        return;
      }
      setNotice(`${kind} draft saved.`);
      await fetchEventResults();
    } catch {
      setError('Network error while saving draft.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (dirty || activeGroup?.status !== 'DRAFT') return;
    if (!selectedEventId || !resultsReady || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/events/${selectedEventId}/results/${kind}/publish`, {
        headers: activeGroup.revision
          ? { 'If-Match': JSON.stringify(activeGroup.revision) }
          : undefined,
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || data?.title || 'Failed to publish results.');
        return;
      }
      setNotice(
        kind === 'FINAL'
          ? 'FINAL results published! Points awarded and WINNER certificates issued.'
          : 'SHORTLIST results published.',
      );
      await fetchEventResults();
    } catch {
      setError('Network error while publishing results.');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async () => {
    if (!selectedEventId || !resultsReady || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(
        `/v1/staff/events/${selectedEventId}/results/${kind}/withdraw`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: withdrawReason.trim() || 'Withdrawn by event staff' }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || data?.title || 'Failed to withdraw results.');
        return;
      }
      setConfirmWithdraw(false);
      setWithdrawReason('');
      setNotice(
        `${kind} results withdrawn. Associated result points and winner certificates updated.`,
      );
      await fetchEventResults();
    } catch {
      setError('Network error while withdrawing results.');
    } finally {
      setBusy(false);
    }
  };

  const handleIssueParticipationCerts = async (issue = false) => {
    if (!selectedEventId || !resultsReady || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (!issue) {
        const res = await tekronFetch(`/v1/staff/events/${selectedEventId}/certificates/preview`);
        const data = await res.json();
        if (!res.ok || !Number.isInteger(data.eligible))
          return setError(data.detail || 'Could not check eligibility.');
        if (!data.eligible) return setNotice('No new participation certificates are due.');
        setEligible(data.eligible);
        return;
      }
      const res = await tekronFetch(`/v1/staff/events/${selectedEventId}/certificates/issue`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || data?.title || 'Failed to issue participation certificates.');
        return;
      }
      setNotice(
        `Issued ${data?.issued ?? 0} new participation certificates to eligible participants.`,
      );
    } catch {
      setError('Certificate request could not be confirmed. Check eligibility again.');
    } finally {
      if (issue) setEligible(null);
      setBusy(false);
    }
  };

  const toggleHandover = async (entryId: string, nextValue: boolean) => {
    if (!selectedEventId || !resultsReady || busy) return;
    const note = (handoverNotes[entryId] || '').trim();
    if (nextValue && !note) {
      setError(
        'Please enter a handover note (e.g. receipt number or desk verifier) before marking handed over.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await tekronFetch(
        `/v1/staff/events/${selectedEventId}/results/entries/${entryId}/handover`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prizeHandedOver: nextValue,
            note: note || 'Marked pending',
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || data?.title || 'Failed to update prize handover.');
        return;
      }
      setHandoverNotes((prev) => ({ ...prev, [entryId]: '' }));
      setNotice(nextValue ? 'Prize marked as handed over.' : 'Prize reset to pending.');
      await fetchEventResults();
    } catch {
      setError('Network error while updating prize handover.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="bg-zinc-950 px-6 py-10 text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <Link
              href="/tekron/staff"
              className="text-xs font-medium text-blue-400 hover:underline"
            >
              ← Back to Staff Portal
            </Link>
            <h1 className="mt-1 text-2xl font-extrabold text-white">
              Results, Certificates &amp; Prizes
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Publish SHORTLIST/FINAL results from checked-in participants, award points, issue
              certificates, and track prize handovers.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || !resultsReady || !selectedEventId}
            title="Issues participation certificates to checked-in attendees and hackathon teams who submitted at least Round 1 PPT."
            onClick={() => void handleIssueParticipationCerts()}
            className="rounded-lg border border-blue-500/40 bg-blue-600/15 px-3.5 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-600/25 disabled:opacity-50"
          >
            Review participation certificates
          </button>
        </div>

        <StaffConfirmModal
          open={eligible !== null}
          busy={busy}
          title={'Issue ' + eligible + ' participation certificates?'}
          description={
            (events.find((e) => e.id === selectedEventId)?.title ?? 'Selected event') +
            ' · Includes checked-in attendees and registered hackathon team members with a submitted Round 1 presentation. Existing certificates are excluded. Eligibility is checked again when issuing.'
          }
          confirmLabel="Issue certificates"
          onClose={() => setEligible(null)}
          onConfirm={() => void handleIssueParticipationCerts(true)}
        />
        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {notice}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-zinc-400">Loading authorized events…</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Select event"
                value={selectedEventId}
                disabled={busy}
                onChange={(e) => changeEvent(e.target.value)}
                className="min-w-[260px] rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} {ev.departmentName ? `(${ev.departmentName})` : ''}
                  </option>
                ))}
              </select>

              <div className="flex rounded-lg bg-zinc-900 p-1">
                {(['SHORTLIST', 'FINAL'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (kind !== tab) {
                        setDraftEntries([]);
                        setNotice(null);
                        setConfirmWithdraw(false);
                        setWithdrawReason('');
                        setResultsReady(false);
                        setKind(tab);
                      }
                    }}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                      kind === tab ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {activeGroup && (
                <span className="rounded-full bg-zinc-800 px-3 py-1 text-xs font-semibold text-zinc-200">
                  Status: {activeGroup.status} (v{activeGroup.version})
                </span>
              )}
              <span className="text-xs text-zinc-500">
                Checked-in eligible: {people.length} participants • {teams.length} teams
              </span>
            </div>

            {!selectedEventId ? (
              <p>No events available for results.</p>
            ) : !resultsReady ? (
              error ? (
                <button type="button" onClick={fetchEventResults}>
                  Retry
                </button>
              ) : (
                <p>Loading results…</p>
              )
            ) : (
              <>
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4">
                  <fieldset
                    className="min-w-0 space-y-4"
                    disabled={busy || activeGroup?.status === 'PUBLISHED'}
                    onChange={() => setDirty(true)}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-bold text-white">{kind} Result Entries</h2>
                      <button
                        type="button"
                        onClick={addEntry}
                        className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                      >
                        + Add Row
                      </button>
                    </div>

                    {draftEntries.length === 0 ? (
                      <p className="text-xs text-zinc-400">
                        No entries yet. Click “+ Add Row” to add checked-in participants or teams.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {draftEntries.map((entry, idx) => (
                          <div
                            key={entry.id ?? `new-${idx}`}
                            className="grid gap-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3 md:grid-cols-6"
                          >
                            <input
                              type="number"
                              min={1}
                              aria-label={`Rank row ${idx + 1}`}
                              value={entry.placement ?? ''}
                              onChange={(e) => {
                                const val = e.target.value ? Number(e.target.value) : null;
                                setDraftEntries((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, placement: val } : r)),
                                );
                              }}
                              placeholder="Rank"
                              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={entry.label}
                              onChange={(e) =>
                                setDraftEntries((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, label: e.target.value } : r,
                                  ),
                                )
                              }
                              placeholder="Award Label"
                              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                            />
                            <select
                              aria-label={`Participant row ${idx + 1}`}
                              value={entry.userId}
                              onChange={(e) =>
                                setDraftEntries((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, userId: e.target.value, teamId: '' } : r,
                                  ),
                                )
                              }
                              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                            >
                              <option value="">Participant (optional)</option>
                              {people.map((p) => (
                                <option key={p.userId} value={p.userId}>
                                  {p.fullName}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={`Team row ${idx + 1}`}
                              value={entry.teamId}
                              onChange={(e) =>
                                setDraftEntries((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, teamId: e.target.value, userId: '' } : r,
                                  ),
                                )
                              }
                              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                            >
                              <option value="">Team (optional)</option>
                              {teams.map((t) => (
                                <option key={t.teamId} value={t.teamId}>
                                  {t.teamName} ({t.joinCode})
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={0}
                              value={entry.points}
                              onChange={(e) =>
                                setDraftEntries((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, points: Number(e.target.value) } : r,
                                  ),
                                )
                              }
                              placeholder="Points"
                              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                            />
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={entry.prizeNote}
                                onChange={(e) =>
                                  setDraftEntries((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, prizeNote: e.target.value } : r,
                                    ),
                                  )
                                }
                                placeholder="Prize note"
                                className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setDirty(true);
                                  setDraftEntries((prev) => prev.filter((_, i) => i !== idx));
                                }}
                                className="text-xs text-red-400 hover:underline"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </fieldset>
                  {dirty && <p role="status">Save your changes before publishing.</p>}
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      disabled={busy || activeGroup?.status === 'PUBLISHED'}
                      onClick={() => void handleSaveDraft()}
                      className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={busy || dirty || activeGroup?.status !== 'DRAFT'}
                      onClick={() => void handlePublish()}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      Publish {kind}
                    </button>
                    {activeGroup?.status === 'PUBLISHED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmWithdraw(true)}
                        className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                      >
                        Withdraw {kind}
                      </button>
                    )}
                  </div>
                </div>

                {activeGroup?.status === 'PUBLISHED' && activeGroup.entries.length > 0 && (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
                    <h2 className="text-sm font-bold text-white">
                      Prize Handover Checklist ({kind})
                    </h2>
                    <div className="mt-3 divide-y divide-zinc-800 text-xs">
                      {activeGroup.entries.map((e) => (
                        <div
                          key={e.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <p className="font-semibold text-white">
                              {e.label || `Rank #${e.placement ?? '-'}`} —{' '}
                              {e.userName || e.teamName || 'Entry'}
                            </p>
                            <p className="text-zinc-400">
                              {e.prizeNote || 'No prize note'} • {e.points} pts
                              {e.handoverNote ? ` • ${e.handoverNote}` : ''}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {!e.prizeHandedOver && (
                              <input
                                type="text"
                                aria-label={`Handover note for ${e.userName || e.teamName || 'Entry'}`}
                                placeholder="Handover note / receipt ref"
                                value={handoverNotes[e.id] || ''}
                                onChange={(ev) =>
                                  setHandoverNotes((prev) => ({ ...prev, [e.id]: ev.target.value }))
                                }
                                className="w-48 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                              />
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void toggleHandover(e.id, !e.prizeHandedOver)}
                              className={`rounded-md px-3 py-1.5 font-semibold disabled:opacity-50 ${
                                e.prizeHandedOver
                                  ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                                  : 'border border-zinc-700 text-zinc-200 hover:bg-zinc-800'
                              }`}
                            >
                              {e.prizeHandedOver ? 'Handed Over ✓' : 'Mark Handed Over'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {people.length > 0 && (
              <form
                onSubmit={handleAdjustPoints}
                className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-3"
              >
                <div>
                  <h2 className="text-sm font-bold text-white">Manual Points Adjustment (SRC)</h2>
                  <p className="text-xs text-zinc-400">
                    Add or deduct leaderboard points for a participant in this event with an audited reason.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <select
                    required
                    aria-label="Participant for points adjustment"
                    value={adjUserId}
                    onChange={(e) => setAdjUserId(e.target.value)}
                    className="flex-1 min-w-[220px] rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="">Select participant…</option>
                    {people.map((p) => (
                      <option key={p.userId} value={p.userId}>
                        {p.fullName} ({p.email})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    required
                    step={1}
                    aria-label="Points delta"
                    value={adjPoints}
                    onChange={(e) => setAdjPoints(e.target.value)}
                    placeholder="e.g. 50 or -20"
                    className="w-28 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    aria-label="Adjustment reason"
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="Reason for adjustment"
                    className="flex-1 min-w-[200px] rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={adjBusy || !adjUserId || !adjReason.trim()}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    {adjBusy ? 'Adjusting…' : 'Adjust Points'}
                  </button>
                </div>
              </form>
            )}
              </>
            )}
          </>
        )}

        {confirmWithdraw && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          >
            <div className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-6">
              <h2 className="text-lg font-bold text-white">Withdraw {kind} Results?</h2>
              <p className="mt-2 text-xs text-zinc-400">
                Withdrawing FINAL results reverses awarded RESULT points and revokes associated
                WINNER certificates.
              </p>
              <input
                type="text"
                value={withdrawReason}
                onChange={(e) => setWithdrawReason(e.target.value)}
                placeholder="Reason for withdrawal"
                className="mt-4 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
              <div className="mt-5 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmWithdraw(false)}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleWithdraw()}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
                >
                  Confirm Withdraw
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
