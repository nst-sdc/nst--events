import { badgeClass, type WinnerRow, type RepReport, type AppealRow } from './commandTypes';

type Props = {
  winners: WinnerRow[];
  appeals: AppealRow[];
  repReports: RepReport[];
  canWinnerLogistics: boolean;
  canManageEdition: boolean;
  updateWinner: (team: string, patch: Record<string, string>) => Promise<void>;
  resolveAppeal: (id: string, status: string, resolution: string) => Promise<void>;
  resolveReport: (id: string, resolution: string) => Promise<void>;
};
export function LogisticsPanel({
  winners,
  appeals,
  repReports,
  canWinnerLogistics,
  canManageEdition,
  updateWinner,
  resolveAppeal,
  resolveReport,
}: Props) {
  return (
    <div className="space-y-5">
      <section className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/40">
        <div className="border-b border-zinc-800 bg-zinc-950/60 px-4 py-3 text-xs font-semibold text-white">
          Winner logistics · Confirm documents and settle appeals before issuing passes. Record
          handover in Results.
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800 text-zinc-500">
            <tr>
              <th className="px-4 py-2.5">Team</th>
              <th className="px-4 py-2.5">Campus</th>
              <th className="px-4 py-2.5">Verification</th>
              <th className="px-4 py-2.5">Tekron Pass</th>
              <th className="px-4 py-2.5">Stay</th>
              <th>Travel</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {winners.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-zinc-500">
                  No promoted winners yet.
                </td>
              </tr>
            ) : (
              winners.map((w) => (
                <tr key={w.teamId}>
                  <td className="px-4 py-2.5 font-semibold text-white">
                    {w.teamName}
                    {canWinnerLogistics && (
                      <details className="mt-2 text-sm font-normal">
                        <summary className="cursor-pointer">Travel and emergency contact</summary>
                        <p>
                          {w.emergencyContactName || 'No emergency contact'}{' '}
                          {w.emergencyContactPhone}
                        </p>
                        <p>Arriving by {w.arrivalMode || 'unspecified transport'}</p>
                        {w.arrivalAt && (
                          <p>
                            Arrival{' '}
                            {new Date(w.arrivalAt).toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                            })}{' '}
                            IST
                          </p>
                        )}
                        {w.departureAt && (
                          <p>
                            Departure{' '}
                            {new Date(w.departureAt).toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                            })}{' '}
                            IST
                          </p>
                        )}
                        <p>Showcase {w.showcaseOptIn ? 'requested' : 'not requested'}</p>
                      </details>
                    )}
                    {canWinnerLogistics &&
                      w.documents?.map((doc, i) =>
                        /^https:\/\//i.test(doc.url) ? (
                          <a
                            key={i}
                            href={doc.url}
                            className="mt-1 block text-indigo-300 underline"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            ID · {doc.name}
                          </a>
                        ) : null,
                      )}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-400">{w.campusName}</td>
                  <td className="px-4 py-2.5">
                    <select
                      disabled={!canWinnerLogistics}
                      value={w.verificationStatus}
                      onChange={(e) =>
                        void updateWinner(w.teamId, { verificationStatus: e.target.value })
                      }
                      className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px]"
                    >
                      {['PENDING', 'DOCS_SUBMITTED', 'VERIFIED', 'ISSUE'].map((s) => (
                        <option
                          disabled={
                            s === 'DOCS_SUBMITTED' ||
                            s === 'PENDING' ||
                            (s === 'VERIFIED' && w.verificationStatus !== 'DOCS_SUBMITTED')
                          }
                          key={s}
                          value={s}
                        >
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      disabled={
                        !canWinnerLogistics ||
                        w.verificationStatus !== 'VERIFIED' ||
                        w.tekronPassStatus === 'ISSUED'
                      }
                      value={w.tekronPassStatus}
                      onChange={(e) =>
                        void updateWinner(w.teamId, { tekronPassStatus: e.target.value })
                      }
                      className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px]"
                    >
                      {['PENDING', 'ALLOCATED', 'ISSUED'].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      disabled={
                        !canWinnerLogistics ||
                        w.verificationStatus !== 'VERIFIED' ||
                        !w.accommodationRequired ||
                        w.accommodationStatus === 'CONFIRMED'
                      }
                      value={w.accommodationStatus}
                      onChange={(e) =>
                        void updateWinner(w.teamId, { accommodationStatus: e.target.value })
                      }
                      className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px]"
                    >
                      {['N_A', 'PENDING', 'CONFIRMED', 'CANCELLED'].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      aria-label={w.teamName + ' travel'}
                      className="rounded bg-zinc-950 p-2"
                      disabled={!canWinnerLogistics || w.verificationStatus !== 'VERIFIED'}
                      value={w.travelStatus}
                      onChange={(e) =>
                        void updateWinner(w.teamId, { travelStatus: e.target.value })
                      }
                    >
                      {['NOT_INCLUDED', 'PENDING', 'BOOKED', 'CONFIRMED'].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-zinc-400">
            Appeals ({appeals.length})
          </h3>
          <div className="space-y-2">
            {appeals.length === 0 ? (
              <p className="text-xs text-zinc-500">No open appeals.</p>
            ) : (
              appeals.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs"
                >
                  <div className="flex justify-between">
                    <strong className="text-white">
                      {a.teamName} ({a.campusName})
                    </strong>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] ${badgeClass(a.status)}`}
                    >
                      {a.status}
                    </span>
                  </div>
                  <p className="mt-1 text-zinc-400">{a.reason}</p>
                  <p className="mt-2">
                    {a.round} · {a.resolution}
                  </p>
                  {canManageEdition && ['OPEN', 'REVIEWING'].includes(a.status) && (
                    <form
                      className="mt-2 flex flex-wrap gap-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const status = (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                          'value',
                        );
                        if (status)
                          void resolveAppeal(
                            a.id,
                            status,
                            String(new FormData(e.currentTarget).get('reason')),
                          );
                      }}
                    >
                      <textarea
                        required
                        minLength={10}
                        className="w-full rounded bg-zinc-900 p-2"
                        name="reason"
                        placeholder="Decision and next steps for the team"
                      />
                      <button value="REVIEWING">Start review</button>
                      <button className="text-emerald-300" value="RESOLVED">
                        Resolve
                      </button>
                      <button value="REJECTED">Reject</button>
                    </form>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-zinc-400">
            Campus reports ({repReports.length})
          </h3>
          <div className="space-y-2">
            {repReports.length === 0 ? (
              <p className="text-xs text-zinc-500">No rep reports filed yet.</p>
            ) : (
              repReports.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs"
                >
                  <div className="flex justify-between">
                    <strong className="text-white">{r.reportType}</strong>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] ${badgeClass(r.status)}`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <p className="mt-1 text-zinc-400">{r.summary}</p>
                  <p>{r.resolution}</p>
                  {canManageEdition && ['OPEN', 'ACKNOWLEDGED'].includes(r.status) && (
                    <form
                      className="mt-2 flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void resolveReport(
                          r.id,
                          String(new FormData(e.currentTarget).get('resolution')),
                        );
                      }}
                    >
                      <input
                        className="grow rounded bg-zinc-900 p-2"
                        name="resolution"
                        required
                        minLength={5}
                        placeholder="Resolution and owner"
                      />
                      <button>Mark resolved</button>
                    </form>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
