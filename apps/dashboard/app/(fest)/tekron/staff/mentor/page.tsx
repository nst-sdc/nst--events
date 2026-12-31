'use client';

import { useWorkspace, type Workspace } from '@/components/tekron/staff/workspace';
import { initialParam } from '@/components/tekron/staff/Pages';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Hand, Headphones, RefreshCw } from 'lucide-react';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

import {
  StaffEmptyState,
  StaffKpiCard,
  StaffPageHeader,
  StaffStatusBadge,
} from '../../../../../components/tekron/staff/ui';

interface MentorReq {
  id: string;
  teamName: string;
  category: string;
  summary: string;
  tableLocation: string;
  status: string;
  mentorName: string;
  mine: boolean;
  resolutionNote: string;
  createdAt: string;
}

const CAT_BADGE: Record<string, string> = {
  AGENT_FRAMEWORK: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  ARCHITECTURE: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  API_CLOUD: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  DEBUGGING: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  PITCH: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  OTHER: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
};

function timeAgo(iso: string) {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diff < 1) return 'Just now';
  if (diff < 60) return `${diff}m ago`;
  return `${Math.floor(diff / 60)}h ${diff % 60}m ago`;
}

export default function StaffMentorPage() {
  const workspace = useWorkspace();
  const campuses = workspace?.campuses.filter((c) => c.mentor) ?? [];
  const [choice, setCampusId] = useState(() => initialParam('campusId'));
  const campusId = campuses.find((c) => c.id === choice)?.id ?? campuses[0]?.id ?? '';
  if (!workspace?.caps['hackathon.manage_mentor_queue'])
    return <p role="alert">Mentor access required.</p>;
  return <Queue key={campusId} campuses={campuses} campusId={campusId} setCampusId={setCampusId} />;
}
function Queue({
  campuses,
  campusId,
  setCampusId,
}: {
  campuses: Workspace['campuses'];
  campusId: string;
  setCampusId: (id: string) => void;
}) {
  const canReleaseOthers = !!useWorkspace()?.caps['hackathon.manage_campus'];
  const [requests, setRequests] = useState<MentorReq[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'CLAIMED' | 'RESOLVED'>('ALL');
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!campusId) return;
    setLoadingQueue(true);
    setQueueError(null);
    try {
      const res = await tekronFetch(
        `/v1/staff/mentor/queue?campusId=${encodeURIComponent(campusId)}`,
      );
      if (!res.ok) {
        setQueueError(
          'Mentor queue is currently unavailable for this campus or your role is scoped elsewhere.',
        );
        setRequests([]);
        return;
      }
      setRequests(((await res.json())?.requests as MentorReq[]) ?? []);
    } catch {
      setQueueError('Could not connect to mentor queue service.');
    } finally {
      setLoadingQueue(false);
    }
  }, [campusId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const act = async (id: string, action: 'claim' | 'resolve' | 'release') => {
    setBusyId(id);
    try {
      const response = await tekronFetch(`/v1/staff/mentor/requests/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body:
          action === 'resolve' ? JSON.stringify({ resolutionNote: notes[id] ?? '' }) : undefined,
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        setQueueError(detail?.detail || 'Request changed or access denied. Refresh the queue.');
        return;
      }
      await load();
    } catch {
      setQueueError('Unable to confirm the update. Refresh before retrying.');
    } finally {
      setBusyId(null);
    }
  };

  const activeCampus = campuses.find((c) => c.id === campusId);
  const openCount = requests.filter((r) => r.status === 'OPEN').length;
  const claimedCount = requests.filter(
    (r) => r.status === 'CLAIMED' || r.status === 'IN_PROGRESS',
  ).length;
  const resolvedCount = requests.filter((r) => r.status === 'RESOLVED').length;
  const filtered = requests.filter((r) => {
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'CLAIMED') return r.status === 'CLAIMED' || r.status === 'IN_PROGRESS';
    return r.status === statusFilter;
  });

  return (
    <main className="mx-auto max-w-6xl space-y-6">
      <StaffPageHeader
        breadcrumbs={[{ label: 'Tekron Staff', href: '/tekron/staff' }, { label: 'Mentor Queue' }]}
        title="Mentor Help Queue"
        description="Claim live technical requests during the 12-hour hackathon, help teams at their table, and log resolutions."
        context={activeCampus ? activeCampus.displayName : 'No campus selected'}
        primaryAction={
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--rule)] bg-[var(--sheet)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--wash)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingQueue ? 'animate-spin' : ''}`} /> Refresh
          </button>
        }
        secondaryActions={
          campuses.length > 0 ? (
            <select
              aria-label="Select campus"
              value={campusId}
              onChange={(e) => setCampusId(e.target.value)}
              className="rounded-lg border border-[var(--rule)] bg-[var(--sheet)] px-3 py-2 text-xs font-medium text-[var(--ink)]"
            >
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName} {c.currentPhase ? `· ${c.currentPhase}` : ''}
                </option>
              ))}
            </select>
          ) : null
        }
      />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StaffKpiCard label="Total" value={requests.length} icon={Headphones} />
        <StaffKpiCard
          label="Open"
          value={openCount}
          tone={openCount > 0 ? 'warning' : 'neutral'}
          hint="Waiting for mentor"
        />
        <StaffKpiCard
          label="In Progress"
          value={claimedCount}
          tone="info"
          hint="Currently claimed"
        />
        <StaffKpiCard label="Resolved" value={resolvedCount} tone="success" hint="Completed" />
      </section>

      <div className="flex flex-wrap gap-1.5 border-b border-[var(--rule)] pb-3">
        {(['ALL', 'OPEN', 'CLAIMED', 'RESOLVED'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
              statusFilter === st
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : 'border-[var(--rule)] bg-[var(--sheet)] text-[var(--sub)] hover:text-[var(--ink)]'
            }`}
          >
            {st === 'ALL'
              ? `All (${requests.length})`
              : st === 'CLAIMED'
                ? `In Progress (${claimedCount})`
                : st}
          </button>
        ))}
      </div>

      {queueError ? (
        <StaffEmptyState
          icon={Headphones}
          title="Queue unavailable"
          description={queueError}
          action={
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Retry
            </button>
          }
        />
      ) : campuses.length === 0 ? (
        <StaffEmptyState
          icon={Headphones}
          title="No hackathon campuses linked"
          description="Ask SRC to link campuses in the Hackathon Command Center to enable the live mentor queue."
          action={
            <Link
              href="/tekron/staff/hackathon"
              className="rounded-lg border border-[var(--rule)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--wash)]"
            >
              Open Hackathon Center
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <StaffEmptyState
          icon={Headphones}
          title={requests.length === 0 ? 'Queue is clear' : 'No matching requests'}
          description={
            requests.length === 0
              ? `No teams at ${activeCampus?.displayName ?? 'this campus'} have requested mentor help yet. Teams can submit requests during the 12-hour hack day from /tekron/hackathon/me.`
              : 'Try switching the status filter above to view other requests.'
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <article
              key={r.id}
              className="rounded-lg border border-[var(--rule)] bg-[var(--sheet)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--ink)]">{r.teamName}</h2>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${CAT_BADGE[r.category] ?? CAT_BADGE.OTHER}`}
                    >
                      {r.category.replaceAll('_', ' ')}
                    </span>
                    {r.tableLocation && (
                      <span className="rounded-md border border-[var(--rule)] bg-[var(--wash)] px-2 py-0.5 font-mono text-[11px] text-[var(--sub)]">
                        {r.tableLocation}
                      </span>
                    )}
                    <span className="text-[11px] text-[var(--mute)]">{timeAgo(r.createdAt)}</span>
                  </div>
                  <p className="text-sm text-[var(--sub)]">{r.summary}</p>
                  {r.mentorName && (
                    <p className="text-xs text-[var(--mute)]">
                      Assigned to <strong className="text-[var(--ink)]">{r.mentorName}</strong>
                      {r.resolutionNote ? ` · ${r.resolutionNote}` : ''}
                    </p>
                  )}
                </div>
                <StaffStatusBadge status={r.status} />
              </div>

              {r.status !== 'RESOLVED' && (
                <div className="mt-4 flex flex-col gap-2 border-t border-[var(--rule)] pt-3 sm:flex-row">
                  {r.status === 'OPEN' && (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void act(r.id, 'claim')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Hand className="h-3.5 w-3.5" /> Claim
                    </button>
                  )}
                  {['CLAIMED', 'IN_PROGRESS'].includes(r.status) &&
                    (r.mine || canReleaseOthers) && (
                      <button
                        className="rounded border px-3 py-2"
                        disabled={busyId === r.id}
                        onClick={() => void act(r.id, 'release')}
                      >
                        Return to queue
                      </button>
                    )}
                  {r.mine && (
                    <>
                      <input
                        value={notes[r.id] ?? ''}
                        onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                        placeholder="Optional resolution note…"
                        className="flex-1 rounded-lg border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-xs text-[var(--ink)]"
                      />
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void act(r.id, 'resolve')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                      </button>
                    </>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
