'use client';
import { useEffect, useState, useRef } from 'react';
import {
  refreshWorkspace,
  useWorkspace,
  type Workspace,
} from '@/components/tekron/staff/workspace';
import { tekronFetch } from '@/lib/tekron-fetch';
import { initialParam } from '@/components/tekron/staff/Pages';
import { StaffConfirmModal } from '@/components/tekron/staff/ui';
type Campus = Workspace['campuses'][number];
type Slot = { id: string; label: string; claimed: number };
import { nextCampusPhase, buildMinutes } from '@/components/tekron/hackathon/commandTypes';
const field = 'rounded-lg border border-zinc-600 bg-zinc-900 p-3';
export default function HackDay() {
  const campuses = useWorkspace()?.campuses.filter((c) => c.meals || c.timer) ?? [];
  const [id, select] = useState(() => initialParam('campusId'));
  const current = id ? campuses.find((c) => c.id === id) : campuses[0];
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-5 py-8">
      <h1 className="text-2xl font-semibold">Hack day</h1>
      <select
        className={field + ' max-w-full'}
        aria-label="Campus"
        value={current?.id ?? ''}
        onChange={(e) => select(e.target.value)}
      >
        {!current && <option value="">Choose a campus</option>}
        {campuses.map((c) => (
          <option key={c.id} value={c.id}>
            {c.displayName}
          </option>
        ))}
      </select>
      {current ? (
        <Station key={[current.id, current.meals, current.timer].join()} campus={current} />
      ) : (
        <p role="alert">No active campus selected with timer or meal access.</p>
      )}
    </main>
  );
}
function Station({ campus: c }: { campus: Campus }) {
  const root = '/v1/staff/hackathons/' + c.editionId;
  const base = root + '/campuses/' + c.id;
  const [slots, setSlots] = useState<Slot[]>([]);
  const [version, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [message, report] = useState('');
  const [error, fail] = useState('');
  const [pendingPhase, setPendingPhase] = useState<{ phase: string; minutes: number } | null>(null);
  useEffect(() => {
    if (!c.meals) return;
    const controller = new AbortController();
    async function read() {
      try {
        const res = await tekronFetch(base + '/meal-slots', { signal: controller.signal });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!controller.signal.aborted) setSlots(data.slots);
      } catch {
        if (!controller.signal.aborted) {
          setSlots([]);
          fail('Unable to load meal slots. Check access and retry.');
        }
      }
    }
    void read();
    return () => controller.abort();
  }, [base, c.meals, version]);
  async function submit(path: string, body: object) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    fail('');
    report('');
    try {
      const res = await tekronFetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        fail(data.detail || 'Action refused. Refresh and verify the current state.');
        return;
      }
      if ('phase' in body) {
        report('Phase updated to ' + data.phase);
        await refreshWorkspace();
      } else {
        report('Meal recorded for ' + data.attendeeName);
        refresh((v) => v + 1);
      }
    } catch {
      fail('Confirmation unavailable. Check the latest state before retrying.');
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }
  return (
    <>
      <p aria-live="polite">{message}</p>
      {error && <p role="alert">{error}</p>}
      {c.timer && (
        <form
          key={c.currentPhase}
          className="grid gap-3 rounded-xl border border-zinc-700 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const phase = String(data.get('phase') || '');
            const minutes = Number(data.get('minutes'));
            if (phase) setPendingPhase({ phase, minutes });
          }}
        >
          <h2 className="text-lg font-semibold">Current phase · {c.currentPhase}</h2>
          {c.phaseEndsAt && (
            <span>
              Ends {new Date(c.phaseEndsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}{' '}
              IST
            </span>
          )}
          <select className={field} aria-label="Next phase" name="phase">
            <option value={nextCampusPhase(c.currentPhase) ?? ''}>
              {nextCampusPhase(c.currentPhase) ?? 'Complete'}
            </option>
          </select>
          {nextCampusPhase(c.currentPhase) === 'HACKING' && (
            <label>
              Build minutes
              <input
                className={field}
                name="minutes"
                required
                type="number"
                min={1}
                max={1440}
                defaultValue={buildMinutes}
              />
            </label>
          )}
          <button disabled={busy || !nextCampusPhase(c.currentPhase)} className={field}>
            Start phase
          </button>
        </form>
      )}
      {c.meals && (
        <form
          className="grid gap-3 rounded-xl border border-zinc-700 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const ticketToken = String(data.get('ticket')).trim();
            if (ticketToken) {
              void submit(root + '/meal-claim', { slotId: data.get('slot'), ticketToken });
              e.currentTarget.reset();
            }
          }}
        >
          <h2 className="text-lg font-semibold">Meal handover</h2>
          <button
            type="button"
            className="text-left text-blue-300"
            onClick={() => {
              fail('');
              refresh((v) => v + 1);
            }}
          >
            Refresh slots
          </button>
          <select name="slot" aria-label="Meal slot" required className={field}>
            <option value="">Choose a slot</option>
            {slots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} · {s.claimed} claimed
              </option>
            ))}
          </select>
          <input
            className={field}
            aria-label="Ticket token"
            name="ticket"
            autoComplete="off"
            required
            placeholder="Ticket token"
          />
          <button disabled={busy || !slots.length} className={field}>
            Confirm handover
          </button>
        </form>
      )}
      <StaffConfirmModal
        open={Boolean(pendingPhase)}
        title={pendingPhase ? `Start ${pendingPhase.phase.replaceAll('_', ' ')}?` : 'Start phase?'}
        description={
          pendingPhase
            ? pendingPhase.phase === 'HACKING'
              ? `Start a ${pendingPhase.minutes}-minute build at ${c.displayName}, limited by the configured end time?`
              : `Advance ${c.displayName} to the next phase? The final upload shares the build deadline.`
            : ''
        }
        confirmLabel="Start phase"
        busy={busy}
        onClose={() => setPendingPhase(null)}
        onConfirm={() => {
          if (!pendingPhase) return;
          const next = pendingPhase;
          setPendingPhase(null);
          void submit(base + '/phase', {
            phase: next.phase,
            expectedPhase: c.currentPhase,
            durationMinutes: next.phase === 'HACKING' ? next.minutes : 0,
          });
        }}
      />
    </>
  );
}
