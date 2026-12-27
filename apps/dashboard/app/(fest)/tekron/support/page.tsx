'use client';

import Link from 'next/link';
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

  const [lookupToken, setLookupToken] = useState('');
  const [activeToken, setActiveToken] = useState<string | null>(null);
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
      setReceiptToken(data?.accessToken || data?.access_token || null);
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
    if (!token) return;
    setLookupError(null);
    setReplyNotice(null);
    setLookupResult(null);
    setActiveToken(null);
    try {
      const res = await tekronFetch(`/v1/support/tickets/${encodeURIComponent(token)}`);
      if (!res.ok) {
        setLookupError(res.status === 404 ? 'No ticket matches that tracking token.' : 'Unable to check ticket status.');
        return;
      }
      setLookupResult(await res.json());
      setActiveToken(token);
    } catch {
      setLookupError('Network error while checking ticket status.');
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = activeToken?.trim() || '';
    const trimmed = replyBody.trim();
    if (!token || replyBusy) return;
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
        prev ? { ...prev, messages: [...(prev.messages || []), data as TicketMessage] } : prev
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
    <main className="mx-auto max-w-3xl px-4 py-12 text-zinc-100 sm:px-6">
      <div className="space-y-8">
        <header className="border-b border-zinc-800 pb-5">
          <Link href="/tekron" className="text-xs font-medium text-blue-400 hover:underline">
            ← Back to Tekron
          </Link>
          <h1 className="mt-1 text-3xl font-extrabold text-white">Tekron Support</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Submit a question about registration, teams, payments, or event logistics.
          </p>
        </header>

        {error && (
          <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}
        {receiptToken && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            <p className="font-semibold">Ticket submitted!</p>
            <p className="mt-1 text-xs">
              Save your tracking token: <code className="font-mono font-bold text-white select-all">{receiptToken}</code>
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-zinc-800 bg-[#0b0f19] p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs text-zinc-400">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Category
              <select
                aria-label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              >
                <option value="REGISTRATION">Registration</option>
                <option value="TEAMS">Teams</option>
                <option value="PAYMENTS">Payments</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
          </div>
          <label className="block text-xs text-zinc-400">
            Subject
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="block text-xs text-zinc-400">
            Message
            <textarea
              required
              rows={4}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Describe the issue clearly (1–2000 characters)"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? 'Submitting…' : 'Submit Ticket'}
          </button>
        </form>

        <section className="space-y-3 rounded-xl border border-zinc-800 bg-[#0b0f19] p-6">
          <h2 className="text-base font-bold text-white">Check Ticket Status</h2>
          <form onSubmit={handleLookup} className="flex flex-wrap gap-2">
            <input
              type="text"
              aria-label="Tracking token"
              value={lookupToken}
              onChange={(e) => {
                setLookupToken(e.target.value);
                if (activeToken && e.target.value.trim() !== activeToken) {
                  setLookupResult(null);
                  setActiveToken(null);
                  setReplyNotice(null);
                }
              }}
              placeholder="Paste tracking token"
              className="flex-1 min-w-[200px] rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
            >
              Check Status
            </button>
          </form>
          {lookupError && <p className="text-xs text-red-300">{lookupError}</p>}
          {lookupResult && (
            <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{lookupResult.subject}</span>
                <span className="rounded bg-blue-500/20 px-2 py-0.5 font-semibold text-blue-300">
                  {lookupResult.status}
                </span>
              </div>
              <p className="text-zinc-400">{lookupResult.category}</p>
              <p className="text-zinc-300">{lookupResult.body}</p>
              <div className="space-y-2 border-t border-zinc-800 pt-3">
                <p className="font-semibold uppercase tracking-wide text-zinc-400">Conversation</p>
                {(!lookupResult.messages || lookupResult.messages.length === 0) ? (
                  <p className="text-zinc-500">No replies yet.</p>
                ) : (
                  lookupResult.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-lg border p-2.5 ${
                        m.senderType === 'STAFF'
                          ? 'border-blue-500/30 bg-blue-500/10 text-blue-100'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-200'
                      }`}
                    >
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span className="font-semibold">{m.senderLabel}</span>
                        <span>{new Date(m.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>
                      </div>
                      <p className="mt-1">{m.body}</p>
                    </div>
                  ))
                )}
              </div>
              {replyNotice && <p className="text-emerald-300">{replyNotice}</p>}
              <form onSubmit={handleReply} className="space-y-2 border-t border-zinc-800 pt-3">
                <textarea
                  rows={2}
                  maxLength={2000}
                  aria-label="Reply message"
                  placeholder="Write a reply…"
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={replyBusy}
                  className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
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

