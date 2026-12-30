'use client';
import React, { useState, useEffect } from 'react';
import { tekronFetch } from '@/lib/tekron-fetch';
import { useWorkspace, refreshWorkspace } from '@/components/tekron/staff/workspace';
import { Pager } from '@/components/tekron/staff/Pages';
import Link from 'next/link';
interface TicketMessageRow {
  id: string;
  senderType: 'PARTICIPANT' | 'STAFF';
  senderLabel: string;
  body: string;
  createdAt: string;
}

interface SupportTicketRow {
  assigned_to?: string | null;
  id: string;
  subject: string;
  body?: string;
  status: string;
  category: string;
  email: string;
}

export default function StaffSupport() {
  const access = useWorkspace();
  const [offset, setOffset] = useState(0);
  const [record, setRecord] = useState(() =>
    typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('record') || '',
  );
  const [loading, setLoading] = useState(true);
  const [tick, retry] = useState(0);
  const [ticketQuery, setTicketQuery] = useState('');
  const [ticketFilter, setTicketFilter] = useState('');
  const [threadLoading, setThreadLoading] = useState(false);
  const [ticketsFailed, setTicketsFailed] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ticketBusyId, setTicketBusyId] = useState<string | null>(null);
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);
  const [ticketMessages, setTicketMessages] = useState<Record<string, TicketMessageRow[]>>({});
  const [staffReplyDrafts, setStaffReplyDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!access?.caps['support.manage']) return;
    const controller = new AbortController();
    tekronFetch(
      '/v1/staff/support/tickets?' +
        new URLSearchParams({
          festId: access.id,
          record,
          q: ticketQuery.trim(),
          status: ticketFilter,
          offset: String(offset),
        }),
      { signal: controller.signal },
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!controller.signal.aborted) {
          setTickets(data.tickets ?? []);
          setTicketsFailed(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setTicketsFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [access?.id, access?.caps, tick, offset, ticketFilter, ticketQuery, record]);
  if (!access?.caps['support.manage']) return <p>Support access required.</p>;
  const handleUpdateTicketStatus = async (ticketId: string, status: string, claim = false) => {
    if (ticketBusyId) return;
    setTicketBusyId(ticketId);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/support/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(claim ? { claim: true } : { status }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.detail || 'Failed to update ticket status.');
        return;
      }
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId ? { ...t, status, assigned_to: claim ? access.userId : t.assigned_to } : t,
        ),
      );
      void refreshWorkspace();
      setNotice(claim ? 'Ticket assigned to you.' : `Ticket status updated to ${status}.`);
    } catch {
      setError('Unable to update ticket status. Check your connection and retry.');
    } finally {
      setTicketBusyId(null);
    }
  };

  const toggleTicketThread = async (ticketId: string) => {
    if (expandedTicketId === ticketId) {
      setExpandedTicketId(null);
      return;
    }
    setExpandedTicketId(ticketId);
    setError(null);
    setThreadLoading(true);
    try {
      const res = await tekronFetch(
        `/v1/staff/support/tickets/${encodeURIComponent(ticketId)}/messages`,
      );
      if (!res.ok) throw new Error('Conversation unavailable');
      const json = await res.json();
      setTicketMessages((prev) => ({
        ...prev,
        [ticketId]: Array.isArray(json?.messages) ? json.messages : [],
      }));
    } catch {
      setExpandedTicketId(null);
      setError('Unable to load ticket conversation.');
    } finally {
      setThreadLoading(false);
    }
  };

  const handleStaffReply = async (ticketId: string) => {
    const body = (staffReplyDrafts[ticketId] || '').trim();
    if (!body || body.length > 2000) {
      setError('Reply must be between 1 and 2000 characters.');
      return;
    }
    if (ticketBusyId) return;
    setTicketBusyId(ticketId);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(
        `/v1/staff/support/tickets/${encodeURIComponent(ticketId)}/messages`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || 'Failed to send staff reply.');
        return;
      }
      setTicketMessages((prev) => ({
        ...prev,
        [ticketId]: [...(prev[ticketId] || []), data as TicketMessageRow],
      }));
      setStaffReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
      setNotice('Reply sent.');
    } catch {
      setError('Unable to send reply. Check your connection and retry.');
    } finally {
      setTicketBusyId(null);
    }
  };

  const visibleTickets = tickets.filter(
    (t) =>
      (!record || record === t.id) &&
      (!ticketFilter || t.status === ticketFilter) &&
      [t.subject, t.category, t.email, t.body]
        .join(' ')
        .toLowerCase()
        .includes(ticketQuery.trim().toLowerCase()),
  );

  return (
    <main className="tk-home">
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {loading && <p>Loading tickets…</p>}
      {record && <button onClick={() => setRecord('')}>Show all tickets</button>}
      {ticketsFailed && <button onClick={() => retry((n) => n + 1)}>Retry</button>}
      <section className="tk-panel" id="support">
        <h2 className="text-lg font-bold">Support Inbox {ticketsFailed ? '' : `(${tickets.length})`}</h2>
        <div className="tk-filters">
          <input
            type="search"
            placeholder="Search tickets or participants"
            aria-label="Search support tickets"
            value={ticketQuery}
            onChange={(e) => {
              setOffset(0);
              setTicketQuery(e.target.value);
            }}
          />
          <select
            aria-label="Filter support tickets"
            value={ticketFilter}
            onChange={(e) => {
              setOffset(0);
              setTicketFilter(e.target.value);
            }}
          >
            <option value="">All statuses</option>
            {['OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED'].map((status) => (
              <option value={status} key={status}>
                {status.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </div>
        <Pager offset={offset} count={tickets.length} change={setOffset} />
        <div className="mt-3 space-y-2">
          {ticketsFailed ? (
            <p role="alert" className="text-sm text-red-300">
              Unable to load support tickets.
            </p>
          ) : tickets.length === 0 ? (
            !loading && <p>No support tickets yet.</p>
          ) : !visibleTickets.length ? (
            <p>No matching tickets.</p>
          ) : (
            visibleTickets.map((t) => (
              <div
                key={t.id}
                className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 text-sm space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">{t.subject}</span>
                  {access.caps['staff.manage_dept'] && (
                    <Link href={'/tekron/staff/tasks?source=' + encodeURIComponent(t.id)}>
                      Create follow-up
                    </Link>
                  )}
                  {t.assigned_to ? (
                    <span>{access.userId === t.assigned_to ? 'Assigned to you' : 'Assigned'}</span>
                  ) : (
                    <button
                      disabled={!!ticketBusyId}
                      onClick={() => void handleUpdateTicketStatus(t.id, t.status, true)}
                    >
                      Assign to me
                    </button>
                  )}
                  <select
                    aria-label={`Status for ${t.subject}`}
                    value={t.status}
                    disabled={Boolean(ticketBusyId)}
                    onChange={(e) => void handleUpdateTicketStatus(t.id, e.target.value)}
                    className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 disabled:opacity-50"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="WAITING_USER">WAITING_USER</option>
                  </select>
                </div>
                <p className="text-xs text-zinc-400">
                  {t.category} • {t.email}
                </p>
                {t.body && <p className="text-xs text-zinc-300">{t.body}</p>}
                <button
                  type="button"
                  disabled={threadLoading || Boolean(ticketBusyId)}
                  onClick={() => void toggleTicketThread(t.id)}
                  className="text-xs font-medium text-blue-400 hover:underline"
                >
                  {expandedTicketId === t.id ? 'Hide Conversation' : 'View / Reply Conversation'}
                </button>
                {expandedTicketId === t.id && threadLoading && <p>Loading conversation…</p>}
                {expandedTicketId === t.id && !threadLoading && (
                  <div className="space-y-2 border-t border-zinc-800 pt-2 text-xs">
                    {(ticketMessages[t.id] || []).length === 0 ? (
                      <p className="text-zinc-500">No messages yet.</p>
                    ) : (
                      (ticketMessages[t.id] || []).map((m) => (
                        <div
                          key={m.id}
                          className={`rounded border p-2 ${
                            m.senderType === 'STAFF'
                              ? 'border-blue-500/30 bg-blue-500/10 text-blue-100'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-200'
                          }`}
                        >
                          <div className="flex justify-between text-[10px] text-zinc-400">
                            <span className="font-semibold">{m.senderLabel}</span>
                            <span>
                              {new Date(m.createdAt).toLocaleString('en-IN', {
                                timeZone: 'Asia/Kolkata',
                              })}
                            </span>
                          </div>
                          <p className="mt-1">{m.body}</p>
                        </div>
                      ))
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <input
                        type="text"
                        maxLength={2000}
                        disabled={ticketBusyId === t.id}
                        aria-label={`Reply to ${t.subject}`}
                        placeholder="Write staff reply…"
                        value={staffReplyDrafts[t.id] || ''}
                        onChange={(e) =>
                          setStaffReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        className="flex-1 min-w-[200px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={Boolean(ticketBusyId)}
                        onClick={() => void handleStaffReply(t.id)}
                        className="rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                      >
                        Send Reply
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </main>
  );
}
