import { useMemo, useState } from 'react';
import { Search, ExternalLink } from 'lucide-react';
import { badgeClass, type SubRow, type HackathonRound } from './commandTypes';

type Props = {
  subs: SubRow[];
  subRound: HackathonRound;
  onRound: (round: HackathonRound) => void;
  canManageEdition: boolean;
  grantLateOverride: (id: string) => Promise<void>;
};
export function SubmissionsPanel({
  subs,
  subRound,
  onRound,
  canManageEdition,
  grantLateOverride,
}: Props) {
  const [subSearch, setSubSearch] = useState('');
  const filteredSubs = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return q
      ? subs.filter((s) =>
          `${s.teamName} ${s.status} ${s.problemSummary}`.toLowerCase().includes(q),
        )
      : subs;
  }, [subs, subSearch]);

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-950/60 p-4">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
          <input
            aria-label="Filter submissions"
            value={subSearch}
            onChange={(e) => setSubSearch(e.target.value)}
            placeholder="Filter submissions…"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-2 pl-9 pr-3 text-xs"
          />
        </div>
        {(['ROUND_1_PPT', 'ROUND_2_FINAL'] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => {
              if (r !== subRound) onRound(r);
            }}
            className={`rounded-lg px-3 py-2 text-xs font-semibold ${subRound === r ? 'bg-indigo-600 text-white' : 'bg-zinc-900 text-zinc-400'}`}
          >
            {r === 'ROUND_1_PPT' ? 'Round 1 (PPT)' : 'Round 2 (Final)'}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800 text-zinc-400">
            <tr>
              <th className="px-4 py-3">Team</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Links</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {filteredSubs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-zinc-500">
                  No submissions for {subRound} yet.
                </td>
              </tr>
            ) : (
              filteredSubs.map((s) => (
                <tr key={s.id} className="hover:bg-zinc-800/30">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-white">{s.teamName}</p>
                    <p className="mt-0.5 line-clamp-1 max-w-md text-[11px] text-zinc-400">
                      {s.problemSummary}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeClass(s.status)}`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {s.externalDeckUrl && (
                        <a
                          href={s.externalDeckUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-indigo-300 hover:underline"
                        >
                          Deck <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {s.repoUrl && (
                        <a
                          href={s.repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                        >
                          Repo <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {s.demoUrl && (
                        <a
                          href={s.demoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-300 hover:underline"
                        >
                          Demo <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {s.lateAllowedUntil && s.status === 'DRAFT' && (
                      <div>
                        Extension until{' '}
                        {new Date(s.lateAllowedUntil).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}{' '}
                        IST
                      </div>
                    )}
                    {canManageEdition && s.canExtend && s.status === 'DRAFT' && (
                      <button
                        type="button"
                        onClick={() => void grantLateOverride(s.id)}
                        className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                      >
                        Grant 30 minutes
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
