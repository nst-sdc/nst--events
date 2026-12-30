import type {
  ReviewCoverage,
  RankedRow,
  JudgeStat,
  CampusOverview,
  HackathonRound,
} from './commandTypes';

type Props = {
  coverage: ReviewCoverage[];
  canReopen: boolean;
  reopen: (id: string, reason: string) => Promise<void>;
  judgeRound: HackathonRound;
  onRound: (round: HackathonRound) => void;
  activeCampus: CampusOverview | null;
  rankings: RankedRow[];
  judgeStats: JudgeStat[];
  canManageEdition: boolean;
  canAssignJudges: boolean;
  canPromote: boolean;
  promoting: boolean;
  promoteCount: number;
  setPromoteCount: (n: number) => void;
  judgeEmail: string;
  setJudgeEmail: (value: string) => void;
  assignJudge: () => Promise<void>;
  autoAssign: () => Promise<void>;
  setConfirmPromote: (value: boolean) => void;
};
export function JudgingPanel({
  coverage,
  canReopen,
  reopen,
  judgeRound,
  onRound,
  activeCampus,
  rankings,
  judgeStats,
  canManageEdition,
  canAssignJudges,
  canPromote,
  promoting,
  promoteCount,
  setPromoteCount,
  judgeEmail,
  setJudgeEmail,
  assignJudge,
  autoAssign,
  setConfirmPromote,
}: Props) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
        <div className="flex items-center gap-2">
          {(['ROUND_1_PPT', 'ROUND_2_FINAL'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                if (r !== judgeRound) onRound(r);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${judgeRound === r ? 'bg-indigo-600 text-white' : 'bg-zinc-950 text-zinc-400'}`}
            >
              {r === 'ROUND_1_PPT' ? 'Round 1 (PPT)' : 'Round 2 (Final)'}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManageEdition && (
            <button
              type="button"
              onClick={() => void autoAssign()}
              className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-700"
            >
              {judgeRound === 'ROUND_1_PPT'
                ? 'Auto-Assign Cross-Campus R1'
                : 'Assign campus final judges'}
            </button>
          )}
          {canPromote && (
            <>
              <input
                type="number"
                min={1}
                max={50}
                disabled={judgeRound === 'ROUND_2_FINAL'}
                aria-label="Teams to promote"
                value={promoteCount}
                onChange={(e) => setPromoteCount(Number(e.target.value))}
                className="w-16 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={
                  promoting ||
                  !Number.isInteger(promoteCount) ||
                  promoteCount < 1 ||
                  promoteCount > (activeCampus?.shortlistTargetMax ?? 50) ||
                  (judgeRound === 'ROUND_1_PPT' &&
                    promoteCount <= (activeCampus?.directEntryCount ?? 0))
                }
                onClick={() => setConfirmPromote(true)}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Promote Top {promoteCount}
              </button>
            </>
          )}
        </div>
      </div>

      {judgeRound === 'ROUND_1_PPT' && (
        <p className="text-xs text-zinc-400">
          Total seats include {activeCampus?.directEntryCount ?? 0} direct entries. Campus limit{' '}
          {activeCampus?.shortlistTargetMax ?? 15}.
        </p>
      )}
      {coverage.length > 0 && (
        <details className="rounded-xl border border-zinc-800 p-4 text-xs">
          <summary className="cursor-pointer">
            Review coverage ·{' '}
            {coverage.filter((r) => ['SUBMITTED', 'LOCKED'].includes(r.status)).length} submitted ·{' '}
            {new Set(coverage.map((r) => r.teamId)).size} teams
          </summary>
          <p className="my-3 text-zinc-400">
            Assign missing reviews after a conflict or a large score spread. Withdraw a published
            result before reopening a review. Promote and publish the corrected ranking again.
          </p>
          {coverage.map((r, i) => (
            <div
              key={r.teamId + i}
              className="flex flex-wrap items-center gap-3 border-t border-zinc-800 py-2"
            >
              <strong>{r.teamName}</strong>
              <span>
                {r.judge} · {r.status}
              </span>
              {canReopen && r.evaluationId && (
                <form
                  className="ml-auto flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const reason = String(new FormData(e.currentTarget).get('reason')).trim();
                    if (reason && r.evaluationId) void reopen(r.evaluationId, reason);
                  }}
                >
                  <input
                    required
                    name="reason"
                    placeholder="Reason to reopen"
                    className="rounded bg-zinc-950 p-2"
                  />
                  <button className="text-amber-300">Reopen review</button>
                </form>
              )}
            </div>
          ))}
        </details>
      )}
      {canAssignJudges && (
        <div className="flex flex-wrap gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
          <input
            aria-label="Judge email"
            value={judgeEmail}
            onChange={(e) => setJudgeEmail(e.target.value)}
            placeholder="Judge email (must have signed in once)"
            className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
          />
          <button
            type="button"
            onClick={() => void assignJudge()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Assign Judge to {activeCampus?.displayName}
          </button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/40 lg:col-span-2">
          <div className="border-b border-zinc-800 bg-zinc-950/60 px-4 py-3 text-xs font-semibold text-zinc-300">
            Rankings
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 text-zinc-500">
              <tr>
                <th className="px-4 py-2.5">Rank</th>
                <th className="px-4 py-2.5">Team</th>
                <th className="px-4 py-2.5">Judges</th>
                <th className="px-4 py-2.5">Spread</th>
                <th className="px-4 py-2.5">Total</th>
                <th className="px-4 py-2.5">Flags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {rankings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                    No submitted evaluations yet.
                  </td>
                </tr>
              ) : (
                rankings.map((r) => (
                  <tr key={r.teamId}>
                    <td className="px-4 py-2.5 font-mono font-bold">#{r.rank}</td>
                    <td className="px-4 py-2.5 font-semibold text-white">{r.teamName}</td>
                    <td className="px-4 py-2.5">{r.judgeCount}</td>
                    <td className="px-4 py-2.5 font-mono">{r.scoreSpread}</td>
                    <td className="px-4 py-2.5 font-mono font-bold text-emerald-300">
                      {r.finalScore}
                      {r.usedMedian ? ' med' : ''}
                    </td>
                    <td className="px-4 py-2.5">
                      {r.needsThirdJudge && (
                        <span className="mr-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                          3rd Judge
                        </span>
                      )}
                      {r.tiedWith > 0 && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          Tied ({r.tiedWith + 1})
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/40">
          <div className="border-b border-zinc-800 bg-zinc-950/60 px-4 py-3 text-xs font-semibold text-zinc-300">
            Judge Calibration
          </div>
          <div className="divide-y divide-zinc-800/70 p-2">
            {judgeStats.length === 0 ? (
              <p className="p-4 text-center text-xs text-zinc-500">No judge stats yet.</p>
            ) : (
              judgeStats.map((js) => (
                <div
                  key={js.judgeUserId}
                  className="flex items-center justify-between px-2 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium text-white">{js.judgeName}</p>
                    <p className="text-[11px] text-zinc-500">{js.submitted} sheets</p>
                  </div>
                  <div className="text-right font-mono">
                    <p className="text-indigo-300">μ {js.meanScore}</p>
                    <p className="text-[10px] text-zinc-500">σ {js.stdDev}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
