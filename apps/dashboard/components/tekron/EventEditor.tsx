'use client';

import Link from 'next/link';
import { toLocalInput, toISOOrNull } from '../../lib/tekron-time';
import React, { useState } from 'react';
import { tekronFetch } from '../../lib/tekron-fetch';

export interface DepartmentOption {
  id: string;
  name: string;
  slug: string;
}

export interface EventEditorStats {
  confirmedCount: number;
  pendingPaymentCount: number;
  waitlistedCount: number;
  checkedInCount: number;
  teamCount: number;
  individualCount: number;
  paidCount: number;
  seatsLeft: number | null;
  paymentsMode: string;
}

export interface EditableTekronEvent {
  id?: string;
  festId: string;
  departmentId: string;
  title: string;
  slug: string;
  description: string;
  eventType: string;
  locationName: string;
  startTime: string;
  endTime: string;
  festVisibility: string;
  isPaid: boolean;
  pricePaise: number;
  currency: string;
  refundCutoffAt: string;
  maxCapacity: string;
  maxParticipants: string;
  registrationCount: number;
  waitlistEnabled: boolean;
  registrationState: string;
  registrationStartTime: string;
  registrationEndTime: string;
  registrationType: 'INDIVIDUAL' | 'TEAM';
  teamMin: string;
  teamMax: string;
  hasResults: boolean;
  certEnabled: boolean;
  awardParticipationPoints: boolean;
  pointsConfig: { first: number; second: number; third: number };
  content: {
    overview: string;
    rules: string;
    requirements: string;
    prizes: string;
    instructions: string;
    bannerUrl: string;
    contact: string;
  };
  version: number;
}

const SECTIONS = [
  '1. Basic Info',
  '2. Schedule',
  '3. Registration',
  '4. Teams',
  '5. Pricing',
  '6. Results & Certs',
  '7. Content',
  '8. Review & Publish',
] as const;

export function createBlankEvent(festId: string, defaultDeptId = ''): EditableTekronEvent {
  const start = new Date(Date.now() + 7 * 86400 * 1000);
  const end = new Date(start.getTime() + 3 * 3600 * 1000);
  return {
    festId,
    departmentId: defaultDeptId,
    title: '',
    slug: '',
    description: '',
    eventType: 'COMPETITION',
    locationName: 'NST Campus, Pune',
    startTime: toLocalInput(start.toISOString()),
    endTime: toLocalInput(end.toISOString()),
    festVisibility: 'HIDDEN',
    isPaid: false,
    pricePaise: 0,
    currency: 'INR',
    refundCutoffAt: '',
    maxCapacity: '50',
    maxParticipants: '100',
    registrationCount: 0,
    waitlistEnabled: true,
    registrationState: 'OPEN',
    registrationStartTime: '',
    registrationEndTime: '',
    registrationType: 'INDIVIDUAL',
    teamMin: '2',
    teamMax: '4',
    hasResults: true,
    certEnabled: true,
    awardParticipationPoints: true,
    pointsConfig: { first: 100, second: 60, third: 40 },
    content: {
      overview: '',
      rules: '',
      requirements: '',
      prizes: '',
      instructions: '',
      bannerUrl: '',
      contact: '',
    },
    version: 1,
  };
}

interface EventEditorProps {
  readOnly?: boolean;
  initialEvent: EditableTekronEvent;
  stats?: EventEditorStats | null;
  departments: DepartmentOption[];
  onSaved: (eventId: string) => void;
  onCancel: () => void;
}

export function EventEditor({
  readOnly = false,
  initialEvent,
  stats,
  departments,
  onSaved,
  onCancel,
}: EventEditorProps) {
  const [form, setForm] = useState<EditableTekronEvent>(initialEvent);
  const [priceINR, setPriceINR] = useState<string>(
    initialEvent.pricePaise > 0 ? String(initialEvent.pricePaise / 100) : '0'
  );
  const [activeTab, setActiveTab] = useState<number>(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'end' | 'cancel' | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isEditing = Boolean(form.id);
  const hasRegistrations = form.registrationCount > 0 || (stats?.confirmedCount ?? 0) > 0;
  const hasPayments = (stats?.paidCount ?? 0) > 0;

  const updateField = <K extends keyof EditableTekronEvent>(key: K, val: EditableTekronEvent[K]) => {
    setDirty(true);
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const handleSave = async () => {
    setBusy(true);
    setFeedback(null);
    const startISO = toISOOrNull(form.startTime);
    const endISO = toISOOrNull(form.endTime);
    if (!startISO || !endISO) {
      setFeedback({ ok: false, text: 'Valid start and end date/time are required.' });
      setBusy(false);
      return;
    }

    const computedPaise = form.isPaid ? Math.round((Number(priceINR) || 0) * 100) : 0;
    const payload = {
      festId: form.festId,
      departmentId: form.departmentId || null,
      title: form.title.trim(),
      slug: form.slug.trim().toLowerCase(),
      description: form.description.trim() || null,
      eventType: form.eventType,
      locationName: form.locationName.trim() || null,
      startTime: startISO,
      endTime: endISO,
      registrationStartTime: toISOOrNull(form.registrationStartTime),
      registrationEndTime: toISOOrNull(form.registrationEndTime),
      registrationState: form.registrationState,
      registrationType: form.registrationType,
      maxCapacity: form.maxCapacity ? Number(form.maxCapacity) : null,
      maxParticipants: form.maxParticipants ? Number(form.maxParticipants) : null,
      waitlistEnabled: form.waitlistEnabled,
      teamMin: form.registrationType === 'TEAM' && form.teamMin ? Number(form.teamMin) : null,
      teamMax: form.registrationType === 'TEAM' && form.teamMax ? Number(form.teamMax) : null,
      isPaid: form.isPaid,
      pricePaise: computedPaise,
      currency: form.currency || 'INR',
      refundCutoffAt: toISOOrNull(form.refundCutoffAt),
      hasResults: form.hasResults,
      certEnabled: form.certEnabled,
      awardParticipationPoints: form.awardParticipationPoints,
      pointsConfig: form.pointsConfig,
      content: form.content,
      version: form.version,
    };

    try {
      const url = isEditing
        ? `/v1/staff/events/${form.id}`
        : `/v1/staff/events`;
      const res = await tekronFetch(url, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data.detail || data.title || 'Failed to save event.' });
        return;
      }
      setDirty(false);
      setForm((prev) => ({
        ...prev,
        id: data.id || prev.id,
        version: data.version ?? prev.version,
      }));
      setFeedback({ ok: true, text: isEditing ? 'Event changes saved.' : 'Draft event created.' });
      onSaved(data.id || form.id!);
    } catch {
      setFeedback({ ok: false, text: 'Network error while saving event.' });
    } finally {
      setBusy(false);
    }
  };

  const handleLifecycle = async (action: 'publish' | 'unpublish' | 'end' | 'cancel') => {
    if (!form.id) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await tekronFetch(`/v1/staff/events/${form.id}/${action}`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data.detail || `Failed to ${action} event.` });
        return;
      }
      setConfirmAction(null);
      setForm((prev) => ({ ...prev, festVisibility: data.visibility || prev.festVisibility }));
      setFeedback({ ok: true, text: `Event visibility updated to ${data.visibility}.` });
      onSaved(form.id);
    } catch {
      setFeedback({ ok: false, text: 'Network error while updating lifecycle.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 text-zinc-100 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-white">
              {readOnly ? form.title : isEditing ? `Edit: ${form.title || 'Event'}` : 'Create New Tekron Event'}
            </h2>
            <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs font-semibold">
              {form.festVisibility}
            </span>
            {dirty && (
              <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300">
                Unsaved Changes
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            Version {form.version} • {form.registrationCount} registrations
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            Back to List
          </button>
          {readOnly ? (
            <span className="text-xs text-zinc-400">View only · Change timings in your SRC or Head dashboard</span>
          ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave()}
            className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? 'Saving…' : isEditing ? 'Save Changes' : 'Save Draft'}
          </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 text-xs ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {hasRegistrations && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Registrations exist ({form.registrationCount}). Changing registration type, lowering capacity below commitments, or altering captured pricing is blocked to protect participant tickets.
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 border-b border-zinc-800 pb-3">
        {SECTIONS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setActiveTab(idx)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              activeTab === idx
                ? 'bg-blue-600 text-white'
                : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <fieldset disabled={readOnly} className="min-w-0">
      {/* 1. Basic Info */}
      {activeTab === 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-zinc-300">Event Name *</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => {
                const nextTitle = e.target.value;
                updateField('title', nextTitle);
                if (!isEditing && !form.slug) {
                  updateField(
                    'slug',
                    nextTitle
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-|-$/g, '')
                  );
                }
              }}
              placeholder="e.g. Tekron Hackathon"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">URL Slug *</label>
            <input
              type="text"
              value={form.slug}
              onChange={(e) => updateField('slug', e.target.value.toLowerCase())}
              placeholder="e.g. tekron-hackathon"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">Department</label>
            <select
              value={form.departmentId}
              onChange={(e) => updateField('departmentId', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="">Select department…</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">Category</label>
            <select
              value={form.eventType}
              onChange={(e) => updateField('eventType', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="COMPETITION">Competition</option>
              <option value="HACKATHON">Hackathon</option>
              <option value="WORKSHOP">Workshop</option>
              <option value="SEMINAR">Seminar</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-zinc-300">Short Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => updateField('description', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">Banner Image URL</label>
            <input
              type="url"
              value={form.content.bannerUrl}
              onChange={(e) =>
                updateField('content', { ...form.content, bannerUrl: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">Point of Contact</label>
            <input
              type="text"
              value={form.content.contact}
              onChange={(e) =>
                updateField('content', { ...form.content, contact: e.target.value })
              }
              placeholder="Name / phone / email"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>
      )}

      {/* 2. Schedule & Venue */}
      {activeTab === 1 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-zinc-300">Venue</label>
            <input
              type="text"
              value={form.locationName}
              onChange={(e) => updateField('locationName', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">Start Date &amp; Time *</label>
            <input
              type="datetime-local" title="India Standard Time (IST)"
              value={form.startTime}
              onChange={(e) => updateField('startTime', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">End Date &amp; Time *</label>
            <input
              type="datetime-local" title="India Standard Time (IST)"
              value={form.endTime}
              onChange={(e) => updateField('endTime', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>
      )}

      {/* 3. Registration Settings */}
      {activeTab === 2 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-zinc-300">Registration State</label>
            <select
              value={form.registrationState}
              onChange={(e) => updateField('registrationState', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="OPEN">OPEN</option>
              <option value="CLOSED">CLOSED</option>
              <option value="SCHEDULED">SCHEDULED</option>
            </select>
          </div>
          <label className="flex items-center gap-2 pt-6 text-xs text-zinc-200">
            <input
              type="checkbox"
              checked={form.waitlistEnabled}
              onChange={(e) => updateField('waitlistEnabled', e.target.checked)}
              className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-blue-600"
            />
            Enable FIFO Waitlist when full
          </label>
          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Max Capacity (Teams / Solo Seats)
            </label>
            <input
              type="number"
              min={1}
              value={form.maxCapacity}
              onChange={(e) => updateField('maxCapacity', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Max Participants (Total Headcount)
            </label>
            <input
              type="number"
              min={1}
              value={form.maxParticipants}
              onChange={(e) => updateField('maxParticipants', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">Registration Opens At</label>
            <input
              type="datetime-local" title="India Standard Time (IST)"
              value={form.registrationStartTime}
              onChange={(e) => updateField('registrationStartTime', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">Registration Closes At</label>
            <input
              type="datetime-local" title="India Standard Time (IST)"
              value={form.registrationEndTime}
              onChange={(e) => updateField('registrationEndTime', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>
      )}

      {/* 4. Team Configuration */}
      {activeTab === 3 && (
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-zinc-300">Registration Type</label>
            <select
              disabled={hasRegistrations}
              value={form.registrationType}
              onChange={(e) =>
                updateField('registrationType', e.target.value as 'INDIVIDUAL' | 'TEAM')
              }
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white disabled:opacity-50"
            >
              <option value="INDIVIDUAL">INDIVIDUAL</option>
              <option value="TEAM">TEAM</option>
            </select>
          </div>
          {form.registrationType === 'TEAM' && (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-300">Min Team Size</label>
                <input
                  type="number"
                  min={1}
                  value={form.teamMin}
                  onChange={(e) => updateField('teamMin', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300">Max Team Size</label>
                <input
                  type="number"
                  min={1}
                  value={form.teamMax}
                  onChange={(e) => updateField('teamMax', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* 5. Pricing */}
      {activeTab === 4 && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="flex items-center gap-2 pt-2 text-sm text-zinc-200">
              <input
                type="checkbox"
                disabled={hasPayments}
                checked={form.isPaid}
                onChange={(e) => updateField('isPaid', e.target.checked)}
                className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-blue-600"
              />
              Paid Event
            </label>
            {form.isPaid && (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Price in INR (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    disabled={hasPayments}
                    value={priceINR}
                    onChange={(e) => {
                      setDirty(true);
                      setPriceINR(e.target.value);
                    }}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white disabled:opacity-50"
                  />
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Stored as {Math.round((Number(priceINR) || 0) * 100)} paise
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">Refund Cutoff</label>
                  <input
                    type="datetime-local" title="India Standard Time (IST)"
                    value={form.refundCutoffAt}
                    onChange={(e) => updateField('refundCutoffAt', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </>
            )}
          </div>
          <p className="text-xs text-zinc-400">
            Current payment gateway mode: <span className="font-semibold text-zinc-200">{stats?.paymentsMode || 'off'}</span> (live checkout gateway is configured in Milestone 4).
          </p>
        </div>
      )}

      {/* 6. Results & Certs */}
      {activeTab === 5 && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={form.hasResults}
                onChange={(e) => updateField('hasResults', e.target.checked)}
                className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-blue-600"
              />
              Results Enabled
            </label>
            <label className="flex items-center gap-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={form.certEnabled}
                onChange={(e) => updateField('certEnabled', e.target.checked)}
                className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-blue-600"
              />
              Certificates Enabled
            </label>
            <label className="flex items-center gap-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={form.awardParticipationPoints}
                onChange={(e) => updateField('awardParticipationPoints', e.target.checked)}
                className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-blue-600"
              />
              Award Participation Points on Check-In
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {(['first', 'second', 'third'] as const).map((place) => (
              <div key={place}>
                <label className="block text-xs font-medium capitalize text-zinc-300">
                  {place} Place Points
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.pointsConfig[place]}
                  onChange={(e) =>
                    updateField('pointsConfig', {
                      ...form.pointsConfig,
                      [place]: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. Event Page Content */}
      {activeTab === 6 && (
        <div className="grid gap-4">
          {(['overview', 'rules', 'requirements', 'prizes', 'instructions'] as const).map((field) => (
            <div key={field}>
              <label className="block text-xs font-medium capitalize text-zinc-300">{field}</label>
              <textarea
                rows={3}
                value={form.content[field]}
                onChange={(e) =>
                  updateField('content', { ...form.content, [field]: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
          ))}
        </div>
      )}

      {/* 8. Review & Publish */}
      {activeTab === 7 && (
        <div className="space-y-5">
          {stats && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                <p className="text-xs text-zinc-400">Confirmed</p>
                <p className="text-xl font-bold text-white">{stats.confirmedCount}</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                <p className="text-xs text-zinc-400">Pending Payment</p>
                <p className="text-xl font-bold text-amber-300">{stats.pendingPaymentCount}</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                <p className="text-xs text-zinc-400">Waitlisted</p>
                <p className="text-xl font-bold text-zinc-200">{stats.waitlistedCount}</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                <p className="text-xs text-zinc-400">Seats Left</p>
                <p className="text-xl font-bold text-blue-400">
                  {stats.seatsLeft !== null ? stats.seatsLeft : 'Unlimited'}
                </p>
              </div>
            </div>
          )}

          {!isEditing ? (
            <p className="text-xs text-zinc-400">
              Save the draft first before publishing or previewing.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/tekron/${form.slug}`}
                target="_blank"
                className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
              >
                Preview Page ↗
              </Link>
              {!readOnly && form.festVisibility !== 'PUBLISHED' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLifecycle('publish')}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  Publish Event
                </button>
              )}
              {!readOnly && form.festVisibility === 'PUBLISHED' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLifecycle('unpublish')}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  Unpublish (Hide)
                </button>
              )}
              {!readOnly && form.festVisibility !== 'ENDED' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAction('end')}
                  className="rounded-lg bg-zinc-700 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-600"
                >
                  End Event
                </button>
              )}
              {!readOnly && form.festVisibility !== 'CANCELLED' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAction('cancel')}
                  className="rounded-lg border border-red-500/40 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-950"
                >
                  Cancel Event
                </button>
              )}
            </div>
          )}

          {confirmAction && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 p-4 text-xs">
              <p className="font-semibold text-red-200">
                Confirm {confirmAction === 'cancel' ? 'cancelling' : 'ending'} this event?
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLifecycle(confirmAction)}
                  className="rounded bg-red-600 px-3 py-1.5 font-semibold text-white"
                >
                  Confirm {confirmAction === 'cancel' ? 'Cancel' : 'End'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="rounded border border-zinc-700 px-3 py-1.5 text-zinc-300"
                >
                  Keep Current State
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      </fieldset>
    </div>
  );
}
