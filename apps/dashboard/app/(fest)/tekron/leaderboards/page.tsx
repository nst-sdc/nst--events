'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../../../lib/api';

interface PersonRow {
  user_id?: string;
  full_name: string;
  organisation_name?: string | null;
  organisation_raw?: string | null;
  total_points: number;
  events_entered?: number;
}

interface CollegeRow {
  organisationName: string;
  totalPoints: number;
  participants: number;
}

export default function TekronLeaderboardsPage() {
  const [tab, setTab] = useState<'people' | 'colleges'>('people');
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [colleges, setColleges] = useState<CollegeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const headers = { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' };
    Promise.all([
      fetch(`${API_BASE_URL}/v1/fests/tekron/leaderboard/people`, { cache: 'no-store', headers }),
      fetch(`${API_BASE_URL}/v1/fests/tekron/leaderboard/colleges`, { cache: 'no-store', headers }),
    ])
      .then(async ([pRes, cRes]) => {
        if (!active) return;
        let failed = false;
        if (pRes.ok) {
          const pj = await pRes.json();
          setPeople(Array.isArray(pj?.people) ? pj.people : []);
        } else {
          failed = true;
        }
        if (cRes.ok) {
          const cj = await cRes.json();
          setColleges(Array.isArray(cj?.colleges) ? cj.colleges : []);
        } else {
          failed = true;
        }
        if (failed) {
          setError('Unable to load leaderboards right now.');
        }
      })
      .catch(() => {
        if (active) setError('Unable to load leaderboards right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen bg-zinc-950 px-6 py-10 text-zinc-100">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <Link href="/tekron" className="text-xs font-medium text-blue-400 hover:underline">
              ← Back to Tekron 3.0
            </Link>
            <h1 className="mt-1 text-3xl font-extrabold text-white">Tekron 3.0 Leaderboards</h1>
          </div>
          <div className="flex rounded-lg bg-zinc-900 p-1">
            {(['people', 'colleges'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-md px-4 py-1.5 text-xs font-semibold capitalize ${
                  tab === t ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>
        )}

        {loading ? (
          <p className="text-sm text-zinc-400">Loading leaderboards…</p>
        ) : tab === 'people' ? (
          people.length === 0 ? (
            <p className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 text-sm text-zinc-400">
              No points recorded yet. Check in to events and place in finals to appear here.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/70">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-800 bg-zinc-900 text-xs text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Rank</th>
                    <th className="px-4 py-3">Participant</th>
                    <th className="px-4 py-3">College</th>
                    <th className="px-4 py-3 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800">
                  {people.map((p, idx) => (
                    <tr key={p.user_id ?? `${p.full_name}-${idx}`}>
                      <td className="px-4 py-3 font-mono text-zinc-400">#{idx + 1}</td>
                      <td className="px-4 py-3 font-semibold text-white">{p.full_name}</td>
                      <td className="px-4 py-3 text-zinc-400">{p.organisation_name || p.organisation_raw || 'Independent'}</td>
                      <td className="px-4 py-3 text-right font-bold text-blue-400">{p.total_points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : colleges.length === 0 ? (
          <p className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 text-sm text-zinc-400">
            No college rankings yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/70">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-800 bg-zinc-900 text-xs text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">College / Organisation</th>
                  <th className="px-4 py-3 text-right">Participants</th>
                  <th className="px-4 py-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {colleges.map((c, idx) => (
                  <tr key={c.organisationName}>
                    <td className="px-4 py-3 font-mono text-zinc-400">#{idx + 1}</td>
                    <td className="px-4 py-3 font-semibold text-white">{c.organisationName}</td>
                    <td className="px-4 py-3 text-right text-zinc-300">{c.participants}</td>
                    <td className="px-4 py-3 text-right font-bold text-blue-400">{c.totalPoints}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
