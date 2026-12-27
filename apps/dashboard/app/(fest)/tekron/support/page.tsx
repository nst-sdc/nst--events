'use client';
import s from '../../../../components/tekron/participant.module.css';

import React, { useState } from 'react';
import { tekronFetch } from '../../../../lib/tekron-fetch';

interface TicketMessage {
  id: string;
  senderType: 'PARTICIPANT' | 'STAFF';
  senderLabel: string;
  body: string;
  createdAt: string;
}

interface TicketStatus {
  id: string;
  subject: string;
  category: string;
  status: string;
  body: string;
  createdAt?: string;
  messages?: TicketMessage[];
}

export default function TekronSupportPage() {
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState('REGISTRATION');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receiptToken, setReceiptToken] = useState<string | null>(null);

  const [checking, setChecking] = useState(false);
  const [verifiedToken, setVerifiedToken] = useState('');
  const [lookupToken, setLookupToken] = useState('');
  const [lookupResult, setLookupResult] = useState<TicketStatus | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyNotice, setReplyNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setReceiptToken(null);
    if (!subject.trim()) {
      setError('Enter a short subject.');
      return;
    }
    if (!email.includes('@') || !body.trim() || body.trim().length > 2000) {
      setError('Please enter a valid email and a message (1–2000 characters).');
      return;
    }
    setBusy(true);
    try {
      const res = await tekronFetch('/v1/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          festSlug: 'tekron',
          email: email.trim(),
          category,
          subject: subject.trim(),
          body: body.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.detail || 'Failed to submit support ticket.');
        return;
      }
      const token = data?.accessToken || data?.access_token;
      setReceiptToken(typeof token === 'string' ? token.trim() : '');
      setSubject('');
      setBody('');
    } catch {
      setError('Network error while submitting support ticket.');
    } finally {
      setBusy(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = lookupToken.trim();
    if (!token || checking || replyBusy) return;
    setChecking(true);
    setVerifiedToken('');
    setReplyBody('');
    setLookupError(null);
    setReplyNotice(null);
    setLookupResult(null);
    try {
      const res = await tekronFetch(`/v1/support/tickets/${encodeURIComponent(token)}`);
      if (!res.ok) {
        setLookupError(
          res.status === 404
            ? 'No ticket matches that tracking token.'
            : 'Unable to check ticket status.',
        );
        return;
      }
      const ticket = await res.json();
      setLookupResult(ticket);
      setVerifiedToken(token);
    } catch {
      setLookupError('Network error while checking ticket status.');
    } finally {
      setChecking(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = verifiedToken;
    const trimmed = replyBody.trim();
    if (!token || replyBusy || checking || token !== lookupToken.trim() || !lookupResult) return;
    setLookupError(null);
    setReplyNotice(null);
    if (!trimmed || trimmed.length > 2000) {
      setLookupError('Reply must be between 1 and 2000 characters.');
      return;
    }
    setReplyBusy(true);
    try {
      const res = await tekronFetch(`/v1/support/tickets/${encodeURIComponent(token)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLookupError(data?.detail || 'Failed to send reply.');
        return;
      }
      setLookupResult((prev) =>
        prev ? { ...prev, messages: [...(prev.messages || []), data as TicketMessage] } : prev,
      );
      setReplyBody('');
      setReplyNotice('Reply sent.');
    } catch {
      setLookupError('Network error while sending reply.');
    } finally {
      setReplyBusy(false);
    }
  };

  return (
    <main>
      <div className={s.heading}>
        <div>
          <span className={s.kicker}>Participant help</span>
          <h1>Tekron Support</h1>
          <p className={s.sub}>Ask the organisers a question or follow up on a previous request.</p>
        </div>
      </div>
      <div className={s.support}>
        <section className={s.panel}>
          <h2>New ticket</h2>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
            >
              {error}
            </div>
          )}
          {receiptToken !== null && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
            >
              <p className="font-semibold">Ticket submitted!</p>
              {receiptToken ? (
                <p className="mt-1 text-sm">
                  Keep this tracking token private. Use it to view replies.{' '}
                  <code className="font-mono font-bold text-white select-all">{receiptToken}</code>
                </p>
              ) : (
                <p>
                  The server did not return a tracking token. Contact the organisers with your email
                  address if you need to follow up.
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <fieldset disabled={busy} className="space-y-4 min-w-0">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <label className="text-sm text-[color:var(--muted)]">
                  Email
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="text-sm text-[color:var(--muted)]">
                  Category
                  <select
                    aria-label="Category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white"
                  >
                    <option value="REGISTRATION">Registration</option>
                    <option value="TEAMS">Teams</option>
                    <option value="PAYMENTS">Payments</option>
                    <option value="OTHER">Other</option>
                  </select>
                </label>
              </div>
              <label className="block text-sm text-[color:var(--muted)]">
                Subject
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Brief summary"
                  className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white"
                />
              </label>
              <label className="block text-sm text-[color:var(--muted)]">
                Message
                <textarea
                  required
                  rows={4}
                  maxLength={2000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Describe the issue clearly (1–2000 characters)"
                  className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white"
                />
              </label>
              <button type="submit" disabled={busy} className={s.primary + ' disabled:opacity-50'}>
                {busy ? 'Submitting…' : 'Submit Ticket'}
              </button>
            </fieldset>
          </form>
        </section>
        <section className={s.panel}>
          <h2 className="text-base font-bold text-white">Check Ticket Status</h2>
          <p className={s.muted}>Enter your private tracking token to read the conversation.</p>
          <form onSubmit={handleLookup} className="my-4 flex flex-wrap gap-3">
            <input
              type="text"
              aria-label="Tracking token"
              value={lookupToken}
              autoComplete="off"
              required
              disabled={checking || replyBusy}
              onChange={(e) => {
                setLookupToken(e.target.value);
                setVerifiedToken('');
                setLookupResult(null);
                setReplyBody('');
                setReplyNotice(null);
                setLookupError(null);
              }}
              placeholder="Paste tracking token"
              className="grow basis-56 rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white"
            />
            <button
              type="submit"
              className={s.secondary}
              disabled={checking || replyBusy || !lookupToken.trim()}
            >
              {checking ? 'Checking…' : 'Check Status'}
            </button>
          </form>
          {lookupError && (
            <p role="alert" className="text-sm text-red-300">
              {lookupError}
            </p>
          )}
          {lookupResult && (
            <div className="space-y-3 rounded-lg border border-[var(--line)] bg-[var(--ink)] p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{lookupResult.subject}</span>
                <span className="rounded bg-[var(--soft)] px-2 py-0.5 font-semibold text-[color:var(--accent)]">
                  {lookupResult.status}
                </span>
              </div>
              <p className="text-[color:var(--muted)]">{lookupResult.category}</p>
              <p className="whitespace-pre-wrap text-zinc-300">{lookupResult.body}</p>
              <div className="space-y-2 border-t border-[var(--line)] pt-3">
                <p className="font-semibold uppercase tracking-wide text-[color:var(--muted)]">
                  Conversation
                </p>
                {!lookupResult.messages || lookupResult.messages.length === 0 ? (
                  <p className="text-[color:var(--muted)]">No replies yet.</p>
                ) : (
                  lookupResult.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-lg border p-2.5 ${
                        m.senderType === 'STAFF'
                          ? 'border-[var(--edge)] bg-[var(--soft)] text-[color:var(--accent)]'
                          : 'border-[var(--line)] bg-[var(--panel)] text-zinc-200'
                      }`}
                    >
                      <div className="flex flex-wrap justify-between gap-2 text-xs text-[color:var(--muted)]">
                        <span className="font-semibold">{m.senderLabel}</span>
                        <span>
                          {new Date(m.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
                    </div>
                  ))
                )}
              </div>
              {replyNotice && (
                <p role="status" className="text-emerald-300">
                  {replyNotice}
                </p>
              )}
              <form onSubmit={handleReply} className="space-y-2 border-t border-[var(--line)] pt-3">
                <textarea
                  rows={2}
                  maxLength={2000}
                  aria-label="Reply message"
                  placeholder="Write a reply…"
                  disabled={replyBusy}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  className="w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--panel)] px-3 py-2 text-sm text-white"
                />
                <button
                  type="submit"
                  disabled={replyBusy}
                  className={s.primary + ' disabled:opacity-50'}
                >
                  {replyBusy ? 'Sending…' : 'Send Reply'}
                </button>
              </form>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
