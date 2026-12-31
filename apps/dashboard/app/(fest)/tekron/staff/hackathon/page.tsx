'use client';

import { campaign, campusLabel, campuses as campaignCampuses } from '../../hackathon/campaign';
import { SubmissionsPanel } from '@/components/tekron/hackathon/SubmissionsPanel';
import { JudgingPanel } from '@/components/tekron/hackathon/JudgingPanel';
import { HackDayPanel } from '@/components/tekron/hackathon/HackDayPanel';
import { LogisticsPanel } from '@/components/tekron/hackathon/LogisticsPanel';
import { BroadcastComposer } from '@/components/tekron/hackathon/BroadcastComposer';
import {
  deadlines,
  buildMinutes,
  type ReviewCoverage,
} from '@/components/tekron/hackathon/commandTypes';
import { toLocalInput, toISOOrNull } from '@/lib/tekron-time';
import { initialParam } from '@/components/tekron/staff/Pages';
import { refreshWorkspace, useWorkspace } from '@/components/tekron/staff/workspace';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Gavel,
  LayoutDashboard,
  Lock,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { tekronFetch } from '../../../../../lib/tekron-fetch';
import { tekronSignInUrl } from '../../../../../lib/tekron-sign-in';
import { StaffConfirmModal } from '../../../../../components/tekron/staff/ui';
import { AutomationBanner } from '@/components/tekron/hackathon/AutomationBanner';
import {
  badgeClass,
  pct,
  type AppealRow,
  type BroadcastRow,
  type CampusOverview,
  type HackathonEdition as Edition,
  type HackathonTab as Tab,
  type JudgeStat,
  type MealSlot,
  type ProblemStatement,
  type RankedRow,
  type RepReport,
  type SubRow,
  type TeamRow,
  type WinnerRow,
} from '@/components/tekron/hackathon/commandTypes';

export default function StaffHackathonCommandCenter() {
  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready'>(
    'loading',
  );
  const [caps, setCaps] = useState<Record<string, boolean>>({});
  const [roles, setRoles] = useState<string[]>([]);
  const workspace = useWorkspace();
  const [tab, setTab] = useState<Tab>(() => {
    const requested = initialParam('stage');
    return [
      'overview',
      'teams',
      'submissions',
      'judging',
      'hackday',
      'logistics',
      'comms',
    ].includes(requested)
      ? (requested as Tab)
      : 'overview';
  });
  const initialRound = () =>
    initialParam('round') === 'ROUND_2_FINAL'
      ? ('ROUND_2_FINAL' as const)
      : ('ROUND_1_PPT' as const);
  const [refreshing, setRefreshing] = useState(false);

  const [editions, setEditions] = useState<Edition[]>([]);
  const [editionId, setEditionId] = useState('');
  const [campuses, setCampuses] = useState<CampusOverview[]>([]);
  const [selectedCampusId, setSelectedCampusId] = useState('');

  // Tab data
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [teamSearch, setTeamSearch] = useState('');
  const [subs, setSubs] = useState<SubRow[]>([]);
  const [subRound, setSubRound] = useState<'ROUND_1_PPT' | 'ROUND_2_FINAL'>(initialRound);
  const [judgeRound, setJudgeRound] = useState<'ROUND_1_PPT' | 'ROUND_2_FINAL'>(initialRound);
  const [rankings, setRankings] = useState<RankedRow[]>([]);
  const [judgeStats, setJudgeStats] = useState<JudgeStat[]>([]);
  const [meals, setMeals] = useState<MealSlot[]>([]);
  const [repReports, setRepReports] = useState<RepReport[]>([]);
  const [winners, setWinners] = useState<WinnerRow[]>([]);
  const [appeals, setAppeals] = useState<AppealRow[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastRow[]>([]);
  const [problems, setProblems] = useState<ProblemStatement[]>([]);

  // Feedback
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Forms / modals
  const [newEditionName, setNewEditionName] = useState('NST × Tekron 3.0 Agentic AI Hackathon');
  const [newEditionSlug, setNewEditionSlug] = useState<string>(campaign);
  const [newCampus, setNewCampus] = useState({
    code: campaignCampuses[0].key,
    displayName: campaignCampuses[0].name,
    eventId: '',
    isOutstation: true,
    starts: '',
    ends: '',
    seats: 15,
  });
  const [bypassTeam, setBypassTeam] = useState<TeamRow | null>(null);
  const [bypassReason, setBypassReason] = useState('');
  const [confirmPromote, setConfirmPromote] = useState(false);
  const [deletePs, setDeletePs] = useState<ProblemStatement | null>(null);
  const [pendingPhase, setPendingPhase] = useState<string | null>(null);
  const [judgeEmail, setJudgeEmail] = useState('');
  const [tieTeams, setTieTeams] = useState<string[]>([]);
  const [tieReason, setTieReason] = useState('');
  const [shortlistCount, setPromoteCount] = useState(15);
  const promoteCount = judgeRound === 'ROUND_2_FINAL' ? 1 : shortlistCount;
  const [coverage, setCoverage] = useState<ReviewCoverage[]>([]);
  const selectedEdition = editions.find((e) => e.id === editionId);
  const campusLinks =
    selectedEdition?.slug === campaign
      ? campaignCampuses.map(({ name, codes }) => ({
          name,
          count: campuses.filter((campus) => codes.includes(campus.code.toLowerCase())).length,
        }))
      : [];
  const [showNew, setShowNew] = useState(false);
  const [twist, setTwist] = useState({
    title: 'Hack Day Twist',
    body: '',
    releaseAt: '',
  });
  const [mealForm, setMealForm] = useState({
    code: '',
    label: '',
    opensAt: '',
    closesAt: '',
  });
  const [psForm, setPsForm] = useState({
    code: '',
    domain: '',
    title: '',
    description: '',
  });

  const canManageEdition = Boolean(caps['hackathon.manage_edition']);
  const canDirectEntry = Boolean(caps['hackathon.approve_direct_entry']);
  const duty = workspace?.campuses.find((c) => c.id === selectedCampusId);
  const canControlTimer = workspace
    ? !!duty?.timer
    : Boolean(caps['hackathon.control_phase_timer']);
  const canBroadcast = Boolean(caps['hackathon.broadcast']);
  const canAssignJudges = Boolean(caps['hackathon.assign_judges']);
  const canPromote = Boolean(caps['hackathon.publish_shortlist']);
  const canManageMeals = workspace ? !!duty?.meals : Boolean(caps['hackathon.manage_meals']);
  const canWinnerLogistics = Boolean(caps['hackathon.verify_winner_logistics']);

  const flash = useCallback((ok: string | null, bad: string | null) => {
    setMsg(ok);
    setErr(bad);
  }, []);

  const loadBootstrap = useCallback(async () => {
    const myCaps = workspace?.caps ?? {};
    setCaps(myCaps);
    setRoles(workspace?.roles ?? []);
    if (!myCaps['hackathon.view_submissions']) {
      setAuthState('forbidden');
      return;
    }
    const edRes = await tekronFetch('/v1/staff/hackathons');
    if (edRes.status === 401) {
      setAuthState('unauthenticated');
      return;
    }
    if (edRes.status === 403) {
      setAuthState('forbidden');
      return;
    }
    setAuthState('ready');
    if (!edRes.ok) {
      setErr('Unable to load editions. Refresh to retry.');
      return;
    }
    if (edRes.ok) {
      const list = ((await edRes.json())?.editions as Edition[]) ?? [];
      setEditions(list);
      setEditionId(
        (current) =>
          list.find(
            (e) => e.id === (current || new URLSearchParams(location.search).get('editionId')),
          )?.id ??
          list[0]?.id ??
          '',
      );
    }
  }, [workspace]);

  const overviewRequest = useRef<AbortController | null>(null);
  const stageRequest = useRef<AbortController | null>(null);
  const loadOverview = useCallback(async () => {
    if (!editionId) return;
    overviewRequest.current?.abort();
    const request = (overviewRequest.current = new AbortController());
    const res = await tekronFetch(`/v1/staff/hackathons/${editionId}/overview`, {
      signal: request.signal,
    });
    if (!res.ok) throw Error('Campus overview unavailable');
    if (res.ok) {
      const list = ((await res.json())?.campuses as CampusOverview[]) ?? [];
      if (request.signal.aborted) return;
      setCampuses(list.map((c) => ({ ...c, displayName: campusLabel(c.displayName) })));
      setSelectedCampusId(
        (current) =>
          list.find(
            (c) => c.id === (current || new URLSearchParams(location.search).get('campusId')),
          )?.id ??
          list[0]?.id ??
          '',
      );
    }
  }, [editionId]);

  const loadTabData = useCallback(async () => {
    if (!editionId) return;
    stageRequest.current?.abort();
    const controller = (stageRequest.current = new AbortController());
    async function read(url: string) {
      const r = await tekronFetch(url, { signal: controller.signal });
      if (!r.ok) throw Error('Stage unavailable');
      const data = await r.json();
      controller.signal.throwIfAborted();
      return data;
    }
    setRefreshing(true);
    try {
      const edSlug = editions.find((e) => e.id === editionId)?.slug ?? 'current';
      const jobs: Promise<void>[] = [];
      if (selectedCampusId && (tab === 'teams' || tab === 'overview')) {
        jobs.push(
          read(`/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/teams`).then(
            (data) => {
              if (!controller.signal.aborted) setTeams((data?.teams as TeamRow[]) ?? []);
            },
          ),
        );
      }
      if (selectedCampusId && tab === 'submissions') {
        jobs.push(
          read(
            `/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/submissions?round=${subRound}`,
          ).then((data) => {
            if (!controller.signal.aborted) setSubs((data?.submissions as SubRow[]) ?? []);
          }),
        );
      }
      if (selectedCampusId && tab === 'judging') {
        jobs.push(
          read(
            `/v1/staff/judging/leaderboard?campusId=${encodeURIComponent(selectedCampusId)}&round=${judgeRound}`,
          ).then((j) => {
            if (controller.signal.aborted) return;
            setRankings((j.rankings as RankedRow[]) ?? []);
            setCoverage(j.coverage ?? []);
            setJudgeStats((j.judgeStats as JudgeStat[]) ?? []);
          }),
        );
      }
      if (selectedCampusId && tab === 'hackday' && canManageMeals) {
        jobs.push(
          read(`/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/meal-slots`).then(
            (data) => {
              if (!controller.signal.aborted) setMeals((data?.slots as MealSlot[]) ?? []);
            },
          ),
        );
      }
      if (tab === 'logistics') {
        if (canWinnerLogistics)
          jobs.push(
            read(`/v1/staff/hackathons/${editionId}/winner-logistics`).then((data) => {
              if (!controller.signal.aborted) setWinners((data?.winners as WinnerRow[]) ?? []);
            }),
          );
        jobs.push(
          read(`/v1/staff/hackathons/${editionId}/appeals`).then((data) => {
            if (!controller.signal.aborted) setAppeals((data?.appeals as AppealRow[]) ?? []);
          }),
        );
        if (selectedCampusId) {
          jobs.push(
            read(`/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/rep-reports`).then(
              (data) => {
                if (!controller.signal.aborted) setRepReports((data?.reports as RepReport[]) ?? []);
              },
            ),
          );
        }
      }
      if (
        (tab === 'comms' || tab === 'overview') &&
        (canManageEdition || editions.find((e) => e.id === editionId)?.status === 'ACTIVE')
      ) {
        jobs.push(
          read(
            canManageEdition
              ? `/v1/staff/hackathons/${editionId}/problem-statements`
              : `/v1/hackathons/${edSlug}/problem-statements`,
          ).then((data) => {
            if (!controller.signal.aborted)
              setProblems((data?.problemStatements as ProblemStatement[]) ?? []);
          }),
        );
        if (tab === 'comms' && canBroadcast && selectedCampusId) {
          jobs.push(
            read(`/v1/staff/hackathons/${editionId}/broadcasts?campusId=${selectedCampusId}`).then(
              (data) => {
                if (!controller.signal.aborted)
                  setBroadcasts((data?.broadcasts as BroadcastRow[]) ?? []);
              },
            ),
          );
        }
      }
      const results = await Promise.allSettled(jobs);
      if (!controller.signal.aborted && results.some((r) => r.status === 'rejected'))
        setErr('Some stage data could not be loaded. Check access or refresh.');
    } finally {
      if (!controller.signal.aborted) setRefreshing(false);
    }
  }, [
    editionId,
    editions,
    selectedCampusId,
    tab,
    subRound,
    judgeRound,
    canManageMeals,
    canManageEdition,
    canWinnerLogistics,
    canBroadcast,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => void loadBootstrap().catch(() => setAuthState('forbidden')), 0);
    return () => clearTimeout(timer);
  }, [loadBootstrap]);

  useEffect(() => {
    const timer = setTimeout(
      () =>
        void loadOverview().catch((e) => {
          if (e.name !== 'AbortError') setErr('Campus overview unavailable.');
        }),
      0,
    );
    return () => {
      clearTimeout(timer);
      overviewRequest.current?.abort();
    };
  }, [loadOverview]);

  useEffect(() => {
    if (authState !== 'ready') return;
    const timer = setTimeout(() => void loadTabData(), 0);
    return () => {
      clearTimeout(timer);
      stageRequest.current?.abort();
    };
  }, [authState, loadTabData]);

  const activeCampus = campuses.find((c) => c.id === selectedCampusId) ?? null;

  const cutoff =
    promoteCount - (judgeRound === 'ROUND_1_PPT' ? (activeCampus?.directEntryCount ?? 0) : 0);
  const tiedRank =
    cutoff > 0 && rankings[cutoff - 1]?.rank === rankings[cutoff]?.rank
      ? rankings[cutoff]?.rank
      : undefined;
  const reviewRound = tab === 'submissions' ? subRound : judgeRound;
  const resultsHref = activeCampus
    ? '/tekron/staff/results?eventId=' +
      encodeURIComponent(activeCampus.eventId) +
      '&kind=' +
      (reviewRound === 'ROUND_1_PPT' ? 'SHORTLIST' : 'FINAL') +
      '&campusId=' +
      encodeURIComponent(activeCampus.id)
    : '/tekron/staff/results';
  function switchStage(stage: Tab, round = stage === 'judging' ? judgeRound : subRound) {
    stageRequest.current?.abort();
    setConfirmPromote(false);
    setPendingPhase(null);
    setTab(stage);
    if (stage === 'judging') {
      setRankings([]);
      setJudgeStats([]);
      setCoverage([]);
      setTieTeams([]);
      setTieReason('');
      setJudgeRound(round);
    }
    if (stage === 'submissions') {
      setSubs([]);
      setSubRound(round);
    }
    const url = new URL(location.href);
    url.searchParams.set('stage', stage);
    url.searchParams.set('round', round);
    history.replaceState(null, '', url);
  }
  function selectCampus(id: string, edition = editionId) {
    setBypassTeam(null);
    setBypassReason('');
    setJudgeEmail('');
    setMealForm({ code: '', label: '', opensAt: '', closesAt: '' });
    setTwist({ title: 'Hack Day Twist', body: '', releaseAt: '' });
    stageRequest.current?.abort();
    setTeams([]);
    setSubs([]);
    setRankings([]);
    setJudgeStats([]);
    setCoverage([]);
    setTieTeams([]);
    setTieReason('');
    setMeals([]);
    setRepReports([]);
    setWinners([]);
    setAppeals([]);
    setBroadcasts([]);
    setProblems([]);
    setConfirmPromote(false);
    setPendingPhase(null);
    flash(null, null);
    setSelectedCampusId(id);
    const url = new URL(location.href);
    url.searchParams.set('editionId', edition);
    if (id) url.searchParams.set('campusId', id);
    else url.searchParams.delete('campusId');
    history.replaceState(null, '', url);
  }
  const totals = useMemo(() => {
    return campuses.reduce(
      (acc, c) => ({
        teams: acc.teams + c.totalTeams,
        r1: acc.r1 + c.r1Submitted,
        shortlisted: acc.shortlisted + c.shortlistedCount,
        checkedIn: acc.checkedIn + c.checkedInCount,
        escalations: acc.escalations + c.openEscalations,
        mentors: acc.mentors + c.openMentorRequests,
      }),
      {
        teams: 0,
        r1: 0,
        shortlisted: 0,
        checkedIn: 0,
        escalations: 0,
        mentors: 0,
      },
    );
  }, [campuses]);

  const filteredTeams = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return q
      ? teams.filter((t) =>
          `${t.teamName} ${t.joinCode} ${t.trackStatus}`.toLowerCase().includes(q),
        )
      : teams;
  }, [teams, teamSearch]);

  async function runAction(path: string, body: object, message: string, method = 'POST') {
    try {
      const result = await tekronFetch(
        path.startsWith('/v1/') ? path : `/v1/staff/hackathons/${editionId}${path}`,
        {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      const json = await result.json().catch(() => ({}));
      if (!result.ok) {
        flash(null, json.detail || 'Action refused. Refresh the campus and retry.');
        return;
      }
      flash(json.teamName ? message + ' · ' + json.teamName : message, null);
      await Promise.all([loadOverview(), loadTabData(), refreshWorkspace()]);
    } catch {
      flash(null, 'Could not confirm the change. Refresh before trying again.');
    }
  }
  // Actions
  const createEdition = async () => {
    const festRes = await tekronFetch('/v1/fests/tekron');
    const festId = festRes.ok ? (await festRes.json())?.fest?.id : null;
    const res = await tekronFetch('/v1/staff/hackathons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        festId,
        slug: newEditionSlug.trim(),
        name: newEditionName.trim(),
        theme: 'Agentic AI',
        teamMin: 3,
        teamMax: 4,
        status: 'DRAFT',
      }),
    });
    if (res.ok) {
      const created = await res.json();
      setShowNew(false);
      setEditionId(created.id);
      flash('Hackathon edition created.', null);
      await loadBootstrap();
    } else {
      const j = await res.json().catch(() => ({}));
      flash(null, j.detail || 'Could not create edition.');
    }
  };

  const linkCampus = async () => {
    if (
      (selectedEdition?.status !== 'DRAFT' && !newCampus.starts) ||
      Boolean(newCampus.starts) !== Boolean(newCampus.ends) ||
      (newCampus.starts && newCampus.starts >= newCampus.ends) ||
      newCampus.seats < 1
    )
      return flash(null, 'Set a valid build window and shortlist capacity.');
    if (!editionId || !newCampus.eventId.trim())
      return flash(null, 'Choose a published team event.');
    const res = await tekronFetch(`/v1/staff/hackathons/${editionId}/campuses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: newCampus.eventId.trim(),
        code: newCampus.code.trim().toLowerCase(),
        displayName: newCampus.displayName.trim(),
        isOutstation: newCampus.isOutstation,
        hackathonStartsAt: toISOOrNull(newCampus.starts),
        hackathonEndsAt: toISOOrNull(newCampus.ends),
        shortlistTargetMin: Math.min(10, newCampus.seats),
        shortlistTargetMax: newCampus.seats,
      }),
    });
    if (res.ok) {
      flash(`Linked ${newCampus.displayName}.`, null);
      setNewCampus({ ...newCampus, eventId: '', starts: '', ends: '' });
      await loadOverview();
    } else {
      const j = await res.json().catch(() => ({}));
      flash(null, j.detail || 'Could not link campus.');
    }
  };

  const downloadCSV = async () => {
    if (!editionId || !selectedCampusId) return;
    const res = await tekronFetch(
      `/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/export.csv`,
    );
    if (!res.ok) return flash(null, 'CSV export failed.');
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = `hackathon-${activeCampus?.code ?? 'campus'}-export.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const approveDirectEntry = async () => {
    if (!bypassTeam || bypassReason.trim().length < 5)
      return flash(null, 'Enter an approval reason (min 5 chars).');
    const res = await tekronFetch(
      `/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/direct-entry`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teamId: bypassTeam.teamId,
          reason: bypassReason.trim(),
        }),
      },
    );
    if (res.ok) {
      flash(`${bypassTeam.teamName} approved for Direct Entry.`, null);
      setBypassTeam(null);
      setBypassReason('');
      await Promise.all([loadOverview(), loadTabData()]);
    } else {
      const j = await res.json().catch(() => ({}));
      flash(null, j.detail || 'Direct-entry approval failed.');
    }
  };

  const grantLateOverride = async (subId: string) => {
    const reason = window
      .prompt(
        'Why does this draft need 30 extra minutes? The extension starts at the deadline or now, whichever is later.',
      )
      ?.trim();
    if (!reason) return;
    const res = await tekronFetch(
      `/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/submissions/${subId}/late-override`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      },
    );
    if (res.ok) {
      flash('Late submission override granted.', null);
      await loadTabData();
    } else
      flash(null, (await res.json().catch(() => ({}))).detail || 'Failed to grant late override.');
  };

  const setPhase = (phase: string) => {
    if (!activeCampus) return;
    setPendingPhase(phase);
  };

  const confirmSetPhase = async (phase: string) => {
    setPendingPhase(null);
    const res = await tekronFetch(
      `/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/phase`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phase,
          expectedPhase: activeCampus?.currentPhase,
          durationMinutes: phase === 'HACKING' ? buildMinutes : 0,
        }),
      },
    );
    if (res.ok) {
      flash(`${activeCampus?.displayName} moved to ${phase}.`, null);
      await loadOverview();
    } else flash(null, (await res.json().catch(() => ({}))).detail || 'Phase update failed.');
  };

  const saveTwist = async () => {
    const res = await tekronFetch(
      `/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/twist`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: twist.title,
          body: twist.body,
          releaseAt: twist.releaseAt ? toISOOrNull(twist.releaseAt) : new Date().toISOString(),
        }),
      },
    );
    flash(
      res.ok ? 'Twist saved (hidden until release + check-in).' : null,
      res.ok ? null : 'Could not save twist.',
    );
  };

  const createMealSlot = async () => {
    if (!mealForm.code.trim() || !mealForm.label.trim()) return;
    const res = await tekronFetch(
      `/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/meal-slots`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...mealForm,
          opensAt: toISOOrNull(mealForm.opensAt),
          closesAt: toISOOrNull(mealForm.closesAt),
        }),
      },
    );
    if (res.ok) {
      setMealForm({ code: '', label: '', opensAt: '', closesAt: '' });
      flash('Meal slot created.', null);
      await loadTabData();
    } else flash(null, 'Could not create meal slot.');
  };

  const assignJudge = async () => {
    const res = await tekronFetch(
      `/v1/staff/hackathons/${editionId}/campuses/${selectedCampusId}/judges`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: judgeEmail.trim(), round: judgeRound }),
      },
    );
    if (res.ok) {
      flash(`Assigned ${judgeEmail} as ${judgeRound} judge.`, null);
      setJudgeEmail('');
    } else {
      const j = await res.json().catch(() => ({}));
      flash(null, j.detail || 'Judge assignment failed.');
    }
  };

  const autoAssign = async () => {
    if (!selectedCampusId) return flash(null, 'Choose a campus first.');
    const res = await tekronFetch(
      `/v1/staff/hackathons/${editionId}/assign-teams/${judgeRound}?campusId=${encodeURIComponent(selectedCampusId)}`,
      {
        method: 'POST',
      },
    );
    if (res.ok) {
      const j = await res.json();
      flash(
        `Assigned ${j.assigned} ${judgeRound === 'ROUND_1_PPT' ? 'cross-campus' : 'campus final'} slots.`,
        null,
      );
      await loadTabData();
    } else {
      const j = await res.json().catch(() => ({}));
      flash(null, j.detail || 'Judge allocation failed.');
    }
  };

  const [promoting, setPromoting] = useState(false);
  const promotionLock = useRef(false);
  const promoteTop = async () => {
    if (promotionLock.current || !activeCampus) return;
    promotionLock.current = true;
    setPromoting(true);
    try {
      const res = await tekronFetch('/v1/staff/judging/leaderboard/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campusId: selectedCampusId,
          round: judgeRound,
          count: promoteCount,
          ...(tiedRank ? { tieTeams, tieReason } : {}),
        }),
      });
      if (res.ok) {
        const j = await res.json();
        flash(`Promoted top ${j.promoted} teams to ${j.kind} draft.`, null);
      } else {
        const j = await res.json().catch(() => ({}));
        flash(null, j.detail || 'Promote blocked (check for cut-off tie or insufficient teams).');
      }
    } catch {
      flash(null, 'Could not confirm promotion. Check the draft before retrying.');
    } finally {
      promotionLock.current = false;
      setPromoting(false);
      setConfirmPromote(false);
    }
  };

  const updateWinner = async (teamId: string, patch: Record<string, string>) => {
    const res = await tekronFetch(`/v1/staff/hackathons/${editionId}/winner-logistics/${teamId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      flash('Winner logistics updated.', null);
      await loadTabData();
    } else flash(null, (await res.json().catch(() => ({}))).detail || 'Update failed.');
  };

  const resolveAppeal = async (id: string, status: string, resolution: string) => {
    const res = await tekronFetch(`/v1/staff/hackathons/appeals/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, resolution }),
    });
    if (res.ok) {
      flash(`Appeal marked ${status}.`, null);
      await loadTabData();
    } else flash(null, 'Could not update appeal. Check the reason and refresh.');
  };

  const resolveReport = async (id: string, resolution: string) => {
    const res = await tekronFetch(`/v1/staff/hackathons/rep-reports/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'RESOLVED', resolution }),
    });
    if (res.ok) {
      flash('Escalation resolved.', null);
      await Promise.all([loadOverview(), loadTabData()]);
    }
  };

  const savePS = async () => {
    const res = await tekronFetch(`/v1/staff/hackathons/${editionId}/problem-statements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        problems.some((p) => p.code === psForm.code.trim())
          ? psForm
          : { ...psForm, sortOrder: problems.length + 1 },
      ),
    });
    if (res.ok) {
      flash(`Saved ${psForm.code}.`, null);
      setPsForm({ code: '', domain: '', title: '', description: '' });
      await loadTabData();
    } else flash(null, 'Could not save problem statement.');
  };

  if (authState === 'loading') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-zinc-400">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin text-indigo-400" /> Loading Command Center…
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/10">
          <Lock className="h-6 w-6 text-indigo-400" />
        </div>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-white">Command Center Locked</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Sign in with your SRC, Campus Lead, Rep, or Faculty account.
        </p>
        <Link
          href={tekronSignInUrl('/tekron/staff/hackathon')}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Sign in to Tekron <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  if (authState === 'forbidden') {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10">
          <ShieldCheck className="h-6 w-6 text-rose-400" />
        </div>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-white">
          403 — Access Restricted
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Only authorised hackathon staff can open this workspace. Ask SRC to assign your role.
        </p>
        <Link
          href="/tekron/hackathon"
          className="mt-6 inline-flex rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-zinc-200 hover:bg-zinc-800"
        >
          Go to Hackathon Landing
        </Link>
      </div>
    );
  }

  const navTabs: Array<{
    id: Tab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'teams', label: 'Teams & Bypass', icon: Users },
    { id: 'submissions', label: 'Submissions', icon: FileText },
    { id: 'judging', label: 'Judging & Promote', icon: Gavel },
    { id: 'hackday', label: '12-Hr Hack Day', icon: Clock },
    { id: 'logistics', label: 'Logistics & Appeals', icon: Trophy },
    { id: 'comms', label: 'Broadcasts & PS', icon: Megaphone },
  ];

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 text-zinc-100 sm:px-6">
      {/* Command Header */}
      <header className="relative overflow-hidden rounded-2xl border border-zinc-800/90 bg-gradient-to-br from-zinc-900 via-zinc-950 to-indigo-950/30 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> LIVE OPS
              </span>
              {roles.slice(0, 3).map((r) => (
                <span
                  key={r}
                  className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-300"
                >
                  {r.replaceAll('_', ' ')}
                </span>
              ))}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Hackathon Command Center
            </h1>
            <p className="text-xs text-zinc-400 sm:text-sm">
              {editions[0]?.name || 'NST × Tekron 3.0'} · Separate dynamic campuses · URL-only
              submissions
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeCampus && (
              <>
                <Link
                  href={`/tekron/staff/events/${encodeURIComponent(activeCampus.eventId)}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-emerald-500/60 hover:bg-zinc-800"
                >
                  Open Event <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
                {caps['fest.ops'] && (
                  <Link
                    href="/tekron/staff/head"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-emerald-500/60 hover:bg-zinc-800"
                  >
                    Campus Dept <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void downloadCSV()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800"
                >
                  <Download className="h-3.5 w-3.5" /> Export {activeCampus.displayName} CSV
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void Promise.all([loadOverview(), loadTabData()])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {/* KPI Ribbon */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Total Teams', totals.teams, 'text-white'],
            ['R1 Submitted', totals.r1, 'text-indigo-300'],
            ['Shortlisted', totals.shortlisted, 'text-violet-300'],
            ['Teams checked in', totals.checkedIn, 'text-emerald-300'],
            ['Mentor Queue', totals.mentors, 'text-cyan-300'],
            [
              'Escalations',
              totals.escalations,
              totals.escalations > 0 ? 'text-rose-400' : 'text-zinc-400',
            ],
          ].map(([label, val, cls]) => (
            <div
              key={String(label)}
              className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3.5 py-2.5"
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                {label}
              </p>
              <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${cls}`}>{val}</p>
            </div>
          ))}
        </div>
      </header>

      {/* Toasts */}
      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {err}
        </div>
      )}

      {/* Edition / Campus Setup if empty */}
      {editionId && tab === 'overview' && (
        <AutomationBanner
          key={JSON.stringify(selectedEdition)}
          editionId={editionId}
          canToggle={canManageEdition}
        />
      )}
      {editionId && canManageEdition && tab === 'overview' && (
        <button className="text-sm text-indigo-300" onClick={() => setShowNew(!showNew)}>
          {showNew ? 'Close new edition form' : '+ New edition'}
        </button>
      )}
      {(!editionId || showNew) && canManageEdition && (
        <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Plus className="h-5 w-5 text-indigo-400" /> Create Hackathon Edition
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={newEditionName}
              onChange={(e) => setNewEditionName(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
            />
            <input
              value={newEditionSlug}
              onChange={(e) => setNewEditionSlug(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => void createEdition()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Create Edition
          </button>
        </section>
      )}

      {editions.length > 1 && (
        <select
          className="rounded bg-zinc-900 p-3"
          aria-label="Edition"
          value={editionId}
          onChange={(e) => {
            overviewRequest.current?.abort();
            setCampuses([]);
            selectCampus('', e.target.value);
            setEditionId(e.target.value);
          }}
        >
          {editions.map((ed) => (
            <option key={ed.id} value={ed.id}>
              {ed.name}
            </option>
          ))}
        </select>
      )}
      {activeCampus && caps['results.publish'] && (
        <Link className="text-indigo-300" href={resultsHref}>
          Review {activeCampus.displayName} {reviewRound === 'ROUND_1_PPT' ? 'shortlist' : 'final'}{' '}
          draft
        </Link>
      )}
      {campuses.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {campuses.map((c) => {
            const active = c.id === selectedCampusId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  if (c.id !== selectedCampusId) selectCampus(c.id);
                }}
                className={`group rounded-2xl border p-4 text-left transition ${
                  active
                    ? 'border-indigo-500/80 bg-indigo-500/10 shadow-[0_0_0_1px_rgba(99,102,241,0.3)]'
                    : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">{c.displayName}</span>
                  <span className="rounded-full border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                    {c.currentPhase}
                  </span>
                </div>
                <div className="mt-3 space-y-1.5">
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>R1 Decks</span>
                    <span className="font-mono text-zinc-200">
                      {c.r1Submitted}/{c.totalTeams || 0}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all"
                      style={{ width: `${pct(c.r1Submitted, c.totalTeams)}%` }}
                    />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] text-zinc-400">
                  <span>
                    Shortlisted: <strong className="text-zinc-200">{c.shortlistedCount}</strong>
                  </span>
                  <span>
                    Present:{' '}
                    <strong className="text-emerald-300">
                      {c.checkedInCount} teams · {c.attendees ?? '—'} people
                    </strong>
                  </span>
                  {c.openEscalations > 0 && (
                    <span className="font-semibold text-rose-400">{c.openEscalations} alert</span>
                  )}
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* Navigation Tabs */}
      {editionId && (
        <nav className="flex gap-1.5 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/70 p-1.5">
          {navTabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id !== tab) switchStage(id);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                tab === id
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </nav>
      )}

      {tab === 'overview' &&
        canManageEdition &&
        selectedEdition &&
        selectedEdition.status !== 'ARCHIVED' && (
          <details
            key={JSON.stringify(selectedEdition)}
            open={selectedEdition.status === 'DRAFT'}
            className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm"
          >
            <summary className="cursor-pointer font-semibold">
              {selectedEdition.name} · {selectedEdition.status} · Schedule in IST
            </summary>
            <p className="my-3 text-xs text-zinc-400">
              Leave unconfirmed dates blank in draft. Activation publishes the schedule and any
              saved problem statements. Set the upload deadline 8 hours and 30 minutes after
              development starts. Link published team events with 3–4 members. Registration must
              finish by the PPT deadline. Leave time for review, appeals and RSVP before each campus
              build.
            </p>
            {campusLinks.length > 0 && (
              <div className="my-4">
                <p className="text-xs text-zinc-300">
                  Link one event per campus. Pune competes locally and hosts the showcase.
                </p>
                <ul
                  className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4"
                  aria-label="Campus event links"
                >
                  {campusLinks.map(({ name, count }) => (
                    <li key={name} className="rounded-lg bg-zinc-950 p-3">
                      {name}
                      <span
                        className={
                          count === 1
                            ? 'block text-xs text-emerald-300'
                            : 'block text-xs text-amber-300'
                        }
                      >
                        {count === 1 ? 'Linked' : count === 0 ? 'Needs event' : 'Duplicate links'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const values = new FormData(e.currentTarget);
                const dates = Object.fromEntries(
                  Object.keys(deadlines).map((key) => [key, toISOOrNull(String(values.get(key)))]),
                );
                const status =
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ||
                  selectedEdition.status;
                if (status === 'ACTIVE' && Object.values(dates).some((date) => !date)) {
                  flash(null, 'Fill in every deadline before activating the edition.');
                  return;
                }
                if (
                  status === 'ARCHIVED' &&
                  !window.confirm(
                    'Archive this edition permanently? Participant editing will close.',
                  )
                )
                  return;
                await runAction(
                  '',
                  {
                    status,
                    replaceDraftSchedule: selectedEdition.status === 'DRAFT',
                    ...dates,
                  },
                  'Edition updated',
                  'PATCH',
                );
                await loadBootstrap();
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(Object.keys(deadlines) as (keyof typeof deadlines)[]).map((k) => (
                  <label className="text-xs text-zinc-300" key={k}>
                    {deadlines[k]}
                    <input
                      type="datetime-local"
                      name={k}
                      required={selectedEdition.status !== 'DRAFT'}
                      defaultValue={toLocalInput(selectedEdition[k])}
                      className="mt-1 block w-full rounded bg-zinc-950 p-2"
                    />
                  </label>
                ))}
              </div>
              <div className="mt-4 flex gap-4">
                <button className="rounded bg-indigo-600 px-3 py-2">Save schedule</button>
                {selectedEdition.status === 'DRAFT' ? (
                  <button value="ACTIVE">Check setup and activate</button>
                ) : (
                  <button value="ARCHIVED">Archive after closeout</button>
                )}
              </div>
            </form>
          </details>
        )}
      {/* TAB: OVERVIEW */}
      {tab === 'overview' && editionId && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 lg:col-span-2">
            <h2 className="text-sm font-semibold text-white">
              {activeCampus ? `${activeCampus.displayName} — Funnel Breakdown` : 'Campus Funnel'}
            </h2>
            {activeCampus ? (
              <div className="space-y-3">
                {[
                  [
                    'Registered Teams',
                    activeCampus.totalTeams,
                    Math.max(activeCampus.totalTeams, 1),
                    'bg-zinc-400',
                  ],
                  [
                    'Round 1 Submitted',
                    activeCampus.r1Submitted,
                    Math.max(activeCampus.totalTeams, 1),
                    'bg-indigo-500',
                  ],
                  [
                    'Direct Entry (SRC Bypass)',
                    activeCampus.directEntryCount,
                    Math.max(activeCampus.totalTeams, 1),
                    'bg-cyan-500',
                  ],
                  [
                    'Shortlisted for R2',
                    activeCampus.shortlistedCount,
                    Math.max(activeCampus.totalTeams, 1),
                    'bg-violet-500',
                  ],
                  [
                    'R2 Confirmed',
                    activeCampus.r2ConfirmedCount,
                    Math.max(activeCampus.shortlistedCount, 1),
                    'bg-emerald-500',
                  ],
                  [
                    'Teams with ≥1 check-in',
                    activeCampus.checkedInCount,
                    Math.max(activeCampus.shortlistedCount, 1),
                    'bg-teal-400',
                  ],
                  [
                    'Final Submitted',
                    activeCampus.finalSubmitted,
                    Math.max(activeCampus.checkedInCount, 1),
                    'bg-amber-400',
                  ],
                ].map(([label, val, den, color]) => (
                  <div key={String(label)} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-300">{label}</span>
                      <span className="font-mono font-semibold text-white">{val}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className={`h-full rounded-full ${color}`}
                        style={{ width: `${pct(Number(val), Number(den))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-400">
                Select or link a campus above to view its live funnel.
              </p>
            )}
          </div>

          <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <BookOpen className="h-4 w-4 text-indigo-400" /> Quick Actions
            </h2>
            <div className="flex flex-col gap-2 text-xs">
              <Link
                href="/tekron/staff/roster"
                className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-200 hover:border-indigo-500/50"
              >
                <span>Assign Roles (Roster)</span> <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              {Boolean(caps['checkin.assigned']) && (
                <Link
                  href="/tekron/staff/checkin"
                  className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-200 hover:border-indigo-500/50"
                >
                  <span>Gate QR Check-in</span> <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              )}
              <Link
                href="/tekron/staff/mentor"
                className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-200 hover:border-indigo-500/50"
              >
                <span>Mentor Help Queue ({totals.mentors})</span>{' '}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href={resultsHref}
                className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-200 hover:border-indigo-500/50"
              >
                <span>Publish Official Results</span> <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {canManageEdition && (
              <div className="space-y-2 border-t border-zinc-800 pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                  Link or edit a campus
                  {activeCampus && (
                    <button
                      className="ml-2 text-indigo-300"
                      onClick={() =>
                        setNewCampus({
                          code: activeCampus.code,
                          eventId: activeCampus.eventId,
                          displayName: activeCampus.displayName,
                          isOutstation: activeCampus.isOutstation ?? false,
                          starts: toLocalInput(activeCampus.hackathonStartsAt),
                          ends: toLocalInput(activeCampus.hackathonEndsAt),
                          seats: activeCampus.shortlistTargetMax ?? 15,
                        })
                      }
                    >
                      Edit {activeCampus.displayName}
                    </button>
                  )}
                </p>
                {selectedEdition?.slug === campaign ? (
                  <select
                    className="block w-full rounded bg-zinc-950 p-2 text-xs"
                    aria-label="Registration campus"
                    value={newCampus.code}
                    onChange={(e) => {
                      const code = e.target.value;
                      setNewCampus({
                        ...newCampus,
                        code,
                        displayName: campaignCampuses.find((c) => c.key === code)?.name ?? code,
                        eventId: '',
                        starts: '',
                        ends: '',
                        isOutstation: code !== 'pune',
                      });
                    }}
                  >
                    {campaignCampuses.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={newCampus.code}
                    onChange={(e) =>
                      setNewCampus({
                        ...newCampus,
                        code: e.target.value,
                        isOutstation: e.target.value.trim().toLowerCase() !== 'pune',
                      })
                    }
                    placeholder="code (e.g., pune)"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs"
                  />
                )}
                <input
                  value={newCampus.displayName}
                  onChange={(e) => setNewCampus({ ...newCampus, displayName: e.target.value })}
                  placeholder="Display Name"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                />
                <select
                  className="block w-full rounded bg-zinc-950 p-2 text-xs"
                  aria-label="Campus event"
                  value={newCampus.eventId}
                  onChange={(e) => setNewCampus({ ...newCampus, eventId: e.target.value })}
                >
                  <option value="">Select a team event</option>
                  {workspace?.events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} · {ev.department}
                    </option>
                  ))}
                </select>
                <label className="block text-xs">
                  <input
                    type="checkbox"
                    checked={newCampus.isOutstation}
                    onChange={(e) =>
                      setNewCampus({
                        ...newCampus,
                        isOutstation: e.target.checked,
                      })
                    }
                  />{' '}
                  Outstation accommodation
                </label>
                <label className="block text-xs">
                  Shortlist seats including direct entry{' '}
                  <input
                    type="number"
                    min={activeCampus?.directEntryCount ? 2 : 1}
                    max={50}
                    className="w-16 rounded bg-zinc-950 p-2"
                    value={newCampus.seats}
                    onChange={(e) =>
                      setNewCampus({
                        ...newCampus,
                        seats: Number(e.target.value),
                      })
                    }
                  />
                </label>
                {(['starts', 'ends'] as const).map((k) => (
                  <label className="block text-xs" key={k}>
                    {k === 'starts' ? 'Development starts' : 'Upload closes'} (IST)
                    <input
                      type="datetime-local"
                      className="block w-full rounded bg-zinc-950 p-2"
                      value={newCampus[k]}
                      onChange={(e) => setNewCampus({ ...newCampus, [k]: e.target.value })}
                    />
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() => void linkCampus()}
                  className="w-full rounded-lg bg-zinc-800 py-1.5 text-xs font-semibold text-white hover:bg-indigo-600"
                >
                  Save campus
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: TEAMS & BYPASS */}
      {tab === 'teams' && (
        <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
          <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800 bg-zinc-950/60 p-4">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
              <input
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder="Search team name, join code, or status…"
                style={{ paddingLeft: 36 }}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-2 pr-3 text-xs text-white"
              />
            </div>
            <span className="font-mono text-xs text-zinc-400">{filteredTeams.length} teams</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Members</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Demo Slot</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredTeams.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                      No teams registered on {activeCampus?.displayName} yet.
                    </td>
                  </tr>
                ) : (
                  filteredTeams.map((t) => (
                    <tr key={t.teamId} className="hover:bg-zinc-800/30">
                      <td className="px-4 py-3 font-semibold text-white">
                        {activeCampus?.eventId ? (
                          <Link
                            href={`/tekron/staff/desk?eventId=${encodeURIComponent(activeCampus.eventId)}&q=${encodeURIComponent(t.teamName)}`}
                            className="inline-flex items-center gap-1 text-white transition hover:text-emerald-300 hover:underline"
                            title="View team members in Participant Desk"
                          >
                            {t.teamName}
                            <ArrowUpRight className="h-3.5 w-3.5 opacity-60" aria-hidden />
                          </Link>
                        ) : (
                          t.teamName
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-300">{t.joinCode || '—'}</td>
                      <td className="px-4 py-3">{t.memberCount}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeClass(t.trackStatus)}`}
                        >
                          {t.trackStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-zinc-400">
                        {t.demoSlotOrder
                          ? `#${t.demoSlotOrder} ${t.demoRoom} · ${toLocalInput(t.demoStartsAt).replace('T', ' ')} IST`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {activeCampus?.currentPhase === 'SHORTLISTED' &&
                          canManageEdition &&
                          t.released && (
                            <form
                              className="flex gap-2"
                              onSubmit={(e) => {
                                e.preventDefault();
                                const values = new FormData(e.currentTarget);
                                const tieTeam = values.get('tieTeam');
                                const until = toISOOrNull(
                                  String(new FormData(e.currentTarget).get('until')),
                                );
                                if (until)
                                  void runAction(
                                    `/campuses/${selectedCampusId}/reserve`,
                                    {
                                      releasedTeamId: t.teamId,
                                      until,
                                      ...(tieTeam
                                        ? {
                                            tieTeam,
                                            tieReason: values.get('tieReason'),
                                          }
                                        : {}),
                                    },
                                    'Seat offered',
                                  );
                              }}
                            >
                              <label>
                                RSVP by (IST)
                                <input
                                  required
                                  type="datetime-local"
                                  name="until"
                                  className="block bg-zinc-900"
                                />
                              </label>
                              <details>
                                <summary>Only for tied reserves</summary>
                                <select name="tieTeam" className="block bg-zinc-900">
                                  <option value="">Use ranking</option>
                                  {teams
                                    .filter((row) => row.trackStatus === 'R1_SUBMITTED')
                                    .map((row) => (
                                      <option key={row.teamId} value={row.teamId}>
                                        {row.teamName}
                                      </option>
                                    ))}
                                </select>
                                <input
                                  className="bg-zinc-900"
                                  name="tieReason"
                                  placeholder="Panel decision and reason"
                                />
                              </details>
                              <button className="text-indigo-300">Offer to next reserve</button>
                            </form>
                          )}
                        {(canManageEdition || caps['hackathon.manage_campus']) &&
                          ['R2_CONFIRMED', 'R2_CHECKED_IN', 'FINAL_SUBMITTED'].includes(
                            t.trackStatus,
                          ) && (
                            <details>
                              <summary className="cursor-pointer text-indigo-300">
                                Schedule demo
                              </summary>
                              <form
                                className="grid gap-2 py-2"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const f = new FormData(e.currentTarget);
                                  void runAction(
                                    `/campuses/${selectedCampusId}/demo-schedule`,
                                    {
                                      slots: [
                                        {
                                          teamId: t.teamId,
                                          room: f.get('room'),
                                          slotOrder: Number(f.get('order')),
                                          startsAt: toISOOrNull(String(f.get('start'))),
                                          endsAt: toISOOrNull(String(f.get('end'))),
                                        },
                                      ],
                                    },
                                    'Demo saved',
                                    'PUT',
                                  );
                                }}
                              >
                                <input
                                  className="bg-zinc-900 p-2"
                                  required
                                  name="order"
                                  type="number"
                                  min="1"
                                  placeholder="Order"
                                  defaultValue={t.demoSlotOrder ?? ''}
                                />
                                <input
                                  className="bg-zinc-900 p-2"
                                  required
                                  name="room"
                                  placeholder="Room"
                                  defaultValue={t.demoRoom}
                                />
                                <label>
                                  Start (IST){' '}
                                  <input
                                    required
                                    type="datetime-local"
                                    name="start"
                                    defaultValue={toLocalInput(t.demoStartsAt)}
                                  />
                                </label>
                                <label>
                                  End (IST) <input required type="datetime-local" name="end" />
                                </label>
                                <button>Save and notify team</button>
                              </form>
                            </details>
                          )}
                        {canDirectEntry &&
                          !activeCampus?.directEntryCount &&
                          (activeCampus?.shortlistTargetMax ?? 15) > 1 &&
                          ['REGISTERED', 'FORMING'].includes(t.trackStatus) && (
                            <button
                              type="button"
                              onClick={() => {
                                setBypassTeam(t);
                                setBypassReason(t.directEntryReason || '');
                              }}
                              className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                            >
                              Direct Entry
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
      )}

      {/* TAB: SUBMISSIONS */}
      {tab === 'submissions' && (
        <SubmissionsPanel
          subs={subs}
          subRound={subRound}
          onRound={(round) => switchStage('submissions', round)}
          canManageEdition={canManageEdition || !!caps['hackathon.manage_campus']}
          grantLateOverride={grantLateOverride}
        />
      )}

      {/* TAB: JUDGING & PROMOTE */}
      {tab === 'judging' && (
        <>
          {canPromote && tiedRank && (
            <fieldset className="space-y-3 rounded-xl border border-amber-400/40 p-4 text-sm">
              <legend>Panel decision · rank {tiedRank}</legend>
              <p>
                Select {cutoff - tiedRank + 1} from the teams still tied after rubric tie-breaks.
              </p>
              <div className="flex flex-wrap gap-4">
                {rankings
                  .filter((team) => team.rank === tiedRank)
                  .map((team) => (
                    <label key={team.teamId}>
                      <input
                        type="checkbox"
                        checked={tieTeams.includes(team.teamId)}
                        onChange={(e) =>
                          setTieTeams(
                            e.target.checked
                              ? [...tieTeams, team.teamId]
                              : tieTeams.filter((id) => id !== team.teamId),
                          )
                        }
                      />{' '}
                      {team.teamName}
                    </label>
                  ))}
              </div>
              <textarea
                className="w-full rounded bg-zinc-950 p-3"
                value={tieReason}
                onChange={(e) => setTieReason(e.target.value)}
                placeholder="Record the panel decision and reason"
              />
            </fieldset>
          )}
          <JudgingPanel
            judgeRound={judgeRound}
            onRound={(round) => switchStage('judging', round)}
            activeCampus={activeCampus}
            rankings={rankings}
            judgeStats={judgeStats}
            coverage={coverage}
            canReopen={canManageEdition || !!caps['hackathon.manage_campus']}
            reopen={(id, reason) =>
              runAction(`/v1/staff/judging/evaluations/${id}/reopen`, { reason }, 'Review reopened')
            }
            canManageEdition={canManageEdition}
            canAssignJudges={canAssignJudges}
            canPromote={canPromote}
            promoting={promoting}
            promoteCount={promoteCount}
            setPromoteCount={(n) => {
              setPromoteCount(n);
              setTieTeams([]);
              setTieReason('');
            }}
            judgeEmail={judgeEmail}
            setJudgeEmail={setJudgeEmail}
            assignJudge={assignJudge}
            autoAssign={autoAssign}
            setConfirmPromote={setConfirmPromote}
          />
        </>
      )}

      {tab === 'hackday' &&
        canManageEdition &&
        selectedEdition?.status === 'ACTIVE' &&
        activeCampus &&
        [
          'REGISTRATION',
          'R1_SUBMISSION',
          'R1_EVAL',
          'SHORTLISTED',
          'HACKING',
          'FINAL_SUBMISSION',
          'DEMOS',
          'JUDGING',
        ].includes(activeCampus.currentPhase) && (
          <details className="rounded-xl border border-amber-500/40 p-4">
            <summary className="cursor-pointer text-sm text-amber-200">
              Close {activeCampus.displayName} without a winner
            </summary>
            <p className="my-3 text-sm">
              For an expired round with no qualifying entries or no accepted invitations. This
              permanently ends competition at this campus. Check direct entries, extensions and
              appeals first.
            </p>
            <form
              key={activeCampus.id}
              className="flex flex-wrap gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const noAwardReason = String(new FormData(e.currentTarget).get('reason')).trim();
                if (
                  window.confirm(
                    'End ' + activeCampus.displayName + ' without an award? This cannot be undone.',
                  )
                )
                  void runAction(
                    '/campuses/' + activeCampus.id + '/phase',
                    { expectedPhase: activeCampus.currentPhase, phase: 'COMPLETED', noAwardReason },
                    'Campus closed without award',
                  );
              }}
            >
              <input
                className="grow rounded bg-zinc-950 p-2"
                name="reason"
                required
                minLength={10}
                maxLength={500}
                aria-label="Reason for no award"
                placeholder="Reason for closing without an award"
              />
              <button className="rounded border px-3 py-2">Review closure</button>
            </form>
          </details>
        )}
      {/* TAB: 12-HR HACK DAY */}
      {tab === 'hackday' && (
        <HackDayPanel
          canControlTimer={canControlTimer}
          canManageEdition={canManageEdition}
          canManageMeals={canManageMeals}
          activeCampus={activeCampus}
          setPhase={setPhase}
          twist={twist}
          setTwist={setTwist}
          saveTwist={saveTwist}
          meals={meals}
          mealForm={mealForm}
          setMealForm={setMealForm}
          createMealSlot={createMealSlot}
        />
      )}

      {/* TAB: LOGISTICS & APPEALS */}
      {tab === 'logistics' && (
        <>
          {activeCampus &&
            (canManageEdition || caps['hackathon.submit_rep_report']) &&
            selectedEdition?.status === 'ACTIVE' && (
              <form
                key={activeCampus.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 p-4 text-xs"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  void runAction(
                    `/campuses/${selectedCampusId}/rep-reports`,
                    Object.fromEntries(data.entries()),
                    'Campus report filed',
                  );
                }}
              >
                <strong>{activeCampus.displayName} · Report</strong>
                <select
                  className="rounded bg-zinc-950 p-2"
                  name="reportType"
                  aria-label="Report type"
                >
                  {[
                    'PRE_EVENT_CHECKLIST',
                    'LIVE_CHECKIN',
                    'DEVIATION_ESCALATION',
                    'WINNER_VERIFICATION',
                    'POST_EVENT_REPORT',
                  ].map((v) => (
                    <option key={v} value={v}>
                      {v.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
                <select name="severity" className="rounded bg-zinc-950 p-2" aria-label="Severity">
                  {['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <input
                  className="grow rounded bg-zinc-950 p-2"
                  required
                  minLength={3}
                  maxLength={2000}
                  name="summary"
                  placeholder="What happened and what is needed?"
                />
                <button className="rounded bg-indigo-600 p-2">File report</button>
              </form>
            )}
          <LogisticsPanel
            winners={winners}
            appeals={appeals}
            repReports={repReports}
            canWinnerLogistics={canWinnerLogistics}
            canManageEdition={canManageEdition}
            updateWinner={updateWinner}
            resolveAppeal={resolveAppeal}
            resolveReport={resolveReport}
          />
        </>
      )}

      {/* TAB: BROADCASTS & PROBLEM STATEMENTS */}
      {tab === 'comms' && (
        <div className="grid gap-5 lg:grid-cols-2">
          {canBroadcast && activeCampus && (
            <BroadcastComposer
              key={editionId + activeCampus.id}
              canSendAll={canManageEdition}
              edition={editionId}
              campus={activeCampus}
              history={broadcasts}
              refresh={loadTabData}
            />
          )}

          <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <BookOpen className="h-4 w-4 text-cyan-400" /> Problem Statements ({problems.length})
            </h2>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {problems.length === 0 && (
                <p className="text-xs text-zinc-400">
                  No problem statements yet. Add them when the briefs are ready.
                </p>
              )}
              {problems.map((p) => (
                <div
                  key={p.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[10px] text-indigo-300">
                      {p.code} · {p.domain}
                    </p>
                    <p className="font-semibold text-white">{p.title}</p>
                    {p.description && (
                      <p className="mt-1 line-clamp-2 text-[11px] text-zinc-400">{p.description}</p>
                    )}
                  </div>
                  {canManageEdition && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPsForm({
                            code: p.code,
                            domain: p.domain,
                            title: p.title,
                            description: p.description || '',
                          })
                        }
                        className="rounded-md border border-zinc-700 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-emerald-500/60 hover:text-emerald-300"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletePs(p)}
                        className="rounded-md border border-rose-500/30 px-2.5 py-1 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/10"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {canManageEdition && (
              <div className="space-y-2 border-t border-zinc-800 pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={psForm.code}
                    onChange={(e) => setPsForm({ ...psForm, code: e.target.value })}
                    placeholder="PS-11"
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs"
                  />
                  <input
                    value={psForm.domain}
                    onChange={(e) => setPsForm({ ...psForm, domain: e.target.value })}
                    placeholder="Domain"
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <input
                  value={psForm.title}
                  onChange={(e) => setPsForm({ ...psForm, title: e.target.value })}
                  placeholder="Title"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                />
                <textarea
                  rows={2}
                  value={psForm.description}
                  onChange={(e) => setPsForm({ ...psForm, description: e.target.value })}
                  placeholder="Description"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void savePS()}
                  className="rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  {selectedEdition?.status === 'ACTIVE'
                    ? 'Publish problem statement'
                    : 'Save problem statement in draft'}
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Direct Entry Modal */}
      {bypassTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white">
              Approve Direct Entry — {bypassTeam.teamName}
            </h3>
            <p className="text-xs text-zinc-400">
              Grants Hackbriven / Hack the Deccan direct entry bypassing the Round 1 PPT deadline.
              Recorded in audit.
            </p>
            <textarea
              rows={3}
              value={bypassReason}
              onChange={(e) => setBypassReason(e.target.value)}
              placeholder="Reason for SRC approval (min 5 chars)…"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 p-3 text-sm text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBypassTeam(null)}
                className="rounded-lg border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void approveDirectEntry()}
                className="rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                Approve Bypass
              </button>
            </div>
          </div>
        </div>
      )}

      <StaffConfirmModal
        open={Boolean(pendingPhase)}
        title={pendingPhase ? `Start ${pendingPhase.replaceAll('_', ' ')}?` : 'Start phase?'}
        description={
          pendingPhase && activeCampus
            ? `Advance ${activeCampus.displayName} to ${pendingPhase.replaceAll('_', ' ')}? ${pendingPhase === 'PS_BRIEFING' ? 'Confirm the briefing is complete. Automation may start the build at the scheduled time.' : pendingPhase === 'HACKING' ? 'Development and upload share an 8½-hour window ending no later than ' + toLocalInput(activeCampus.hackathonEndsAt).replace('T', ' ') + ' IST.' : pendingPhase === 'FINAL_SUBMISSION' ? 'The build deadline stays in force.' : 'The previous phase will close.'}`
            : ''
        }
        confirmLabel="Start phase"
        onClose={() => setPendingPhase(null)}
        onConfirm={() => {
          if (pendingPhase) void confirmSetPhase(pendingPhase);
        }}
      />
      <StaffConfirmModal
        open={Boolean(deletePs)}
        title={deletePs ? `Delete ${deletePs.code}?` : 'Delete problem statement?'}
        description={
          deletePs
            ? `Permanently remove "${deletePs.title}". Blocked if any team has already selected it.`
            : ''
        }
        confirmLabel="Delete"
        danger
        onClose={() => setDeletePs(null)}
        onConfirm={() => {
          if (!deletePs) return;
          const target = deletePs;
          setDeletePs(null);
          void (async () => {
            const res = await tekronFetch(
              `/v1/staff/hackathons/${editionId}/problem-statements/${target.id}`,
              { method: 'DELETE' },
            );
            if (res.ok) {
              if (psForm.code.trim().toLowerCase() === target.code.toLowerCase()) {
                setPsForm({ code: '', domain: '', title: '', description: '' });
              }
              flash(`Deleted ${target.code}.`, null);
              await loadTabData();
            } else {
              const j = await res.json().catch(() => ({}));
              flash(null, j.detail || 'Could not delete problem statement.');
            }
          })();
        }}
      />
      <StaffConfirmModal
        open={confirmPromote}
        busy={promoting}
        title={`Promote top ${promoteCount} teams for ${activeCampus?.displayName ?? 'this campus'}?`}
        description={`This writes the top ${promoteCount - (judgeRound === 'ROUND_1_PPT' ? (activeCampus?.directEntryCount ?? 0) : 0)} ranked teams from ${judgeRound === 'ROUND_1_PPT' ? 'Round 1 (PPT)' : 'Round 2 (Final)'} into the official results draft. An exact cutoff tie requires a recorded panel decision.`}
        confirmLabel={`Promote Top ${promoteCount}`}
        onConfirm={() => {
          void promoteTop();
        }}
        onClose={() => setConfirmPromote(false)}
      />
    </div>
  );
}
