'use client';

import Link from 'next/link';
import { staffVisibility, type StaffVisibility } from '@/lib/tekron-staff';
import React, { useCallback, useEffect, useState } from 'react';
import {
  type DepartmentOption,
  type EditableTekronEvent,
  EventEditor,
  type EventEditorStats,
} from '../../../../../components/tekron/EventEditor';
import { FestCMSManager } from '../../../../../components/tekron/FestCMSManager';
import { TekronAuthButton } from '../../../../../components/tekron/TekronAuthButton';
import { API_BASE_URL } from '../../../../../lib/api';
import { toLocalInput } from '../../../../../lib/tekron-time';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface StaffEventSummary {
  id: string;
  title: string;
  slug?: string | null;
  department_id?: string | null;
  fest_visibility?: StaffVisibility;
  registration_state: string;
  registration_type: string;
  is_paid: boolean;
  price_paise: number;
  max_capacity?: number | null;
  registration_count: number;
  start_time: string;
  location_name?: string | null;
}

export default function TekronStaffEventsPage() {
  const [festId, setFestId] = useState('');
  const [events, setEvents] = useState<StaffEventSummary[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [visFilter, setVisFilter] = useState('');
  const [regFilter, setRegFilter] = useState('');

  const [editingEvent, setEditingEvent] = useState<EditableTekronEvent | null>(null);
  const [editingStats, setEditingStats] = useState<EventEditorStats | null>(null);

  const loadList = useCallback(async (fId: string) => {
    const [evRes, deptRes] = await Promise.all([
      tekronFetch(`/v1/staff/events?festId=${fId}`),
      tekronFetch(`/v1/staff/departments?festId=${fId}`),
    ]);
    if (evRes.status === 401 || evRes.status === 403) {
      setError('You are not authorized to manage Tekron events.');
      return;
    }
    if (evRes.ok) {
      const data = await evRes.json();
      setEvents(Array.isArray(data?.events) ? data.events : []);
      setError(null);
    } else {
      const errData = await evRes.json().catch(() => ({}));
      setError(errData.detail || 'Unable to load Tekron events.');
    }
    if (deptRes.ok) {
      const dData = await deptRes.json();
      setDepartments(Array.isArray(dData?.departments) ? dData.departments : []);
    } else if (evRes.ok) {
      setError('Events loaded, but department names could not be fetched.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/v1/fests/tekron`, {
      headers: { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (festJson) => {
        const id = festJson?.fest?.id;
        if (!active) return;
        if (!id) {
          setError('Unable to load Tekron fest events.');
          return;
        }
        setFestId(id);
        await loadList(id);
      })
      .catch(() => {
        if (active) setError('Unable to load Tekron fest events.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadList]);

  const openEditor = async (eventId: string) => {
    setError(null);
    try {
      const res = await tekronFetch(`/v1/staff/events/${eventId}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.detail || 'Failed to load event configuration.');
        return;
      }
      const data = await res.json();
      const ev = data.event;
      const pts = ev.pointsConfig || {};
      const cnt = ev.content || {};
      setEditingStats(data.stats || null);
      setEditingEvent({
        id: ev.id,
        festId: ev.festId || festId,
        departmentId: ev.departmentId || '',
        title: ev.title || '',
        slug: ev.slug || '',
        description: ev.description || '',
        eventType: ev.eventType || 'COMPETITION',
        locationName: ev.locationName || '',
        startTime: toLocalInput(ev.startTime),
        endTime: toLocalInput(ev.endTime),
        festVisibility: ev.festVisibility || 'HIDDEN',
        isPaid: Boolean(ev.isPaid),
        pricePaise: ev.pricePaise || 0,
        currency: ev.currency || 'INR',
        refundCutoffAt: toLocalInput(ev.refundCutoffAt),
        maxCapacity: ev.maxCapacity ? String(ev.maxCapacity) : '',
        maxParticipants: ev.maxParticipants ? String(ev.maxParticipants) : '',
        registrationCount: ev.registrationCount || 0,
        waitlistEnabled: Boolean(ev.waitlistEnabled),
        registrationState: ev.registrationState || 'OPEN',
        registrationStartTime: toLocalInput(ev.registrationStartTime),
        registrationEndTime: toLocalInput(ev.registrationEndTime),
        registrationType: ev.registrationType === 'TEAM' ? 'TEAM' : 'INDIVIDUAL',
        teamMin: ev.teamMin ? String(ev.teamMin) : '2',
        teamMax: ev.teamMax ? String(ev.teamMax) : '4',
        hasResults: Boolean(ev.hasResults),
        certEnabled: Boolean(ev.certEnabled),
        awardParticipationPoints: Boolean(ev.awardParticipationPoints),
        pointsConfig: {
          first: Number(pts.first ?? 100),
          second: Number(pts.second ?? 60),
          third: Number(pts.third ?? 40),
        },
        content: {
          overview: cnt.overview || '',
          rules: cnt.rules || '',
          requirements: cnt.requirements || '',
          prizes: cnt.prizes || '',
          instructions: cnt.instructions || '',
          bannerUrl: cnt.bannerUrl || '',
          contact: cnt.contact || '',
        },
        version: ev.version || 1,
      });
    } catch {
      setError('Unable to load event details. Please try again.');
    }
  };

  const deptMap = Object.fromEntries(departments.map((d) => [d.id, d.name]));
  const q = search.trim().toLowerCase();
  const filtered = events.filter((ev) => {
    if (q && !ev.title.toLowerCase().includes(q) && !(ev.slug || '').toLowerCase().includes(q)) {
      return false;
    }
    if (deptFilter && ev.department_id !== deptFilter) return false;
    if (visFilter && staffVisibility(ev.fest_visibility) !== visFilter) return false;
    if (regFilter && ev.registration_state !== regFilter) return false;
    return true;
  });

  return (
    <main className="bg-zinc-950 px-6 py-8 text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-blue-400 hover:underline">
              ← Back to Staff Portal
            </Link>
            <h1 className="mt-1 text-2xl font-extrabold text-white">
              Tekron Event Management &amp; Fest CMS
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <TekronAuthButton />
          </div>
        </header>

        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-8 text-center text-sm text-zinc-400">
            Loading event management workspace…
          </div>
        ) : error && !events.length ? null : editingEvent ? (
          <EventEditor
            readOnly
            initialEvent={editingEvent}
            stats={editingStats}
            departments={departments}
            onSaved={async (evId) => {
              if (festId) await loadList(festId);
              await openEditor(evId);
            }}
            onCancel={() => {
              setEditingEvent(null);
              setEditingStats(null);
            }}
          />
        ) : (
          <>
            <section className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search events…"
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  value={visFilter}
                  onChange={(e) => setVisFilter(e.target.value)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                >
                  <option value="">All Visibility</option>
                  <option value="HIDDEN">HIDDEN</option>
                  <option value="PUBLISHED">PUBLISHED</option>
                  <option value="ENDED">ENDED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
                <select
                  value={regFilter}
                  onChange={(e) => setRegFilter(e.target.value)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                >
                  <option value="">All Reg States</option>
                  <option value="OPEN">OPEN</option>
                  <option value="CLOSED">CLOSED</option>
                  <option value="SCHEDULED">SCHEDULED</option>
                </select>
              </div>

              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 uppercase text-zinc-400">
                    <tr>
                      <th className="px-4 py-3">Event</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Visibility / Reg</th>
                      <th className="px-4 py-3">Fee / Type</th>
                      <th className="px-4 py-3">Capacity</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800 bg-zinc-950">
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-zinc-500">
                          No matching events found.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((ev) => (
                        <tr key={ev.id}>
                          <td className="px-4 py-3">
                            <Link
                              href={`/tekron/staff/events/${ev.id}`}
                              className="font-bold text-white"
                            >
                              {ev.title}
                              <span aria-hidden="true"> ↗</span>
                            </Link>
                            <p className="text-zinc-400">
                              {ev.location_name || 'NST Campus'} •{' '}
                              {new Date(ev.start_time).toLocaleDateString('en-IN', {
                                timeZone: 'Asia/Kolkata',
                              })}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-zinc-300">
                            {ev.department_id ? deptMap[ev.department_id] || '—' : 'Fest-wide'}
                          </td>
                          <td className="px-4 py-3">
                            <span className="rounded bg-zinc-800 px-2 py-0.5 font-semibold">
                              {staffVisibility(ev.fest_visibility)}
                            </span>{' '}
                            <span className="text-zinc-400">/ {ev.registration_state}</span>
                          </td>
                          <td className="px-4 py-3 text-zinc-300">
                            {ev.is_paid ? `₹${ev.price_paise / 100}` : 'Free'} • {ev.registration_type}
                          </td>
                          <td className="px-4 py-3 text-zinc-300">
                            {ev.registration_count}
                            {ev.max_capacity ? ` / ${ev.max_capacity}` : ''}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => void openEditor(ev.id)}
                              className="rounded bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-500"
                            >
                              View details
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <FestCMSManager festSlug="tekron" />
          </>
        )}
      </div>
    </main>
  );
}
