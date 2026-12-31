'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  RefreshCw,
  Ticket,
  Users,
} from 'lucide-react';
import { tekronFetch } from '@/lib/tekron-fetch';
import { tekronSignInUrl } from '@/lib/tekron-sign-in';
import { PublishedEventResults } from '@/components/tekron/PublishedEventResults';
import { publicRead, watchSchedule } from '../refresh';
import { campaign, campusLabel, ist, range } from '../campaign';
import {
  at,
  journey,
  labels,
  readable,
  stages,
  type MyHackathon,
  type ProblemStatement,
  type Tab,
} from './journey';
import { SubmissionForm } from './SubmissionForm';
import s from './hub.module.css';

type Logistics = {
  verificationStatus: string;
  tekronPassStatus: string;
  accommodationStatus: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  arrivalMode: string;
  showcaseOptIn: boolean;
  locked: boolean;
};
type Snapshot = { data: MyHackathon; received: number; slug: string };
type Notice = { error?: boolean; text: string };
function countdown(ms: number) {
  if (ms <= 0) return 'Window ended';
  const secs = Math.ceil(ms / 1000);
  return (
    (secs >= 86400 ? Math.floor(secs / 86400) + 'd ' : '') +
    [Math.floor(secs / 3600) % 24, Math.floor(secs / 60) % 60, secs % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':')
  );
}
async function request(url: string, method = 'GET', body?: object) {
  const result = await tekronFetch(url, {
    method,
    ...(body
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const payload = await result.json().catch(() => null);
  if (!result.ok)
    throw Error(payload?.detail || 'Unable to confirm this action. Refresh and try again.');
  return payload;
}

export default function MyHackathonPage() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<'loading' | 'sign-in' | 'unpublished' | 'ready' | 'failed'>(
    'loading',
  );
  const [slug, setSlug] = useState(campaign);
  const [offline, setOffline] = useState(false);
  const [problems, setProblems] = useState<ProblemStatement[] | null>(null);
  const [logistics, setLogistics] = useState<Logistics | null>(null);
  const pending = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    pending.current?.abort();
    const ctrl = new AbortController();
    pending.current = ctrl;
    const signal = ctrl.signal;
    const timeout = setTimeout(() => ctrl.abort('timeout'), 12000);
    try {
      const requested = new URLSearchParams(location.search).get('edition');
      let key = requested && /^[a-z0-9-]+$/.test(requested) ? requested : campaign;
      if (!requested || key === 'current') {
        const current = await publicRead('/v1/hackathons/current', signal);
        if (current.ok) key = (await current.json()).edition.slug;
        else if (current.status === 404) key = campaign;
        else throw Error();
      }
      signal.throwIfAborted();
      setSlug(key);
      const path = encodeURIComponent(key);
      const res = await tekronFetch('/v1/me/hackathons/' + path, {
        signal,
        cache: 'no-store',
      });
      signal.throwIfAborted();
      if (res.status === 401 || res.status === 404) {
        setSnapshot(null);
        setStatus(res.status === 401 ? 'sign-in' : 'unpublished');
        return false;
      }
      if (!res.ok) throw Error();
      const data: MyHackathon = await res.json();
      signal.throwIfAborted();
      if (!Number.isFinite(at(data.serverTime))) throw Error();
      setSnapshot({ data, received: Date.now(), slug: key });
      setOffline(false);
      setStatus('ready');
      if (!data.hasTeam) return true;
      const read = async (request: Promise<Response>) => {
        try {
          const res = await request;
          return res.ok ? await res.json() : null;
        } catch {
          return null;
        }
      };
      const [ps, wl] = await Promise.all([
        read(publicRead('/v1/hackathons/' + path + '/problem-statements', signal)),
        data.trackStatus === 'WINNER'
          ? read(
              tekronFetch('/v1/hackathon/teams/' + data.teamId + '/winner-logistics', {
                signal,
                cache: 'no-store',
              }),
            )
          : null,
      ]);
      if (!signal.aborted) {
        setProblems(Array.isArray(ps?.problemStatements) ? ps.problemStatements : null);
        setLogistics(wl);
      }
      return true;
    } catch {
      if (!signal.aborted || signal.reason === 'timeout') {
        setOffline(true);
        setStatus((prev) => (prev === 'ready' ? prev : 'failed'));
      }
      return false;
    } finally {
      clearTimeout(timeout);
      if (pending.current === ctrl) pending.current = null;
    }
  }, []);
  useEffect(() => {
    const initial = setTimeout(() => void refresh(), 0);
    return () => {
      clearTimeout(initial);
      pending.current?.abort();
    };
  }, [refresh]);
  useEffect(() => {
    const d = snapshot?.data;
    const server = d ? at(d.serverTime) : 0;
    const nextChange =
      d && snapshot
        ? snapshot.received +
          Math.min(
            ...[
              d.regOpensAt,
              d.regClosesAt,
              d.r1OpensAt,
              d.r1ClosesAt,
              d.r2ConfirmBy,
              d.hackathonStartsAt,
              d.hackathonEndsAt,
              d.phaseEndsAt,
              d.logisticsCutoffAt,
              ...d.submissions.map((submission) => submission.lateAllowedUntil),
            ]
              .map((stamp) => at(stamp) - server)
              .filter((delta) => delta > 0),
          )
        : undefined;
    return watchSchedule(() => {
      if (!pending.current) void refresh();
    }, nextChange);
  }, [refresh, snapshot]);
  const query = '?edition=' + encodeURIComponent(slug);
  const home = '/tekron/hackathon' + query;
  if (snapshot?.data.hasTeam && snapshot.data.teamId)
    return (
      <Hub
        key={snapshot.data.teamId}
        snapshot={snapshot}
        problems={problems}
        logistics={logistics}
        offline={offline}
        refresh={refresh}
      />
    );
  const closed = snapshot && at(snapshot.data.serverTime) >= at(snapshot.data.regClosesAt);
  const upcoming = snapshot && at(snapshot.data.serverTime) < at(snapshot.data.regOpensAt);
  const empty = {
    loading: ['Opening your team hub…', 'Checking your campus and registration.'],
    'sign-in': [
      'Sign in to your team hub',
      'Use the NST account you registered with to see your team, pitch and hack day details.',
    ],
    unpublished: [
      'No active edition',
      'Visit the hackathon page for announcements or published results.',
    ],
    failed: ['Unable to load your team', 'Check your connection and try again.'],
    ready: closed
      ? [
          'Registration closed',
          'No confirmed team was found for this account. Check your registrations for a pending or waitlisted place.',
        ]
      : upcoming
        ? ['Get your team together', 'Registration opens ' + ist(snapshot?.data.regOpensAt) + '.']
        : [
            'Find your team',
            'Choose your campus to create a team or join with a code. Pending registrations appear in My Tekron.',
          ],
  }[status];
  return (
    <main className={s.root}>
      <section className={s.empty}>
        <span className={s.eyebrow}>Tekron 3.0 / Participant hub</span>
        <h1>{empty[0]}</h1>
        <p>{empty[1]}</p>
        <div className={s.actions}>
          {status === 'sign-in' && (
            <a className={s.primary} href={tekronSignInUrl('/tekron/hackathon/me' + query)}>
              Sign in with Google <ArrowUpRight size={16} />
            </a>
          )}
          {status === 'failed' && <button onClick={() => void refresh()}>Retry</button>}
          {status === 'ready' && <Link href="/tekron/me#registrations">My registrations</Link>}
          <Link href={home + '#register'}>
            {status === 'ready' && !closed ? 'Choose campus' : 'Hackathon overview'} ↗
          </Link>
        </div>
      </section>
    </main>
  );
}

function Hub({
  snapshot,
  problems,
  logistics,
  offline,
  refresh,
}: {
  snapshot: Snapshot;
  problems: ProblemStatement[] | null;
  logistics: Logistics | null;
  offline: boolean;
  refresh: () => Promise<boolean>;
}) {
  const { data: d, received, slug } = snapshot;
  const [choice, choose] = useState<Tab | null>(null);
  const [clock, tick] = useState(() => Date.now());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [twist, setTwist] = useState<{ title: string; body: string } | null>(null);
  const [declining, decline] = useState(false);
  const [copied, copy] = useState(false);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const now = at(d.serverTime) + Math.max(0, clock - received);
  const j = journey(d, now);
  const tab = choice && j.tabs.includes(choice) ? choice : j.focus.tab;
  const home = '/tekron/hackathon?edition=' + encodeURIComponent(slug);
  const team = '/v1/hackathon/teams/' + d.teamId;
  const campus = '/v1/hackathon/campuses/' + d.campusId;
  const chosen = problems?.find((p) => p.id === d.problemStatementId);
  const canWrite = !busy && !offline;
  const canVerify =
    d.isLeader &&
    logistics &&
    !logistics.locked &&
    logistics.verificationStatus !== 'VERIFIED' &&
    (!d.logisticsCutoffAt || now < at(d.logisticsCutoffAt));
  const appeals = [
    { round: 'ROUND_1_PPT', label: 'Shortlist', until: d.shortlistAppealUntil },
    { round: 'ROUND_2_FINAL', label: 'Final', until: d.finalAppealUntil },
  ].filter((a) => now < at(a.until));
  async function act(work: () => Promise<unknown>, message: string) {
    if (!canWrite) return false;
    setBusy(true);
    setNotice(null);
    try {
      await work();
      const synced = await refresh();
      setNotice({
        text: message + (synced ? '' : ' Refresh to see the latest status.'),
      });
      return synced;
    } catch (e) {
      setNotice({
        error: true,
        text: e instanceof Error ? e.message : 'Check your connection and try again.',
      });
      return false;
    } finally {
      setBusy(false);
    }
  }
  function rsvp(action: 'CONFIRM' | 'DECLINE') {
    decline(false);
    void act(
      () => request(team + '/rsvp', 'POST', { action }),
      action === 'CONFIRM' ? 'Your team’s seat is confirmed.' : 'Your team declined the seat.',
    );
  }
  function visit(t: Tab) {
    choose(t);
    setNotice(null);
  }
  function form(final: boolean) {
    const record = final ? j.project : j.pitch;
    const round = final ? 'ROUND_2_FINAL' : 'ROUND_1_PPT';
    const open = final ? j.projectOpen : j.pitchOpen;
    const path = team + '/submissions/' + round;
    const locked =
      record && record.status !== 'DRAFT'
        ? 'This submission is locked.'
        : !d.isLeader
          ? 'Only the team leader can edit and submit.'
          : open
            ? ''
            : final && !j.checked
              ? 'At least one teammate must check in before submission.'
              : !final && now < at(d.r1OpensAt)
                ? 'Pitch submissions open ' + ist(d.r1OpensAt)
                : 'The submission window is closed.';
    return (
      <SubmissionForm
        final={final}
        record={record}
        locked={locked}
        complete={j.complete}
        needsBrief={!!problems?.length && !chosen}
        busy={!canWrite}
        deadline={final ? j.projectEnd : j.pitchEnd}
        onSave={(payload, submit) =>
          act(
            async () => {
              const saved = await request(path, 'PUT', {
                ...payload,
                version: record?.version ?? 0,
              });
              if (submit) {
                try {
                  await request(path + '/submit', 'POST', { version: saved.version });
                } catch (e) {
                  await refresh();
                  throw Error(
                    'Draft saved. Check the receipt before retrying. ' +
                      (e instanceof Error ? e.message : ''),
                  );
                }
              }
            },
            submit ? 'Submission received.' : 'Draft saved. You still need to submit it.',
          )
        }
      />
    );
  }
  return (
    <main className={s.root}>
      <div className={s.row}>
        <Link href={home}>← Hackathon overview</Link>
        <button className={s.sync} onClick={() => void refresh()} disabled={busy}>
          <RefreshCw size={14} />
          {offline ? 'Retry connection' : 'Refresh'}
        </button>
      </div>
      <header className={s.hero}>
        <div>
          <div className={s.eyebrow}>
            {campusLabel(d.campusName)} / {d.isLeader ? 'Team leader' : 'Team member'}
          </div>
          <h1>{d.teamName}</h1>
          <div className={s.actions}>
            <span className={s.badge}>
              <Users size={15} />
              {d.members.length} of {d.teamMax} members
            </span>
            <span className={s.badge}>{readable(d.trackStatus)}</span>
          </div>
        </div>
        <div className={s.next}>
          <div className={s.eyebrow}>
            {stages[j.stage]} · {readable(d.currentPhase)}
          </div>
          <h2>{j.focus.title}</h2>
          <p>{j.focus.detail}</p>
          {j.focus.deadline && (
            <div className={s.deadline}>
              <Clock3 size={16} />
              <span>
                {j.focus.caption} · {ist(j.focus.deadline)}
              </span>
              {at(j.focus.deadline) > now && (
                <b role="timer">{countdown(at(j.focus.deadline) - now)}</b>
              )}
            </div>
          )}
          {tab !== j.focus.tab && (
            <button className={s.primary} onClick={() => visit(j.focus.tab)}>
              Open {labels[j.focus.tab].toLowerCase()} <ChevronRight size={16} />
            </button>
          )}
        </div>
      </header>
      <ol className={s.stages} aria-label="Hackathon progress">
        {stages.map((name, i) => (
          <li key={name} aria-current={i === j.stage ? 'step' : undefined} data-past={i < j.stage}>
            <span>{i < j.stage ? <Check size={14} /> : i + 1}</span>
            {name}
          </li>
        ))}
      </ol>
      {offline && (
        <p className={s.warn} role="alert">
          Live updates interrupted. Changes are paused while we reconnect. Your edits are still
          here.
        </p>
      )}
      {j.rsvp && d.isLeader && (
        <section className={s.card}>
          <div className={s.row}>
            <div>
              <h2>Campus attendance</h2>
              <p>Respond by {ist(d.r2ConfirmBy)} for your whole team.</p>
            </div>
            <div className={s.actions}>
              {d.trackStatus !== 'R2_CONFIRMED' && (
                <button className={s.primary} disabled={!canWrite} onClick={() => rsvp('CONFIRM')}>
                  Confirm seat
                </button>
              )}
              {d.trackStatus !== 'R2_DECLINED' &&
                (declining ? (
                  <>
                    <button onClick={() => decline(false)}>Keep seat</button>
                    <button disabled={!canWrite} onClick={() => rsvp('DECLINE')}>
                      Confirm decline for team
                    </button>
                  </>
                ) : (
                  <button disabled={!canWrite} onClick={() => decline(true)}>
                    Decline seat
                  </button>
                ))}
            </div>
          </div>
        </section>
      )}
      <nav className={s.nav} aria-label="Team workspace">
        {j.tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => visit(t)}>
            {labels[t]}
          </button>
        ))}
      </nav>
      {notice && (
        <div
          role={notice.error ? 'alert' : 'status'}
          className={s.notice}
          data-error={!!notice.error}
        >
          {notice.text}
          <button onClick={() => setNotice(null)} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}
      <div className={s.layout}>
        <div className={s.stack}>
          {tab === 'team' && (
            <section className={s.card}>
              <div className={s.row}>
                <h2>Team roster</h2>
                <span className={s.badge}>
                  {d.teamMin}–{d.teamMax} students
                </span>
              </div>
              {j.registration && d.joinCode && (
                <div className={s.invite}>
                  <div>
                    <small>Team join code</small>
                    <strong>{d.joinCode}</strong>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(d.joinCode);
                        copy(true);
                      } catch {
                        setNotice({
                          error: true,
                          text: 'Select the join code and copy it manually.',
                        });
                      }
                    }}
                  >
                    <Copy size={16} />
                    {copied ? 'Copied' : 'Copy code'}
                  </button>
                </div>
              )}
              {!j.complete && (
                <p className={s.warn}>
                  Submissions require {d.teamMin}–{d.teamMax} registered members.
                </p>
              )}
              {d.members.map((m) => (
                <div className={s.member} key={m.userId}>
                  <span>{m.fullName.trim().slice(0, 1).toUpperCase()}</span>
                  <div>
                    <strong>
                      {m.fullName}
                      {m.isMe ? ' (you)' : ''}
                    </strong>
                    <p>
                      {m.isLeader ? 'Leader' : 'Member'}
                      {j.finalist && (m.checkedIn ? ' · Checked in' : ' · Awaiting check-in')}
                    </p>
                  </div>
                  {d.isLeader && !m.isLeader && j.stage < 6 && (
                    <button
                      disabled={!canWrite}
                      onClick={() => {
                        if (
                          window.confirm(
                            'Transfer leadership to ' +
                              m.fullName +
                              '? Only the new leader will be able to submit and RSVP.',
                          )
                        )
                          void act(
                            () =>
                              request('/v1/teams/' + d.teamId + '/transfer-leadership', 'POST', {
                                new_leader_id: m.userId,
                              }),
                            'Leadership transferred.',
                          );
                      }}
                    >
                      Make leader
                    </button>
                  )}
                </div>
              ))}
              {d.directEntryReason && <p>Direct entry · {d.directEntryReason}</p>}
            </section>
          )}
          {tab === 'problems' && (
            <section className={s.card}>
              <h2>Problem statements</h2>
              {!problems ? (
                <p>
                  Checking for published briefs.{' '}
                  <button onClick={() => void refresh()}>Refresh</button>
                </p>
              ) : !problems.length ? (
                <p>To be announced. Official briefs will appear here when published.</p>
              ) : (
                <>
                  <p>
                    {j.canChoose
                      ? 'Choose one brief for your team. Submitting locks your choice.'
                      : d.isLeader
                        ? 'Selection is locked.'
                        : 'Your team leader selects the problem.'}
                  </p>
                  {problems.map((p) => (
                    <article key={p.id} className={s.brief} data-selected={chosen?.id === p.id}>
                      <span className={s.eyebrow}>
                        {p.code} · {p.domain}
                      </span>
                      <h3>{p.title}</h3>
                      <p className={s.prose}>{p.description}</p>
                      {p.expectedCapabilities?.map((x) => (
                        <p key={x}>• {x}</p>
                      ))}
                      {p.apiGuidelines && <p>API guidelines · {p.apiGuidelines}</p>}
                      {p.demoTest && <p>Demo test · {p.demoTest}</p>}
                      {chosen?.id === p.id ? (
                        <span className={s.badge}>
                          <Check size={15} />
                          Selected
                        </span>
                      ) : (
                        j.canChoose && (
                          <button
                            disabled={!canWrite}
                            onClick={() =>
                              void act(
                                () =>
                                  request(team + '/problem-statement', 'POST', {
                                    problemStatementId: p.id,
                                  }),
                                'Problem statement updated.',
                              )
                            }
                          >
                            Select problem
                          </button>
                        )
                      )}
                    </article>
                  ))}
                </>
              )}
            </section>
          )}
          {j.tabs.includes('pitch') && <div hidden={tab !== 'pitch'}>{form(false)}</div>}
          {j.tabs.includes('project') && <div hidden={tab !== 'project'}>{form(true)}</div>}
          {tab === 'live' && (
            <>
              <section className={s.card}>
                <span className={s.eyebrow}>12-hour hackathon</span>
                <h2>{campusLabel(d.campusName)} · Hack day</h2>
                <p>{range(d.eventStartsAt, d.eventEndsAt)}</p>
                <div className={s.member}>
                  <Clock3 />
                  <div>
                    <strong>Development and upload</strong>
                    <p>{range(d.hackathonStartsAt, j.projectEnd)}</p>
                  </div>
                </div>
                <div className={s.member}>
                  <Ticket />
                  <div>
                    <strong>
                      {d.members.filter((m) => m.checkedIn).length} of {d.members.length} checked in
                    </strong>
                    <p>Each member shows their own pass at the gate.</p>
                  </div>
                  <Link href="/tekron/me#tickets">QR pass ↗</Link>
                </div>
                <h3>Demo assignment</h3>
                <p>
                  {d.demoStartsAt ? ist(d.demoStartsAt) : 'Time to be announced'}
                  {d.demoSlotOrder ? ' · Slot ' + d.demoSlotOrder : ''}
                  {d.demoRoom ? ' · ' + d.demoRoom : ''}
                </p>
                {j.building && d.apiCreditRef && <p>API credit reference · {d.apiCreditRef}</p>}
                {j.building && d.members.some((m) => m.isMe && m.checkedIn) && (
                  <button
                    disabled={!canWrite}
                    onClick={() =>
                      void act(
                        async () => setTwist(await request(campus + '/twist')),
                        'Twist loaded.',
                      )
                    }
                  >
                    Reveal hack day twist
                  </button>
                )}
                {twist && (
                  <article className={s.brief}>
                    <h3>{twist.title}</h3>
                    <p className={s.prose}>{twist.body}</p>
                  </article>
                )}
              </section>
              {j.building && j.checked && (
                <form
                  className={s.card}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    if (
                      await act(
                        () =>
                          request(campus + '/mentor-requests', 'POST', {
                            ...Object.fromEntries(new FormData(form)),
                            teamId: d.teamId,
                          }),
                        'Mentor requested. Stay at your table.',
                      )
                    )
                      form.reset();
                  }}
                >
                  <h2>Request a mentor</h2>
                  <label>
                    Topic
                    <select name="category">
                      {[
                        'AGENT_FRAMEWORK',
                        'ARCHITECTURE',
                        'API_CLOUD',
                        'DEBUGGING',
                        'PITCH',
                        'OTHER',
                      ].map((c) => (
                        <option value={c} key={c}>
                          {readable(c)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Table or seat
                    <input name="tableLocation" placeholder="Hall A, table 4" />
                  </label>
                  <label>
                    What are you stuck on?
                    <textarea name="summary" required minLength={4} maxLength={400} />
                  </label>
                  <button disabled={!canWrite} className={s.primary}>
                    Request help
                  </button>
                </form>
              )}
            </>
          )}
          {tab === 'results' && (
            <>
              {d.eventSlug ? (
                <PublishedEventResults
                  key={d.currentPhase + String(d.finalAppealUntil) + String(d.shortlistAppealUntil)}
                  eventSlug={d.eventSlug}
                />
              ) : (
                <section className={s.card}>Results will appear when published.</section>
              )}
              {d.isLeader &&
                appeals.map((a) => (
                  <form
                    className={s.card}
                    key={a.round}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const reason = String(new FormData(form).get('reason')).trim();
                      if (
                        await act(
                          () =>
                            request(team + '/appeals', 'POST', {
                              round: a.round,
                              reason,
                            }),
                          'Appeal filed for review.',
                        )
                      )
                        form.reset();
                    }}
                  >
                    <h3>{a.label} process appeal</h3>
                    <p>Open until {ist(a.until)}</p>
                    <label>
                      Describe the process error
                      <textarea name="reason" required minLength={10} maxLength={1200} />
                    </label>
                    <button disabled={!canWrite}>Submit appeal</button>
                  </form>
                ))}
            </>
          )}
          {tab === 'winner' && (
            <section className={s.card}>
              <h2>Winner verification</h2>
              {!logistics ? (
                <p>
                  Checking winner details. <button onClick={() => void refresh()}>Retry</button>
                </p>
              ) : (
                <>
                  <p>
                    Verification · {readable(logistics.verificationStatus)}
                    <br />
                    Tekron pass · {readable(logistics.tekronPassStatus)}
                    <br />
                    Accommodation ·{' '}
                    {logistics.accommodationStatus === 'N_A'
                      ? 'Not applicable'
                      : readable(logistics.accommodationStatus)}
                  </p>
                  {canVerify ? (
                    <form
                      className={s.stack}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const form = e.currentTarget;
                        const values = new FormData(form);
                        const documents = d.members
                          .map((m) => ({
                            userId: m.userId,
                            url: String(values.get(m.userId) ?? '').trim(),
                          }))
                          .filter((x) => x.url);
                        if (
                          await act(
                            () =>
                              request(team + '/winner-logistics', 'PUT', {
                                documents,
                                emergencyContactName: values.get('contact'),
                                emergencyContactPhone: values.get('phone'),
                                arrivalMode: values.get('arrival'),
                                showcaseOptIn: values.has('showcase'),
                              }),
                            'Winner details saved.',
                          )
                        )
                          for (const el of form.querySelectorAll<HTMLInputElement>(
                            'input[type=url]',
                          ))
                            el.value = '';
                      }}
                    >
                      <p>
                        Share private ID links with the organisers only. Leave a link blank to keep
                        a previous upload.
                      </p>
                      {d.members.map((m) => (
                        <label key={m.userId}>
                          {m.fullName} · Private ID link
                          <input name={m.userId} type="url" placeholder="https://" />
                        </label>
                      ))}
                      <label>
                        Emergency contact
                        <input name="contact" defaultValue={logistics.emergencyContactName} />
                      </label>
                      <label>
                        Phone number
                        <input
                          name="phone"
                          type="tel"
                          defaultValue={logistics.emergencyContactPhone}
                        />
                      </label>
                      <label>
                        Arrival mode
                        <input name="arrival" defaultValue={logistics.arrivalMode} />
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          name="showcase"
                          defaultChecked={logistics.showcaseOptIn}
                        />{' '}
                        Showcase our project at Tekron
                      </label>
                      <button disabled={!canWrite} className={s.primary}>
                        Save winner details
                      </button>
                    </form>
                  ) : (
                    <p>
                      {d.isLeader
                        ? 'This verification window is closed.'
                        : 'Your leader manages the documents and travel details.'}
                    </p>
                  )}
                </>
              )}
            </section>
          )}
        </div>
        <aside className={s.stack}>
          <section className={s.card}>
            <h3>Team checklist</h3>
            {(
              [
                ['team', 'Roster complete', j.complete],
                [
                  'problems',
                  problems?.length ? 'Problem selected' : 'No brief required yet',
                  !!chosen || problems?.length === 0,
                ],
                ['pitch', 'Pitch submitted', !!j.pitch?.submittedAt],
                ['live', 'Checked in', j.checked],
                ['project', 'Project submitted', !!j.project?.submittedAt],
              ] as const
            ).map(
              ([key, text, done]) =>
                j.tabs.includes(key) && (
                  <button className={s.task} key={key} onClick={() => visit(key)} data-done={done}>
                    <span>{done && <Check size={14} />}</span>
                    {text}
                    <ChevronRight size={15} />
                  </button>
                ),
            )}
          </section>
          <section className={s.card}>
            <h3>Schedule · IST</h3>
            {(
              [
                ['Registration closes', d.regClosesAt],
                ['Pitch opens', d.r1OpensAt],
                ['Pitch deadline', j.pitchEnd],
                ['Review ends', d.r1EvalClosesAt],
                ['RSVP deadline', d.r2ConfirmBy],
                ['Campus event', d.eventStartsAt],
                ['Build starts', d.hackathonStartsAt],
                ['Upload closes', j.projectEnd],
                ['Demo', d.demoStartsAt],
                ['Event ends', d.eventEndsAt],
                ['Winner documents', d.logisticsCutoffAt],
              ] as const
            ).map(
              ([label, date]) =>
                date && (
                  <div key={label} className={s.date} data-past={now >= at(date)}>
                    <small>{label}</small>
                    <time dateTime={date}>{ist(date).replace(' IST', '')}</time>
                  </div>
                ),
            )}
            <Link href={home + '#timeline'}>Full timeline ↗</Link>
          </section>
          {d.submissions.some((x) => x.submittedAt) && (
            <section className={s.card}>
              <h3>Receipts</h3>
              {d.submissions.map(
                (x) =>
                  x.submittedAt && (
                    <div className={s.date} key={x.id}>
                      <strong>
                        {x.round === 'ROUND_1_PPT' ? 'Pitch' : 'Final project'} ·{' '}
                        {readable(x.status)}
                      </strong>
                      <p>{ist(x.submittedAt)}</p>
                      <small>{x.id}</small>
                    </div>
                  ),
              )}
            </section>
          )}
          <Link href="/tekron/support">Contact the organisers ↗</Link>
        </aside>
      </div>
    </main>
  );
}
