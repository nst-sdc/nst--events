'use client';

import s from '../../../../components/tekron/participant.module.css';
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
  const [query, setQuery] = useState('');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    tab: string;
    retry: number;
    rows: { name: string; detail: string; points: number }[] | null;
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/v1/fests/tekron/leaderboard/${tab}`, {
          cache: 'no-store',
          signal: controller.signal,
          headers: { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' },
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        const rows =
          tab === 'people'
            ? (data.people ?? []).map((item: PersonRow) => ({
                name: item.full_name,
                detail: item.organisation_name || item.organisation_raw || 'Independent',
                points: item.total_points,
              }))
            : (data.colleges ?? []).map((item: CollegeRow) => ({
                name: item.organisationName,
                detail: `${item.participants} participant${item.participants === 1 ? '' : 's'}`,
                points: item.totalPoints,
              }));
        if (!controller.signal.aborted) setResult({ tab, retry, rows });
      } catch {
        if (!controller.signal.aborted) setResult({ tab, retry, rows: null });
      }
    };
    void load();
    return () => controller.abort();
  }, [tab, retry]);
  const rows = result?.tab === tab && result.retry === retry ? result.rows : undefined;
  const filtered = rows
    ?.map((item, i) => ({ ...item, rank: i + 1 }))
    .filter((item) =>
      [item.name, item.detail].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
    );
  return (
    <main>
      <div className={s.heading}>
        <div>
          <span className={s.kicker}>Tekron 3.0</span>
          <h1>Leaderboards</h1>
          <p className={s.sub}>Standings by total points across festival events.</p>
        </div>
        <button
          className={s.secondary}
          disabled={rows === undefined}
          onClick={() => setRetry((n) => n + 1)}
        >
          Refresh standings
        </button>
      </div>
      <div className={s.tools}>
        <div role="group" aria-label="Rankings" className={s.tabs}>
          {(['people', 'colleges'] as const).map((t) => (
            <button
              className="capitalize"
              type="button"
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t);
                setQuery('');
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <input
          type="search"
          placeholder={tab === 'people' ? 'Search participants or colleges' : 'Search colleges'}
          aria-label="Search standings"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {rows === undefined ? (
        <p role="status" className={s.notice}>
          Loading standings…
        </p>
      ) : rows === null ? (
        <p role="alert" className={s.notice}>
          Couldn’t load these standings. Refresh to try again.
        </p>
      ) : !rows.length ? (
        <p className={s.notice}>No points recorded yet.</p>
      ) : !filtered?.length ? (
        <p role="status" className={s.notice}>
          No matches found.
          <button className={s.secondary} onClick={() => setQuery('')}>
            Clear search
          </button>
        </p>
      ) : (
        <ol
          className={s.rowList}
          aria-label={tab === 'people' ? 'Participant rankings' : 'College rankings'}
        >
          {filtered.map((item) => (
            <li value={item.rank} key={item.rank} className={s.row}>
              <span className={s.rank}>#{item.rank}</span>
              <div>
                <strong>{item.name}</strong>
                <small>{item.detail}</small>
              </div>
              <strong>
                <span>{item.points}</span> pts
              </strong>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
