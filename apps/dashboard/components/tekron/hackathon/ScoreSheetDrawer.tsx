'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Lock,
  SkipForward,
  X,
} from 'lucide-react';

export const SCORE_LEVELS = ['Poor', 'Below Avg', 'Good', 'Very Good', 'Excellent'] as const;

export interface RubricCriterion {
  code: string;
  label: string;
  description: string;
  levelDescriptions: string[];
  weightPct: number;
  sortOrder: number;
}

export interface RubricDef {
  id: string;
  round: string;
  name: string;
  eligibilityRule: string;
  eligibilityShort: string;
  maxScore: number;
  totalMarks: number;
  criteria: RubricCriterion[];
}

export interface JudgeQueueItem {
  teamId: string;
  campusId: string;
  displayLabel: string;
  round: string;
  status: string;
  externalDeckUrl: string;
  repoUrl: string;
  demoUrl: string;
  videoUrl?: string;
  finalDeckUrl?: string;
  setupInstructions?: string;
  commitSha?: string;
  thirdPartyApisUsed?: string;
  targetUsers?: string;
  solutionSummary?: string;
  architectureNotes?: string;
  techStack?: string[];
  impactFeasibility?: string;
  assumptions?: string;
  problemSummary: string;
  agenticApproach: string;
  scores: Record<string, number>;
  weightedTotal: number | null;
  eligibilityPass: boolean | null;
  overallComment: string;
  evaluationId: string | null;
  revision: number;
}

export function computeLocalTotal(
  rubric: RubricDef,
  scores: Record<string, number>,
): number | null {
  let sum = 0;
  for (const c of rubric.criteria) {
    const s = scores[c.code];
    if (s == null || s < 1 || s > rubric.maxScore) return null;
    sum += (s * c.weightPct * rubric.totalMarks) / (rubric.maxScore * 100);
  }
  return Math.round(sum * 100) / 100;
}

interface Props {
  item: JudgeQueueItem | null;
  rubric: RubricDef;
  rank?: number | null;
  tied?: boolean;
  savingField: string | null;
  saveError?: string | null;
  submitting: boolean;
  onSaveField: (
    item: JudgeQueueItem,
    payload: {
      field: string;
      score?: number | null;
      text?: string;
      eligibilityPass?: boolean | null;
    },
  ) => Promise<void>;
  onSubmitSheet: (item: JudgeQueueItem) => Promise<void>;
  onClose: () => void;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  onNextUnscored: (() => void) | null;
}

export function ScoreSheetDrawer({
  item,
  rubric,
  rank,
  tied,
  savingField,
  saveError,
  submitting,
  onSaveField,
  onSubmitSheet,
  onClose,
  onPrev,
  onNext,
  onNextUnscored,
}: Props) {
  const [showProposal, setShowProposal] = useState(false);

  const [remark, setRemark] = useState<{ sheet: string; text: string } | null>(null);
  if (!item) return null;
  const sheet = item.round + item.teamId;
  const text = remark?.sheet === sheet ? remark.text : item.overallComment;
  const unsaved = text !== item.overallComment;
  const locked = item.status === 'SUBMITTED' || item.status === 'LOCKED';
  const total = item.weightedTotal ?? computeLocalTotal(rubric, item.scores);
  const busy = submitting || savingField !== null;
  const canSubmit =
    !busy &&
    !saveError &&
    !unsaved &&
    item.eligibilityPass != null &&
    !locked &&
    computeLocalTotal(rubric, item.scores) !== null;
  const scoreValues = Array.from({ length: rubric.maxScore }, (_, i) => i + 1);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl">
        {/* Sticky Header */}
        <header className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-950/95 px-5 py-4 backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-lg font-semibold">{item.displayLabel}</h2>
                {locked && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">
                    <Lock className="h-3 w-3" /> Locked
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                {rubric.name}{' '}
                {savingField ? '· Saving…' : saveError ? '· Save failed' : '· Auto-save on'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="font-mono text-2xl font-bold leading-none tabular-nums">
                  {total ?? '—'}
                  <span className="text-xs font-normal text-zinc-400">/{rubric.totalMarks}</span>
                </p>
                {rank != null && (
                  <p className="mt-1 text-xs text-zinc-400">
                    #{rank}{' '}
                    {tied && (
                      <span className="ml-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        TIED
                      </span>
                    )}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                aria-label="Close score sheet"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowProposal((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <FileText className="h-3.5 w-3.5" />
              {showProposal ? 'Hide submission' : 'View proposal & links'}
            </button>
            {item.externalDeckUrl && (
              <a
                href={item.externalDeckUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"
              >
                Open Deck <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {item.repoUrl && (
              <a
                href={item.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
              >
                GitHub <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {item.demoUrl && (
              <a
                href={item.demoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                Live Demo <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {[
            ['Demo video', item.videoUrl],
            ['Final slides', item.finalDeckUrl],
          ].map(
            ([label, url]) =>
              url?.startsWith('https://') && (
                <a
                  key={label}
                  className="mr-4 text-cyan-200 underline"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {label}
                </a>
              ),
          )}
          {[
            ['Project version', item.commitSha],
            ['Setup and testing', item.setupInstructions],
            ['Models and services', item.thirdPartyApisUsed],
            ['Target users', item.targetUsers],
            ['Proposed solution', item.solutionSummary],
            ['Architecture', item.architectureNotes],
            ['Tools', item.techStack?.join(', ')],
            ['Impact and feasibility', item.impactFeasibility],
            ['Assumptions', item.assumptions],
          ].map(
            ([label, value]) =>
              value && (
                <div key={label} className="text-sm">
                  <strong>{label}</strong>
                  <p className="whitespace-pre-wrap break-words">{value}</p>
                </div>
              ),
          )}
          {showProposal && (
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  Problem Summary
                </p>
                <p className="mt-1 whitespace-pre-wrap text-zinc-200">
                  {item.problemSummary || 'No summary provided.'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  Agentic AI Approach
                </p>
                <p className="mt-1 whitespace-pre-wrap text-zinc-200">
                  {item.agenticApproach || 'No details provided.'}
                </p>
              </div>
            </div>
          )}

          {
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Eligibility:</strong>{' '}
                  {rubric.eligibilityShort || 'Confirm eligibility before submitting.'}
                </span>
                <div className="flex gap-1.5">
                  {[true, false].map((val) => {
                    const active = item.eligibilityPass === val;
                    return (
                      <button
                        key={String(val)}
                        type="button"
                        disabled={locked || busy}
                        onClick={() =>
                          void onSaveField(item, {
                            field: 'eligibilityPass',
                            eligibilityPass: active ? null : val,
                          })
                        }
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                          active
                            ? val
                              ? 'bg-emerald-600 text-white'
                              : 'bg-rose-600 text-white'
                            : 'border border-amber-400/30 bg-zinc-950/60 text-amber-200 hover:bg-zinc-900'
                        }`}
                      >
                        {val ? 'Pass' : 'Fail'}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          }

          {rubric.criteria.map((c) => {
            const current = item.scores[c.code];
            const levelIdx =
              current != null
                ? Math.min(
                    SCORE_LEVELS.length,
                    Math.ceil((current * SCORE_LEVELS.length) / rubric.maxScore),
                  ) - 1
                : null;
            return (
              <fieldset
                key={c.code}
                className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
              >
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {c.label} <span className="font-normal text-zinc-400">· {c.weightPct}%</span>
                    </p>
                    {c.description && <p className="text-xs text-zinc-400">{c.description}</p>}
                  </div>
                  {current != null && !locked && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onSaveField(item, { field: c.code, score: null })}
                      className="text-xs text-zinc-400 hover:text-white hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={c.label}>
                  {scoreValues.map((s) => {
                    const active = current === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={locked || busy}
                        onClick={() => void onSaveField(item, { field: c.code, score: s })}
                        className={`flex h-12 flex-col items-center justify-center rounded-lg border text-sm font-semibold tabular-nums transition disabled:opacity-50 ${
                          active
                            ? 'border-indigo-400 bg-indigo-600 text-white shadow'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-200 hover:border-zinc-500 hover:bg-zinc-900'
                        }`}
                      >
                        {s}
                        {rubric.maxScore === 5 && (
                          <span
                            className={`text-[10px] font-normal ${active ? 'text-indigo-100' : 'text-zinc-500'}`}
                          >
                            {SCORE_LEVELS[s - 1]}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <p className="mt-2 min-h-[2rem] text-xs leading-relaxed text-zinc-400">
                  {levelIdx != null ? (
                    <>
                      <span className="font-semibold text-zinc-200">{SCORE_LEVELS[levelIdx]}:</span>{' '}
                      {c.levelDescriptions[levelIdx] || 'Score recorded.'}
                    </>
                  ) : (
                    'Tap a score (1–5); each rubric level descriptor appears here.'
                  )}
                </p>
              </fieldset>
            );
          })}

          {saveError && (
            <p role="alert" className="text-rose-300">
              {saveError}
            </p>
          )}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
            <label className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Judge Remarks (saved on blur)
            </label>
            {unsaved && !busy && (
              <p className="text-xs text-amber-300">Unsaved remarks. Leave the text box to save.</p>
            )}
            <textarea
              key={sheet}
              value={text}
              onChange={(e) => setRemark({ sheet, text: e.target.value })}
              disabled={locked || busy}
              rows={3}
              onBlur={(e) => {
                if (e.target.value !== item.overallComment) {
                  void onSaveField(item, { field: 'overallComment', text: e.target.value });
                }
              }}
              placeholder="Brief justification for strengths, gaps, or tie-break notes…"
              className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
            />
          </div>
        </div>

        {/* Sticky Footer */}
        <footer className="sticky bottom-0 flex items-center gap-2 border-t border-zinc-800 bg-zinc-950/95 px-5 py-3 backdrop-blur">
          <button
            type="button"
            disabled={busy || !onPrev}
            onClick={onPrev ?? undefined}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-900 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" /> Prev
          </button>
          <button
            type="button"
            disabled={busy || !onNextUnscored}
            onClick={onNextUnscored ?? undefined}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-900 disabled:opacity-40"
          >
            <SkipForward className="h-4 w-4" /> Next unscored
          </button>
          {!locked ? (
            <button
              type="button"
              disabled={!canSubmit || submitting}
              onClick={() => void onSubmitSheet(item)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              <CheckCircle2 className="h-4 w-4" /> {submitting ? 'Locking…' : 'Submit'}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !onNext}
              onClick={onNext ?? undefined}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
