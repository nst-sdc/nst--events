'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Lock, ShieldAlert } from 'lucide-react';
import { tekronFetch } from '../../../../../lib/tekron-fetch';
import { tekronSignInUrl } from '../../../../../lib/tekron-sign-in';
import {
  computeLocalTotal,
  ScoreSheetDrawer,
  type JudgeQueueItem,
  type RubricDef,
} from '../../../../../components/tekron/hackathon/ScoreSheetDrawer';

interface JudgeAssignment {
  id: string;
  editionId: string;
  campusId: string;
  campusName: string;
  round: string;
  coiDeclared: boolean;
  coiHasConflict: boolean;
  pendingCount: number;
  doneCount: number;
}

export default function StaffJudgingPage() {
  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready'>(
    'loading',
  );
  const [assignments, setAssignments] = useState<JudgeAssignment[]>([]);
  const [selected, setSelected] = useState<JudgeAssignment | null>(null);
  const [rubric, setRubric] = useState<RubricDef | null>(null);
  const [items, setItems] = useState<JudgeQueueItem[]>([]);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [savingField, setSavingField] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [coiNote, setCoiNote] = useState('');
  const [coiConflict, setCoiConflict] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'SUBMITTED'>('ALL');
  const pending = useRef(false);
  const [err, setErr] = useState<string | null>(null);

  const loadAssignments = useCallback(async (signal?: AbortSignal) => {
    const festRes = await tekronFetch('/v1/fests/tekron', { signal });
    if (!festRes.ok) {
      setAuthState('forbidden');
      return;
    }
    const festId = (await festRes.json())?.fest?.id;
    const roleRes = await tekronFetch(`/v1/staff/me/roles?festId=${encodeURIComponent(festId ?? '')}`);
    if (roleRes.status === 401) {
      setAuthState('unauthenticated');
      return;
    }
    if (!roleRes.ok) {
      setAuthState('forbidden');
      return;
    }
    const myCaps = (await roleRes.json())?.capabilities ?? {};
    if (!myCaps['hackathon.score_submission']) {
      setAuthState('forbidden');
      return;
    }
    setAuthState('ready');
    const res = await tekronFetch('/v1/judging/my-assignments', { signal });
    if (!res.ok) {
      setErr('Could not load assignments.');
      return;
    }
    const list = ((await res.json())?.assignments as JudgeAssignment[]) ?? [];
    if (signal?.aborted) return;
    const preferred = new URLSearchParams(location.search).get('assignmentId');
    setAssignments(list);
    setSelected(list.find((a) => a.id === preferred) ?? list[0] ?? null);
  }, []);

  const loadQueue = useCallback(async (a: JudgeAssignment, signal: AbortSignal) => {
    if (!a.coiDeclared || a.coiHasConflict) {
      setItems([]);
      setRubric(null);
      return;
    }
    const res = await tekronFetch(
      `/v1/judging/queue?editionId=${encodeURIComponent(a.editionId)}&round=${encodeURIComponent(a.round)}&assignmentId=${a.id}`,
      { signal },
    );
    if (!res.ok) {
      setErr('Could not load judging queue.');
      return;
    }
    const json = await res.json();
    if (signal.aborted) return;
    setRubric(json.rubric);
    setItems(json.items ?? []);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        await loadAssignments(controller.signal);
      } catch {
        if (!controller.signal.aborted) {
          setAuthState('ready');
          setErr('Could not load judge assignments.');
        }
      }
    }
    void refresh();
    return () => controller.abort();
  }, [loadAssignments]);

  useEffect(() => {
    const controller = new AbortController();
    async function refreshQueue() {
      if (!selected) return;
      try {
        await loadQueue(selected, controller.signal);
      } catch {
        if (!controller.signal.aborted) setErr('Could not load judging queue.');
      }
    }
    void refreshQueue();
    return () => controller.abort();
  }, [selected, loadQueue]);

  const declareCOI = async (a: JudgeAssignment) => {
    const res = await tekronFetch(`/v1/judging/assignments/${a.id}/coi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hasConflict: coiConflict, note: coiNote }),
    });
    if (!res.ok) {
      setErr('Failed to submit COI declaration.');
      return;
    }
    const updated = { ...a, coiDeclared: true, coiHasConflict: coiConflict };
    setSelected(updated);
    setAssignments((prev) => prev.map((x) => (x.id === a.id ? updated : x)));
    setItems([]);
    setRubric(null);
  };

  const ranks = useMemo(() => {
    if (!rubric) return new Map<string, { rank: number; tied: boolean }>();
    const scored = items
      .map((it) => ({ id: it.teamId, total: it.weightedTotal ?? computeLocalTotal(rubric, it.scores) }))
      .filter((x): x is { id: string; total: number } => x.total !== null)
      .sort((a, b) => b.total - a.total);
    const counts = new Map<number, number>();
    for (const s of scored) counts.set(s.total, (counts.get(s.total) ?? 0) + 1);
    const map = new Map<string, { rank: number; tied: boolean }>();
    scored.forEach((s, idx) => {
      map.set(s.id, {
        rank: idx > 0 && scored[idx - 1].total === s.total ? map.get(scored[idx - 1].id)!.rank : idx + 1,
        tied: (counts.get(s.total) ?? 0) > 1,
      });
    });
    return map;
  }, [items, rubric]);

  const handleSaveField = async (
    item: JudgeQueueItem,
    payload: { field: string; score?: number | null; text?: string; eligibilityPass?: boolean | null },
  ) => {
    if (pending.current) return;
    pending.current = true;
    setSavingField(payload.field);
    setErr(null);
    try {
      const res = await tekronFetch(`/v1/judging/evaluations/${item.teamId}/${item.round}/field`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErr(j.detail || 'Save failed.');
        return;
      }
      const out = await res.json();
      setItems((prev) =>
        prev.map((it) => {
          if (it.teamId !== item.teamId) return it;
          const nextScores = { ...it.scores };
          if (payload.field !== 'overallComment' && payload.field !== 'eligibilityPass') {
            if (payload.score == null) delete nextScores[payload.field];
            else nextScores[payload.field] = payload.score;
          }
          return {
            ...it,
            scores: nextScores,
            weightedTotal: out.weightedTotal,
            revision: out.revision,
            evaluationId: out.evaluationId,
            overallComment:
              payload.field === 'overallComment' ? (payload.text ?? '') : it.overallComment,
            eligibilityPass:
              payload.field === 'eligibilityPass'
                ? (payload.eligibilityPass ?? null)
                : it.eligibilityPass,
          };
        }),
      );
    } catch {
      setErr('Save failed. Retry the edit before submitting.');
    } finally {
      pending.current = false;
      setSavingField(null);
    }
  };

  const handleSubmitSheet = async (item: JudgeQueueItem) => {
    if (pending.current) return;
    pending.current = true;
    setSubmitting(true);
    setErr(null);
    try {
      const res = await tekronFetch(`/v1/judging/evaluations/${item.teamId}/${item.round}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: item.revision }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErr(j.detail || 'Submit failed.');
        return;
      }
      const out = await res.json();
      setItems((prev) =>
        prev.map((it) =>
          it.teamId === item.teamId
            ? { ...it, status: 'SUBMITTED', weightedTotal: out.weightedTotal }
            : it,
        ),
      );
    } catch {
      setErr('Unable to confirm submission. Reload this assignment.');
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      const locked = it.status === 'SUBMITTED' || it.status === 'LOCKED';
      if (statusFilter === 'PENDING' && locked) return false;
      if (statusFilter === 'SUBMITTED' && !locked) return false;
      if (q && !it.displayLabel.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, search, statusFilter]);

  const activeItem = activeIdx != null ? (items[activeIdx] ?? null) : null;
  const nextUnscoredIdx = (() => {
    if (activeIdx == null || !rubric) return null;
    for (let i = activeIdx + 1; i < items.length; i++) {
      if (items[i].status !== 'SUBMITTED' && items[i].status !== 'LOCKED') return i;
    }
    return null;
  })();

  if (authState === 'loading') {
    return (
      <main className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-zinc-400">
        Verifying judge access…
      </main>
    );
  }
  if (authState === 'unauthenticated') {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center text-zinc-100">
        <Lock className="mx-auto h-10 w-10 text-indigo-400" />
        <h1 className="mt-4 text-2xl font-bold text-white">Judge sign-in required</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Sign in with the Google account assigned the JUDGE role.
        </p>
        <Link
          href={tekronSignInUrl('/tekron/staff/judging')}
          className="mt-6 inline-flex rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Sign in to Tekron
        </Link>
      </main>
    );
  }
  if (authState === 'forbidden') {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center text-zinc-100">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
        <h1 className="mt-4 text-2xl font-bold text-white">403 — Judges Only</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Only accounts explicitly assigned the <strong>JUDGE</strong> role can open the judging
          workbench.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 text-zinc-100">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Hackathon Judging Workbench</h1>
          <p className="text-sm text-zinc-400">
            Per-field auto-save rubric scoring · isolated score audit · COI enforced
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {assignments.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                if (selected?.id === a.id) return;
                const url = new URL(location.href);
                url.searchParams.set('assignmentId', a.id);
                history.replaceState(null, '', url);
                setSelected(a);
                setActiveIdx(null);
                setItems([]);
                setRubric(null);
                setCoiNote('');
                setCoiConflict(false);
                setErr(null);
              }}
              className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                selected?.id === a.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {a.campusName} · {a.round === 'ROUND_1_PPT' ? 'R1' : 'R2'} ({a.doneCount}/
              {a.doneCount + a.pendingCount})
            </button>
          ))}
        </div>
      </header>

      {err && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm text-rose-200">
          {err}
        </div>
      )}

      {!selected ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
          No active judging assignments found for your account yet.
        </div>
      ) : selected.coiHasConflict ? (
        <p role="status">Conflict recorded. Contact the organizer for reassignment.</p>
      ) : !selected.coiDeclared ? (
        <section className="max-w-xl space-y-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6">
          <div className="flex items-center gap-2 font-semibold text-amber-200">
            <ShieldAlert className="h-5 w-5" /> Conflict of Interest Declaration Required
          </div>
          <p className="text-xs text-amber-100/90">
            Before viewing submissions for {selected.campusName} ({selected.round}), declare any personal
            or team conflicts.
          </p>
          <label className="flex items-center gap-2 text-sm text-white">
            <input
              type="checkbox"
              checked={coiConflict}
              onChange={(e) => setCoiConflict(e.target.checked)}
            />
            I have a potential conflict of interest with one or more teams
          </label>
          <textarea
            rows={2}
            value={coiNote}
            onChange={(e) => setCoiNote(e.target.value)}
            placeholder="Optional note (team name or relationship)…"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm text-white"
          />
          <button
            type="button"
            onClick={() => void declareCOI(selected)}
            className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500"
          >
            Confirm Declaration & Open Queue
          </button>
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
          <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-950/40 p-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team…"
              className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white placeholder-zinc-500"
            />
            {(['ALL', 'PENDING', 'SUBMITTED'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  statusFilter === f
                    ? 'bg-indigo-600 text-white'
                    : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800'
                }`}
              >
                {f === 'ALL' ? `All (${items.length})` : f}
              </button>
            ))}
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 bg-zinc-950/60 text-xs uppercase tracking-wide text-zinc-400">
              <tr>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-zinc-400">
                    No matching teams in this queue.
                  </td>
                </tr>
              ) : (
                filteredItems.map((it) => {
                  const idx = items.findIndex((x) => x.teamId === it.teamId);
                  const r = ranks.get(it.teamId);
                  const locked = it.status === 'SUBMITTED' || it.status === 'LOCKED';
                  return (
                    <tr key={it.teamId} className="hover:bg-zinc-800/40">
                      <td className="px-4 py-3 font-medium text-white">{it.displayLabel}</td>
                      <td className="px-4 py-3 text-xs">
                        {locked ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300">
                            <Lock className="h-3 w-3" /> {it.status}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-zinc-800 px-2.5 py-0.5 text-zinc-300">
                            {it.status}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold tabular-nums">
                        {it.weightedTotal ??
                          (rubric ? computeLocalTotal(rubric, it.scores) : null) ??
                          '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-400">
                        {r ? `#${r.rank}${r.tied ? ' (tied)' : ''}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setActiveIdx(idx)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                        >
                          {locked ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                          {locked ? 'View Sheet' : 'Score'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </section>
      )}

      {rubric && (
        <ScoreSheetDrawer
          key={activeItem ? activeItem.round + activeItem.teamId : 'closed'}
          saveError={err}
          item={activeItem}
          rubric={rubric}
          rank={activeItem ? (ranks.get(activeItem.teamId)?.rank ?? null) : null}
          tied={activeItem ? ranks.get(activeItem.teamId)?.tied : false}
          savingField={savingField}
          submitting={submitting}
          onSaveField={handleSaveField}
          onSubmitSheet={handleSubmitSheet}
          onClose={() => {
            setActiveIdx(null);
            setErr(null);
          }}
          onPrev={activeIdx != null && activeIdx > 0 ? () => setActiveIdx(activeIdx - 1) : null}
          onNext={
            activeIdx != null && activeIdx < items.length - 1 ? () => setActiveIdx(activeIdx + 1) : null
          }
          onNextUnscored={nextUnscoredIdx != null ? () => setActiveIdx(nextUnscoredIdx) : null}
        />
      )}
    </main>
  );
}
