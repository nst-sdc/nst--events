'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { 
  Search, Check, X, Users, CheckCircle, XCircle, AlertTriangle, 
  Lock, ShieldAlert, QrCode, Download, RefreshCw, Clock, 
  ChevronDown, Calendar, ShieldCheck, Plus, Maximize2, 
  CheckSquare, Square, Info
} from 'lucide-react';
import clsx from 'clsx';
import { QRCodeSVG } from 'qrcode.react';
import dayjs from 'dayjs';

import { useEventDetail } from '../../hooks/useEventDetail';
import { 
  useAttendanceRoster, 
  useGenerateQr, 
  useCreateSession, 
  useUpdateSession, 
  useManualAttendance, 
  useBulkManualAttendance,
  useAttendanceDisputes,
  useResolveAttendanceDispute,
  AttendanceDispute,
  AttendanceRosterItem, 
  AttendanceRosterFilter 
} from '../../hooks/useAttendance';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { resolveEventLockState } from '../../lib/event-utils';
import { canMarkAttendanceManually } from '../../lib/auth-helpers';
import { getWebAuthStore } from '../../lib/auth-store';
import { API_BASE_URL } from '../../lib/api';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export interface AttendanceManagementWorkspaceProps {
  eventId: string;
  variant?: 'admin' | 'student';
}

export function AttendanceManagementWorkspace({ eventId }: AttendanceManagementWorkspaceProps) {
  const { data: event, isLoading: isEventLoading } = useEventDetail(eventId);
  const { data: currentUser } = useCurrentUser();

  // ── Authorization & Lock Evaluation ──────────────────────────────
  const auth = useMemo(() => {
    if (!currentUser || !event) return { canManageAttendance: false, canMarkManually: false, roleLabel: 'Guest' };
    const isGlobal = currentUser.global_role === 'PLATFORM_ADMIN' || currentUser.global_role === 'FACULTY_ADMIN';
    const userAdminClubs = currentUser.club_memberships
      .filter(m => m.role === 'CLUB_ADMIN' || m.role === 'CORE_MEMBER')
      .map(m => m.club_id);
    const userMentorClubs = currentUser.club_memberships
      .filter(m => m.role === 'FACULTY_MENTOR')
      .map(m => m.club_id);

    const isClubAdmin = event.eventClubs?.some(ec => userAdminClubs.includes(ec.clubId)) ?? false;
    const isMentor = event.eventClubs?.some(ec => userMentorClubs.includes(ec.clubId)) ?? false;

    const canManage = isGlobal || isClubAdmin || isMentor;
    const canManual = canMarkAttendanceManually(currentUser, event);

    let roleLabel = 'Participant';
    if (currentUser.global_role === 'PLATFORM_ADMIN') roleLabel = 'Platform Admin';
    else if (currentUser.global_role === 'FACULTY_ADMIN') roleLabel = 'Faculty Admin';
    else if (canManual) roleLabel = 'Primary Club Admin';
    else if (isMentor) roleLabel = 'Faculty Mentor';
    else if (isClubAdmin) roleLabel = 'Club Organizer';

    return {
      canManageAttendance: canManage,
      canMarkManually: canManual,
      roleLabel,
    };
  }, [currentUser, event]);

  const lockState = event ? resolveEventLockState(event) : 'UNLOCKED';
  const isEffectivelyLocked = lockState !== 'UNLOCKED' || (event?.state as string) === 'COMPLETED';

  // ── Session Management ──────────────────────────────────────────
  const sessions = useMemo(() => event?.attendanceSessions || [], [event?.attendanceSessions]);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(() => event?.attendanceSessions?.[0]?.id);

  useEffect(() => {
    if (sessions.length > 0) {
      if (!activeSessionId || !sessions.some(s => s.id === activeSessionId)) {
        setActiveSessionId(sessions[0].id);
      }
    }
  }, [sessions, activeSessionId]);

  const activeSession = useMemo(() => sessions.find(s => s.id === activeSessionId), [sessions, activeSessionId]);

  const isSessionEnded = Boolean(
    activeSession?.closeAt && new Date(activeSession.closeAt).getTime() <= Date.now()
  );
  const isSessionNotOpenYet = Boolean(
    activeSession?.openAt && new Date(activeSession.openAt).getTime() >= Date.now()
  );
  const isSessionLive = Boolean(
    activeSessionId && !isEffectivelyLocked && !isSessionEnded && !isSessionNotOpenYet
  );

  // ── Search & Filter State ───────────────────────────────────────
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<AttendanceRosterFilter>('ALL');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // ── Roster Query ────────────────────────────────────────────────
  const {
    data: rosterData,
    isLoading: isRosterLoading,
    isFetching: isRosterFetching,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useAttendanceRoster(eventId, activeSessionId, debouncedSearch, activeFilter, {
    refetchInterval: isSessionLive ? 5000 : false,
  });

  const participants = useMemo(() => {
    return rosterData?.pages.flatMap(p => p.data) || [];
  }, [rosterData]);

  const summary = useMemo(() => {
    return rosterData?.pages[0]?.summary || {
      total: 0,
      present: 0,
      absent: 0,
      unmarked: 0,
      excused: 0,
    };
  }, [rosterData]);

  // ── Selection & Bulk Operations ─────────────────────────────────
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [isBulkConfirmOpen, setIsBulkConfirmOpen] = useState(false);
  const [bulkReason, setBulkReason] = useState('');

  const bulkManualAttendance = useBulkManualAttendance(eventId);

  const allPageIds = useMemo(() => participants.map(p => p.userId), [participants]);
  const isAllPageSelected = participants.length > 0 && participants.every(p => selectedUserIds.has(p.userId));

  const toggleSelectAll = () => {
    if (isAllPageSelected) {
      setSelectedUserIds(new Set());
    } else {
      setSelectedUserIds(new Set(allPageIds));
    }
  };

  const toggleSelectUser = (userId: string) => {
    const next = new Set(selectedUserIds);
    if (next.has(userId)) next.delete(userId);
    else next.add(userId);
    setSelectedUserIds(next);
  };

  const handleBulkMarkPresentSubmit = async () => {
    if (!activeSessionId || selectedUserIds.size === 0) return;
    if (isEffectivelyLocked && !bulkReason.trim()) {
      alert('A correction reason is required when an event is locked or completed.');
      return;
    }

    try {
      await bulkManualAttendance.mutateAsync({
        session_id: activeSessionId,
        user_ids: Array.from(selectedUserIds),
        reason: bulkReason.trim() || undefined,
      });
      setSelectedUserIds(new Set());
      setBulkReason('');
      setIsBulkConfirmOpen(false);
    } catch (err: unknown) {
      alert((err as Error).message || 'Failed to bulk mark attendance');
    }
  };

  // ── Single Attendance Marking & Correction ──────────────────────
  const manualAttendance = useManualAttendance(eventId);
  const [lockedReasonModal, setLockedReasonModal] = useState<{
    open: boolean;
    userId: string;
    targetStatus: 'PRESENT' | 'ABSENT';
    participantName: string;
  }>({
    open: false,
    userId: '',
    targetStatus: 'PRESENT',
    participantName: '',
  });
  const [lockedReasonInput, setLockedReasonInput] = useState('');

  const handleQuickMark = async (participant: AttendanceRosterItem, targetStatus: 'PRESENT' | 'ABSENT') => {
    if (!activeSessionId) return;

    // Excused status protection
    if (participant.attendanceRecord?.status === 'EXCUSED') {
      alert('This participant was marked EXCUSED through an approved official dispute and cannot be manually overwritten.');
      return;
    }

    // Idempotent click
    if (participant.attendanceRecord?.status === targetStatus) {
      return;
    }

    // If event is locked/completed, require correction reason modal
    if (isEffectivelyLocked) {
      setLockedReasonModal({
        open: true,
        userId: participant.userId,
        targetStatus,
        participantName: participant.fullName,
      });
      setLockedReasonInput('');
      return;
    }

    // Normal unlocked execution: fast 1-click optimistic update
    try {
      await manualAttendance.mutateAsync({
        session_id: activeSessionId,
        user_id: participant.userId,
        status: targetStatus,
      });
    } catch (err: unknown) {
      alert((err as Error).message || 'Failed to record attendance');
    }
  };

  const handleLockedReasonSubmit = async () => {
    if (!activeSessionId || !lockedReasonModal.userId) return;
    if (!lockedReasonInput.trim()) {
      alert('A reason is required to correct attendance for a locked or completed event.');
      return;
    }

    try {
      await manualAttendance.mutateAsync({
        session_id: activeSessionId,
        user_id: lockedReasonModal.userId,
        status: lockedReasonModal.targetStatus,
        reason: lockedReasonInput.trim(),
      });
      setLockedReasonModal({ open: false, userId: '', targetStatus: 'PRESENT', participantName: '' });
      setLockedReasonInput('');
    } catch (err: unknown) {
      alert((err as Error).message || 'Failed to submit correction');
    }
  };

  // ── Session Creation & End Session ───────────────────────────────
  const [isCreateSessionOpen, setIsCreateSessionOpen] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const createSession = useCreateSession(eventId);
  const [isEndSessionConfirmOpen, setIsEndSessionConfirmOpen] = useState(false);
  const updateSession = useUpdateSession(eventId, activeSessionId || '');

  const handleEndSessionConfirm = async () => {
    if (!activeSessionId || !activeSession) return;
    try {
      await updateSession.mutateAsync({
        close_at: new Date().toISOString(),
      });
      setIsEndSessionConfirmOpen(false);
    } catch (err: unknown) {
      alert((err as Error).message || 'Failed to end session');
    }
  };

  const handleCreateSessionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionTitle.trim() || !event) return;

    const start = event.startTime ? new Date(event.startTime) : new Date();
    const end = event.endTime ? new Date(event.endTime) : new Date(Date.now() + 2 * 3600 * 1000);
    const openAt = new Date(start.getTime() - 15 * 60 * 1000);
    const closeAt = new Date(end.getTime() + 15 * 60 * 1000);

    try {
      const created = await createSession.mutateAsync({
        title: newSessionTitle.trim(),
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        open_at: openAt.toISOString(),
        close_at: closeAt.toISOString(),
        geofence_radius: 50,
      });
      setIsCreateSessionOpen(false);
      setNewSessionTitle('');
      if (created && (created as any).id) {
        setActiveSessionId((created as any).id);
      }
    } catch (err: unknown) {
      alert((err as Error).message || 'Failed to create session');
    }
  };

  // ── Attendance Disputes Management ──────────────────────────────
  const [isDisputesModalOpen, setIsDisputesModalOpen] = useState(false);
  const { data: disputesData, isLoading: isLoadingDisputes } = useAttendanceDisputes(eventId);
  const disputes = useMemo(() => disputesData?.pages.flatMap(p => p.data) || [], [disputesData]);
  const pendingDisputes = useMemo(() => disputes.filter(d => d.status === 'PENDING'), [disputes]);
  const resolveDisputeMutation = useResolveAttendanceDispute(eventId);

  const [reviewingDispute, setReviewingDispute] = useState<AttendanceDispute | null>(null);
  const [disputeResolution, setDisputeResolution] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [disputeReviewNotes, setDisputeReviewNotes] = useState('');

  const handleResolveDisputeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingDispute) return;
    try {
      await resolveDisputeMutation.mutateAsync({
        id: reviewingDispute.id,
        resolution: disputeResolution,
        review_notes: disputeReviewNotes.trim() || undefined,
      });
      setReviewingDispute(null);
      setDisputeReviewNotes('');
    } catch (err: unknown) {
      alert((err as Error).message || 'Failed to resolve dispute');
    }
  };

  // ── QR Kiosk Overlay ─────────────────────────────────────────────
  const [isFullscreenQr, setIsFullscreenQr] = useState(false);
  const [qrPayload, setQrPayload] = useState<string | null>(null);
  const [qrCountdown, setQrCountdown] = useState<number>(30);
  const { mutate: generateQr, isPending: isGeneratingQr } = useGenerateQr();
  const qrIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const refreshQr = useCallback(() => {
    if (!activeSessionId) return;
    generateQr(activeSessionId, {
      onSuccess: (res) => {
        if (res.qr_payload) {
          setQrPayload(res.qr_payload);
          setQrCountdown(30);
        }
      },
      onError: (err) => {
        console.error('QR refresh error', err);
      },
    });
  }, [activeSessionId, generateQr]);

  useEffect(() => {
    if (!isFullscreenQr) {
      if (qrIntervalRef.current) clearInterval(qrIntervalRef.current);
      return;
    }

    refreshQr();
    qrIntervalRef.current = setInterval(() => {
      setQrCountdown((prev) => {
        if (prev <= 1) {
          refreshQr();
          return 30;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (qrIntervalRef.current) clearInterval(qrIntervalRef.current);
    };
  }, [isFullscreenQr, refreshQr]);

  // ── CSV Export ──────────────────────────────────────────────────
  const handleExportCsv = () => {
    const token = getWebAuthStore().accessToken;
    fetch(`${API_BASE_URL}/v1/events/${eventId}/attendance/export`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Client-Platform': 'web',
      },
    })
      .then((res) => {
        if (!res.ok) throw new Error('Export failed');
        return res.blob();
      })
      .then((blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `attendance-export-${eventId}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      })
      .catch((err) => {
        alert(err.message || 'Failed to export attendance');
      });
  };

  if (isEventLoading) {
    return (
      <div className="p-8 text-center font-mono text-xs uppercase tracking-widest text-zinc-500 animate-pulse">
        Loading attendance workspace...
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 py-6 text-zinc-900 dark:text-[#F5F5F2]">
      {/* ── HEADER ─────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-[#0d0e12] border-2 border-black dark:border-white/20 p-5 shadow-[4px_4px_0px_#000] dark:shadow-[4px_4px_0px_#0057FF]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-mono uppercase tracking-widest text-zinc-500 dark:text-[#a0a4b8]">
                Attendance Management
              </span>
              <span className="text-zinc-300 dark:text-zinc-700">•</span>
              {lockState === 'UNLOCKED' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-bold bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-400 border border-green-300 dark:border-green-800">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500" /> LIVE & UNLOCKED
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-bold bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400 border border-red-300 dark:border-red-800">
                  <Lock className="w-3 h-3" /> {lockState === 'PERMANENTLY_LOCKED' ? 'PERMANENTLY LOCKED' : 'LOCKED — ADMIN OVERRIDE'}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
                <ShieldCheck className="w-3 h-3" /> {auth.roleLabel}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {event?.title || 'Event Attendance'}
            </h1>

            <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-[#a0a4b8] font-mono">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {event?.startTime ? dayjs(event.startTime).format('MMM D, YYYY · h:mm A') : 'Date TBD'}
              </span>
              {event?.locationName && (
                <>
                  <span>•</span>
                  <span>{event.locationName}</span>
                </>
              )}
            </div>
          </div>

          {/* Header Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {activeSession && (
              <button
                type="button"
                onClick={() => setIsFullscreenQr(true)}
                className="px-3.5 py-2 border-2 border-black dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10 font-mono text-xs uppercase font-bold tracking-wider flex items-center gap-1.5 transition-colors"
                title="Open fullscreen kiosk for student QR code check-in"
              >
                <QrCode className="w-4 h-4 text-[#0057FF]" />
                <span>QR Kiosk</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 border-2 border-black dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10 font-mono text-xs uppercase font-bold tracking-wider flex items-center gap-1.5 transition-colors"
              title="Download CSV export of attendance records"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDisputesModalOpen(true)}
              className="px-3.5 py-2 border-2 border-black dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10 font-mono text-xs uppercase font-bold tracking-wider flex items-center gap-1.5 transition-colors relative"
              title="Review and resolve attendance disputes"
            >
              <ShieldAlert className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>Disputes</span>
              {pendingDisputes.length > 0 && (
                <span className="px-1.5 py-0.2 text-[10px] bg-red-600 text-white rounded-full font-mono font-bold">
                  {pendingDisputes.length}
                </span>
              )}
            </button>

            {auth.canMarkManually && !isEffectivelyLocked && (
              <button
                type="button"
                onClick={() => setIsCreateSessionOpen(true)}
                className="px-3.5 py-2 bg-[#0057FF] hover:bg-[#0047E0] text-white font-mono text-xs uppercase font-bold tracking-wider flex items-center gap-1.5 shadow-[2px_2px_0px_#000] transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>New Session</span>
              </button>
            )}
          </div>
        </div>

        {isEffectivelyLocked && (
          <div className="mt-4 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-mono flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Administrative Override Active:</strong> This event is {lockState === 'PERMANENTLY_LOCKED' ? 'permanently locked' : 'locked/completed'}. Student QR check-in is closed. Authorized administrators can correct attendance with a mandatory audit reason.
            </span>
          </div>
        )}
      </div>

      {/* ── SESSION SELECTOR ───────────────────────────────────── */}
      <div className="bg-white dark:bg-[#0d0e12] border-2 border-black dark:border-white/20 p-4 shadow-[4px_4px_0px_#000]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono font-bold uppercase tracking-widest text-zinc-500 dark:text-[#a0a4b8]">
              Active Session:
            </span>

            {sessions.length > 0 ? (
              <div className="relative inline-block min-w-[240px]">
                <select
                  value={activeSessionId}
                  onChange={(e) => {
                    setActiveSessionId(e.target.value);
                    setSelectedUserIds(new Set());
                  }}
                  className="w-full appearance-none bg-zinc-50 dark:bg-black border-2 border-black dark:border-white/30 px-3 py-2 pr-8 font-mono text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-[#F5F5F2] focus:outline-none focus:border-[#0057FF]"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({dayjs(s.startTime).format('MMM D, h:mm A')})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-500" />
              </div>
            ) : (
              <span className="text-xs font-mono text-zinc-400 italic">No attendance sessions found</span>
            )}
          </div>

          {activeSession && (
            <div className="flex items-center gap-4 flex-wrap text-xs font-mono text-zinc-500 dark:text-[#a0a4b8]">
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {dayjs(activeSession.startTime).format('h:mm A')} – {dayjs(activeSession.endTime).format('h:mm A')}
              </span>
              <span>Geofence: {activeSession.geofenceRadius}m</span>

              {isSessionEnded ? (
                <span className="px-2.5 py-1 bg-zinc-100 dark:bg-white/5 border border-zinc-300 dark:border-white/20 text-zinc-500 dark:text-[#a0a4b8] font-mono text-[11px] font-bold uppercase tracking-wider">
                  Session Ended
                </span>
              ) : (
                auth.canMarkManually &&
                !isEffectivelyLocked && (
                  <button
                    type="button"
                    onClick={() => setIsEndSessionConfirmOpen(true)}
                    disabled={isSessionNotOpenYet || updateSession.isPending}
                    title={
                      isSessionNotOpenYet
                        ? 'Session has not opened yet'
                        : 'Close QR check-in for this attendance session'
                    }
                    className="px-3 py-1.5 border-2 border-red-600 dark:border-red-500/70 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white font-mono text-xs uppercase font-bold tracking-wider inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{updateSession.isPending ? 'Ending...' : 'End Session'}</span>
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {sessions.length === 0 && (
          <div className="mt-4 p-6 border-2 border-dashed border-zinc-300 dark:border-zinc-700 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
            <h3 className="font-bold text-sm">No Attendance Sessions Exist Yet</h3>
            <p className="text-xs text-zinc-500 dark:text-[#a0a4b8] max-w-md mx-auto">
              Attendance records are tracked per session. Create your first session to begin recording check-ins and managing the participant roster.
            </p>
            {auth.canMarkManually && (
              <button
                type="button"
                onClick={() => setIsCreateSessionOpen(true)}
                className="px-4 py-2 bg-[#0057FF] text-white font-mono text-xs uppercase font-bold tracking-wider inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#000]"
              >
                <Plus className="w-4 h-4" /> Create First Session
              </button>
            )}
          </div>
        )}
      </div>

      {activeSessionId && (
        <>
          {/* ── LIVE ATTENDANCE SUMMARY COUNTERS ─────────────────────── */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-[#0d0e12] border-2 border-black dark:border-white/20 p-3.5 shadow-[3px_3px_0px_#000]">
              <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-[#a0a4b8]">
                Total Registered
              </div>
              <div className="text-2xl font-bold font-mono mt-1 text-zinc-900 dark:text-[#F5F5F2]">
                {summary.total}
              </div>
              <div className="text-[10px] text-zinc-400 font-mono mt-0.5">Eligible Attendees</div>
            </div>

            <div className="bg-white dark:bg-[#0d0e12] border-2 border-green-600/40 p-3.5 shadow-[3px_3px_0px_rgba(22,163,74,0.4)]">
              <div className="text-[11px] font-mono uppercase tracking-wider text-green-700 dark:text-green-400">
                Present
              </div>
              <div className="text-2xl font-bold font-mono mt-1 text-green-600 dark:text-green-400">
                {summary.present}
              </div>
              <div className="text-[10px] text-zinc-400 font-mono mt-0.5">
                {summary.total > 0 ? `${Math.round((summary.present / summary.total) * 100)}% checked in` : '0%'}
              </div>
            </div>

            <div className="bg-white dark:bg-[#0d0e12] border-2 border-red-600/40 p-3.5 shadow-[3px_3px_0px_rgba(220,38,38,0.4)]">
              <div className="text-[11px] font-mono uppercase tracking-wider text-red-700 dark:text-red-400">
                Absent
              </div>
              <div className="text-2xl font-bold font-mono mt-1 text-red-600 dark:text-red-400">
                {summary.absent}
              </div>
              <div className="text-[10px] text-zinc-400 font-mono mt-0.5">Marked Absent</div>
            </div>

            <div className="bg-white dark:bg-[#0d0e12] border-2 border-amber-600/40 p-3.5 shadow-[3px_3px_0px_rgba(217,119,6,0.3)]">
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Unmarked
              </div>
              <div className="text-2xl font-bold font-mono mt-1 text-amber-600 dark:text-amber-400">
                {summary.unmarked}
              </div>
              <div className="text-[10px] text-zinc-400 font-mono mt-0.5">Pending Check-in</div>
            </div>

            <div className="bg-white dark:bg-[#0d0e12] border-2 border-purple-600/40 p-3.5 shadow-[3px_3px_0px_rgba(147,51,234,0.3)]">
              <div className="text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-400">
                Excused
              </div>
              <div className="text-2xl font-bold font-mono mt-1 text-purple-600 dark:text-purple-400">
                {summary.excused}
              </div>
              <div className="text-[10px] text-zinc-400 font-mono mt-0.5">Dispute Approved</div>
            </div>
          </div>

          {/* ── SEARCH, FILTERS & BULK BAR ─────────────────────────── */}
          <div className="bg-white dark:bg-[#0d0e12] border-2 border-black dark:border-white/20 p-4 space-y-4 shadow-[4px_4px_0px_#000]">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by name, email or registration ID..."
                className="w-full bg-zinc-50 dark:bg-black border-2 border-black dark:border-white/30 pl-10 pr-9 py-2.5 text-xs font-mono text-zinc-900 dark:text-[#F5F5F2] focus:outline-none focus:border-[#0057FF]"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center justify-between flex-wrap gap-2 pt-1 border-t border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'ALL', label: 'All', count: summary.total },
                    { id: 'UNMARKED', label: 'Unmarked', count: summary.unmarked },
                    { id: 'PRESENT', label: 'Present', count: summary.present },
                    { id: 'ABSENT', label: 'Absent', count: summary.absent },
                    { id: 'EXCUSED', label: 'Excused', count: summary.excused },
                  ] as const
                ).map((tab) => {
                  const isActive = activeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveFilter(tab.id);
                        setSelectedUserIds(new Set());
                      }}
                      className={clsx(
                        'px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border transition-all',
                        isActive
                          ? 'bg-black dark:bg-[#0057FF] text-white border-black dark:border-[#0057FF] shadow-[2px_2px_0px_#000]'
                          : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                      )}
                    >
                      <span>{tab.label}</span>
                      <span className={clsx('text-[10px] px-1.5 py-0.2 rounded', isActive ? 'bg-white/20' : 'bg-black/10 dark:bg-white/10')}>
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {isRosterFetching && (
                <div className="text-[11px] font-mono text-zinc-400 flex items-center gap-1.5 animate-pulse">
                  <RefreshCw className="w-3 h-3 animate-spin" /> Syncing roster...
                </div>
              )}
            </div>

            {/* Bulk Actions Contextual Bar */}
            {selectedUserIds.size > 0 && (
              <div className="p-3 bg-blue-50 dark:bg-blue-950/40 border-2 border-[#0057FF] flex items-center justify-between gap-3 animate-in fade-in duration-150">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-blue-900 dark:text-blue-200">
                  <CheckSquare className="w-4 h-4 text-[#0057FF]" />
                  <span>{selectedUserIds.size} participants selected</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedUserIds(new Set())}
                    className="px-3 py-1.5 border border-zinc-400 dark:border-zinc-600 text-xs font-mono uppercase tracking-wider hover:bg-black/5 transition-colors"
                  >
                    Clear Selection
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsBulkConfirmOpen(true)}
                    disabled={bulkManualAttendance.isPending}
                    className="px-4 py-1.5 bg-[#0057FF] hover:bg-[#0047E0] text-white font-mono text-xs uppercase font-bold tracking-wider flex items-center gap-1.5 shadow-[2px_2px_0px_#000] disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Mark Selected Present ({selectedUserIds.size})</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ── PARTICIPANT ROSTER TABLE ───────────────────────────── */}
          <div className="bg-white dark:bg-[#0d0e12] border-2 border-black dark:border-white/20 shadow-[4px_4px_0px_#000] overflow-hidden">
            {isRosterLoading ? (
              <div className="p-12 text-center text-xs font-mono uppercase tracking-widest text-zinc-500 animate-pulse space-y-2">
                <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#0057FF]" />
                <div>Loading participant roster...</div>
              </div>
            ) : participants.length === 0 ? (
              <div className="p-12 text-center text-xs font-mono text-zinc-500 dark:text-[#a0a4b8] uppercase tracking-widest space-y-2">
                <Users className="w-8 h-8 mx-auto text-zinc-400 opacity-50" />
                <div className="font-bold">No participants found</div>
                <div className="text-[11px] normal-case tracking-normal max-w-sm mx-auto text-zinc-400">
                  {debouncedSearch
                    ? `No registered participants match "${debouncedSearch}".`
                    : activeFilter !== 'ALL'
                    ? `No participants currently match the filter "${activeFilter}".`
                    : 'There are no active confirmed registrations for this event.'}
                </div>
              </div>
            ) : (
              <div className="divide-y-2 divide-black/10 dark:divide-white/10">
                {/* Table Header */}
                <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-4 py-2.5 bg-zinc-100 dark:bg-black font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 items-center">
                  <div className="col-span-1 flex items-center">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="text-zinc-600 dark:text-zinc-400 hover:text-black dark:hover:text-white"
                      title={isAllPageSelected ? 'Deselect all on page' : 'Select all on page'}
                    >
                      {isAllPageSelected ? <CheckSquare className="w-4 h-4 text-[#0057FF]" /> : <Square className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="col-span-5">Participant Details</div>
                  <div className="col-span-3">Status & Method</div>
                  <div className="col-span-3 text-right">Quick Action</div>
                </div>

                {/* Table Rows */}
                {participants.map((item) => {
                  const record = item.attendanceRecord;
                  const status = record?.status || 'UNMARKED';
                  const isPresent = status === 'PRESENT';
                  const isAbsent = status === 'ABSENT';
                  const isExcused = status === 'EXCUSED';
                  const isSelected = selectedUserIds.has(item.userId);

                  return (
                    <div
                      key={item.registrationId}
                      className={clsx(
                        'p-4 sm:px-4 sm:py-3 transition-colors flex flex-col sm:grid sm:grid-cols-12 gap-3 sm:items-center',
                        isSelected ? 'bg-blue-50/60 dark:bg-blue-950/20' : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                      )}
                    >
                      {/* Checkbox & Name (Desktop col-1 + col-5) */}
                      <div className="flex items-start sm:items-center gap-3 sm:col-span-6">
                        <button
                          type="button"
                          onClick={() => toggleSelectUser(item.userId)}
                          className="mt-0.5 sm:mt-0 text-zinc-500 hover:text-black dark:hover:text-white shrink-0"
                        >
                          {isSelected ? <CheckSquare className="w-4 h-4 text-[#0057FF]" /> : <Square className="w-4 h-4" />}
                        </button>

                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-zinc-900 dark:text-[#F5F5F2] truncate">
                              {item.fullName}
                            </span>
                            {item.teamName && (
                              <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700">
                                Team: {item.teamName}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 text-xs font-mono text-zinc-500 dark:text-[#a0a4b8] flex-wrap">
                            <span className="truncate">{item.email}</span>
                            <span className="text-zinc-300 dark:text-zinc-700">•</span>
                            <span className="text-[10px] text-zinc-400">Reg: {item.registrationId.substring(0, 8)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Status Column (Desktop col-3) */}
                      <div className="sm:col-span-3 flex flex-col items-start gap-1">
                        {isPresent ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-bold bg-green-100 dark:bg-green-950/80 text-green-700 dark:text-green-300 border border-green-400 dark:border-green-800">
                              <CheckCircle className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                              <span>PRESENT</span>
                            </span>
                            <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                              {record?.method === 'QR' ? 'QR Scan' : 'Manual Mark'}
                              {record?.markedAt && ` · ${dayjs(record.markedAt).format('h:mm A')}`}
                              {record?.marker?.fullName && ` by ${record.marker.fullName}`}
                            </div>
                          </div>
                        ) : isAbsent ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-bold bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 border border-red-400 dark:border-red-800">
                              <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                              <span>ABSENT</span>
                            </span>
                            <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                              Manual
                              {record?.markedAt && ` · ${dayjs(record.markedAt).format('h:mm A')}`}
                              {record?.marker?.fullName && ` by ${record.marker.fullName}`}
                            </div>
                          </div>
                        ) : isExcused ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-bold bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 border border-purple-400 dark:border-purple-800">
                              <ShieldAlert className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                              <span>EXCUSED</span>
                            </span>
                            <div className="text-[10px] font-mono text-purple-500 mt-0.5">Dispute Resolved</div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700">
                            UNMARKED
                          </span>
                        )}
                      </div>

                      {/* Quick Actions (Desktop col-3) */}
                      <div className="sm:col-span-3 flex items-center sm:justify-end gap-2 mt-2 sm:mt-0">
                        {isExcused ? (
                          <span className="text-[11px] font-mono text-purple-600 dark:text-purple-400 italic">
                            Dispute Protected
                          </span>
                        ) : (
                          <>
                            {/* Absent Action Button */}
                            <button
                              type="button"
                              onClick={() => handleQuickMark(item, 'ABSENT')}
                              disabled={manualAttendance.isPending}
                              className={clsx(
                                'px-3 py-1.5 font-mono text-xs uppercase font-bold tracking-wider flex items-center gap-1 transition-all border',
                                isAbsent
                                  ? 'bg-[#DC2626] text-white border-[#DC2626] shadow-[2px_2px_0px_#000]'
                                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-red-500 hover:text-red-600'
                              )}
                              title={isAbsent ? 'Already marked Absent' : 'Mark Absent'}
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Absent</span>
                            </button>

                            {/* Present Action Button */}
                            <button
                              type="button"
                              onClick={() => handleQuickMark(item, 'PRESENT')}
                              disabled={manualAttendance.isPending}
                              className={clsx(
                                'px-3 py-1.5 font-mono text-xs uppercase font-bold tracking-wider flex items-center gap-1 transition-all border',
                                isPresent
                                  ? 'bg-[#16A34A] text-white border-[#16A34A] shadow-[2px_2px_0px_#000]'
                                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-green-500 hover:text-green-600'
                              )}
                              title={isPresent ? 'Already marked Present' : 'Mark Present'}
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Present</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Pagination Trigger */}
                {hasNextPage && (
                  <div className="p-4 bg-zinc-50 dark:bg-zinc-950 text-center">
                    <button
                      type="button"
                      onClick={() => fetchNextPage()}
                      disabled={isFetchingNextPage}
                      className="px-6 py-2 border-2 border-black dark:border-white/20 font-mono text-xs uppercase font-bold tracking-wider hover:bg-black/5 dark:hover:bg-white/10 transition-colors disabled:opacity-50"
                    >
                      {isFetchingNextPage ? 'Loading more participants...' : 'Load More Participants'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* ── MODALS & DIALOGS ───────────────────────────────────── */}

      {/* 1. Bulk Present Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isBulkConfirmOpen}
        onClose={() => {
          setIsBulkConfirmOpen(false);
          setBulkReason('');
        }}
        onConfirm={handleBulkMarkPresentSubmit}
        title="Confirm Bulk Attendance"
        confirmText={bulkManualAttendance.isPending ? 'Marking...' : 'Confirm Check-in'}
        isDestructive={false}
        isLoading={bulkManualAttendance.isPending}
        message={
          <div className="space-y-3 font-mono text-xs text-zinc-800 dark:text-zinc-200">
            <p>
              Are you sure you want to mark <strong>{selectedUserIds.size}</strong> selected participants as{' '}
              <strong className="text-green-600 dark:text-green-400">PRESENT</strong> for session:{' '}
              <strong>{activeSession?.title}</strong>?
            </p>
            {isEffectivelyLocked && (
              <div className="space-y-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <label className="block text-[11px] font-bold uppercase text-amber-700 dark:text-amber-400">
                  Correction Reason (Required for locked event):
                </label>
                <input
                  type="text"
                  value={bulkReason}
                  onChange={(e) => setBulkReason(e.target.value)}
                  placeholder="e.g. Approved post-event reconciliation from sign-in sheet"
                  className="w-full bg-white dark:bg-black border border-zinc-300 dark:border-zinc-700 p-2 text-xs font-mono text-zinc-900 dark:text-[#F5F5F2]"
                />
              </div>
            )}
          </div>
        }
      />

      {/* 1b. End Session Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isEndSessionConfirmOpen}
        onClose={() => setIsEndSessionConfirmOpen(false)}
        onConfirm={handleEndSessionConfirm}
        title="End Attendance Session"
        confirmText={updateSession.isPending ? 'Ending...' : 'End Session'}
        isDestructive={true}
        isLoading={updateSession.isPending}
        message={
          <div className="space-y-2 font-mono text-xs text-zinc-800 dark:text-zinc-200">
            <p>
              Are you sure you want to end session <strong>{activeSession?.title}</strong> now?
            </p>
            <p className="text-zinc-500 dark:text-zinc-400">
              Students will no longer be able to scan QR codes for this session. Manual administrative attendance corrections will still remain available.
            </p>
          </div>
        }
      />

      {/* 2. Locked Event Single Correction Reason Modal */}
      <Modal
        isOpen={lockedReasonModal.open}
        onClose={() => {
          setLockedReasonModal({ open: false, userId: '', targetStatus: 'PRESENT', participantName: '' });
          setLockedReasonInput('');
        }}
        title="Administrative Correction Reason"
      >
        <div className="p-6 space-y-4 font-mono text-xs bg-white dark:bg-[#0d0e12] text-zinc-900 dark:text-[#F5F5F2]">
          <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200">
            <p>
              <strong>Notice:</strong> This event is locked or completed. All attendance modifications are logged in the institutional audit trail.
            </p>
          </div>

          <p>
            Participant: <strong>{lockedReasonModal.participantName}</strong>
            <br />
            Target Status:{' '}
            <strong className={lockedReasonModal.targetStatus === 'PRESENT' ? 'text-green-600' : 'text-red-600'}>
              {lockedReasonModal.targetStatus}
            </strong>
          </p>

          <div className="space-y-1">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              Audit Reason:
            </label>
            <textarea
              rows={3}
              value={lockedReasonInput}
              onChange={(e) => setLockedReasonInput(e.target.value)}
              placeholder="e.g. Student was present but network failure prevented QR scan"
              className="w-full bg-white dark:bg-black border-2 border-black dark:border-white/20 p-2.5 text-xs font-mono text-zinc-900 dark:text-[#F5F5F2] focus:outline-none focus:border-[#0057FF]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setLockedReasonModal({ open: false, userId: '', targetStatus: 'PRESENT', participantName: '' });
                setLockedReasonInput('');
              }}
              className="px-4 py-2 border-2 border-zinc-300 dark:border-zinc-700 font-mono text-xs uppercase tracking-wider hover:bg-black/5"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleLockedReasonSubmit}
              disabled={manualAttendance.isPending || !lockedReasonInput.trim()}
              className="px-5 py-2 bg-[#0057FF] text-white font-mono text-xs uppercase font-bold tracking-wider hover:bg-[#0047E0] disabled:opacity-50 shadow-[2px_2px_0px_#000]"
            >
              {manualAttendance.isPending ? 'Saving...' : 'Submit Correction'}
            </button>
          </div>
        </div>
      </Modal>

      {/* 3. Session Creation Modal */}
      <Modal
        isOpen={isCreateSessionOpen}
        onClose={() => setIsCreateSessionOpen(false)}
        title="Create Attendance Session"
      >
        <form onSubmit={handleCreateSessionSubmit} className="p-6 space-y-4 font-mono text-xs bg-white dark:bg-[#0d0e12] text-zinc-900 dark:text-[#F5F5F2]">
          <p className="text-zinc-500 dark:text-[#a0a4b8]">
            Configure an attendance session for this event. Each session tracks its own check-ins and TOTP QR codes.
          </p>

          <div className="space-y-1.5">
            <label className="block font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              Session Title:
            </label>
            <input
              type="text"
              required
              value={newSessionTitle}
              onChange={(e) => setNewSessionTitle(e.target.value)}
              placeholder="e.g. Day 1 — Morning Workshop"
              className="w-full bg-white dark:bg-black border-2 border-black dark:border-white/20 p-2.5 text-xs font-mono text-zinc-900 dark:text-[#F5F5F2] focus:outline-none focus:border-[#0057FF]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsCreateSessionOpen(false)}
              className="px-4 py-2 border-2 border-zinc-300 dark:border-zinc-700 font-mono text-xs uppercase tracking-wider hover:bg-black/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createSession.isPending || !newSessionTitle.trim()}
              className="px-5 py-2 bg-[#0057FF] text-white font-mono text-xs uppercase font-bold tracking-wider hover:bg-[#0047E0] disabled:opacity-50 shadow-[2px_2px_0px_#000]"
            >
              {createSession.isPending ? 'Creating...' : 'Create Session'}
            </button>
          </div>
        </form>
      </Modal>

      {/* 4. Disputes List Modal */}
      <Modal
        isOpen={isDisputesModalOpen}
        onClose={() => setIsDisputesModalOpen(false)}
        title={`Attendance Disputes (${disputes.length})`}
      >
        <div className="p-6 space-y-4 font-mono text-xs bg-white dark:bg-[#0d0e12] text-zinc-900 dark:text-[#F5F5F2] max-h-[80vh] overflow-y-auto">
          {isLoadingDisputes ? (
            <div className="p-8 text-center text-zinc-500 animate-pulse">Loading disputes...</div>
          ) : disputes.length === 0 ? (
            <div className="p-8 text-center text-zinc-500">No attendance disputes recorded for this event.</div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {disputes.map((dispute) => (
                <div key={dispute.id} className="py-3 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="font-bold text-sm">
                      {dispute.user?.fullName || 'Student'} <span className="text-[10px] text-zinc-400">({dispute.userId.substring(0, 8)})</span>
                    </div>
                    <span
                      className={clsx(
                        'px-2 py-0.5 text-[10px] font-bold uppercase',
                        dispute.status === 'APPROVED'
                          ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300'
                          : dispute.status === 'REJECTED'
                          ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      )}
                    >
                      {dispute.status}
                    </span>
                  </div>

                  <div className="text-zinc-600 dark:text-zinc-300">
                    <strong>Reason:</strong> {dispute.reason}
                  </div>

                  {dispute.reviewNotes && (
                    <div className="text-zinc-500 dark:text-zinc-400 italic">
                      <strong>Admin Notes:</strong> {dispute.reviewNotes}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 text-[11px] text-zinc-400">
                    <span>Submitted: {dayjs(dispute.submittedAt).format('MMM D, YYYY · h:mm A')}</span>
                    {dispute.status === 'PENDING' && auth.canManageAttendance && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewingDispute(dispute);
                          setDisputeResolution('APPROVED');
                          setDisputeReviewNotes('');
                        }}
                        className="px-3 py-1 bg-[#0057FF] text-white uppercase font-bold tracking-wider hover:bg-[#0047E0]"
                      >
                        Review Dispute
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setIsDisputesModalOpen(false)}
              className="px-4 py-2 border border-zinc-300 dark:border-zinc-700 uppercase"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>

      {/* 5. Review Dispute Modal */}
      <Modal
        isOpen={!!reviewingDispute}
        onClose={() => setReviewingDispute(null)}
        title="Review Attendance Dispute"
      >
        {reviewingDispute && (
          <form onSubmit={handleResolveDisputeSubmit} className="p-6 space-y-4 font-mono text-xs bg-white dark:bg-[#0d0e12] text-zinc-900 dark:text-[#F5F5F2]">
            <p>
              Student: <strong>{reviewingDispute.user?.fullName}</strong>
              <br />
              Submitted Reason: <em>"{reviewingDispute.reason}"</em>
            </p>

            <div className="space-y-1">
              <label className="block font-bold uppercase text-zinc-700 dark:text-zinc-300">Resolution:</label>
              <div className="flex gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="resolution"
                    value="APPROVED"
                    checked={disputeResolution === 'APPROVED'}
                    onChange={() => setDisputeResolution('APPROVED')}
                  />
                  <span className="text-green-600 dark:text-green-400 font-bold">Approve (Mark EXCUSED)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="resolution"
                    value="REJECTED"
                    checked={disputeResolution === 'REJECTED'}
                    onChange={() => setDisputeResolution('REJECTED')}
                  />
                  <span className="text-red-600 dark:text-red-400 font-bold">Reject</span>
                </label>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-bold uppercase text-zinc-700 dark:text-zinc-300">Review Notes:</label>
              <textarea
                rows={3}
                value={disputeReviewNotes}
                onChange={(e) => setDisputeReviewNotes(e.target.value)}
                placeholder="Optional notes explaining the decision..."
                className="w-full bg-white dark:bg-black border border-zinc-300 dark:border-zinc-700 p-2 text-xs font-mono"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewingDispute(null)}
                className="px-4 py-2 border border-zinc-300 dark:border-zinc-700 uppercase"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resolveDisputeMutation.isPending}
                className="px-5 py-2 bg-[#0057FF] text-white font-bold uppercase disabled:opacity-50"
              >
                {resolveDisputeMutation.isPending ? 'Saving...' : 'Submit Resolution'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* 6. Fullscreen QR Kiosk Overlay */}
      {isFullscreenQr && (
        <div data-theme="dark" className="dark select-none fixed inset-0 z-50 bg-[#050505] text-white flex flex-col items-center justify-between p-6 sm:p-12 animate-in fade-in duration-200">
          <div className="w-full max-w-4xl flex items-center justify-between border-b border-white/20 pb-4">
            <div>
              <span className="text-xs font-mono uppercase tracking-widest text-[#C8FF00]">Check-in Kiosk</span>
              <h2 className="text-xl sm:text-2xl font-bold">{event?.title}</h2>
              <div className="text-xs font-mono text-zinc-400">Session: {activeSession?.title}</div>
            </div>

            <button
              type="button"
              onClick={() => setIsFullscreenQr(false)}
              className="p-2 border border-white/30 hover:bg-white/10 text-white font-mono text-xs uppercase tracking-wider flex items-center gap-1.5"
            >
              <X className="w-5 h-5" />
              <span>Close Kiosk</span>
            </button>
          </div>

          <div className="my-auto flex flex-col items-center text-center space-y-6">
            <div className="p-6 bg-white rounded-xl shadow-[0px_0px_40px_rgba(0,87,255,0.4)]">
              {qrPayload ? (
                <QRCodeSVG value={qrPayload} size={280} level="M" />
              ) : (
                <div className="w-[280px] h-[280px] flex items-center justify-center text-black font-mono text-xs animate-pulse">
                  Generating secure QR code...
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 rounded-full font-mono text-xs">
                <span className="w-2 h-2 rounded-full bg-[#C8FF00] animate-ping" />
                <span>Auto-refreshing in {qrCountdown}s</span>
              </div>
              <p className="text-xs font-mono text-zinc-400 max-w-md">
                Students: Open your NST Events mobile app, navigate to this event, and tap <strong>Scan QR</strong> to check in.
              </p>
            </div>
          </div>

          <div className="text-[11px] font-mono text-zinc-500">
            NST Events Platform · Dynamic Cryptographic TOTP Verification
          </div>
        </div>
      )}
    </div>
  );
}
