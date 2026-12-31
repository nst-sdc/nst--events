import { useState } from 'react';
import { CheckCircle2, Lock, Send } from 'lucide-react';
import { ist } from '../campaign';
import { readable, type Submission } from './journey';
import s from './hub.module.css';

type Field = {
  key: keyof Submission;
  label: string;
  hint?: string;
  kind?: 'url' | 'long';
  required?: boolean;
};
const pitch: Field[] = [
  {
    key: 'externalDeckUrl',
    label: 'Presentation link',
    kind: 'url',
    hint: 'Set viewing access for anyone with the link.',
    required: true,
  },
  {
    key: 'problemSummary',
    label: 'What problem are you solving?',
    kind: 'long',
    required: true,
  },
  {
    key: 'agenticApproach',
    label: 'How will your agent solve it?',
    hint: 'Describe the workflow, tools and decisions.',
    kind: 'long',
    required: true,
  },
  { key: 'targetUsers', label: 'Target users' },
  { key: 'solutionSummary', label: 'Proposed solution', kind: 'long' },
  { key: 'architectureNotes', label: 'Architecture', kind: 'long' },
  { key: 'impactFeasibility', label: 'Impact and feasibility', kind: 'long' },
  {
    key: 'techStack',
    label: 'Tech stack',
    hint: 'Separate tools with commas.',
  },
  { key: 'assumptions', label: 'Key assumptions' },
];
const project: Field[] = [
  {
    key: 'repoUrl',
    label: 'Repository link',
    kind: 'url',
    required: true,
    hint: 'Make sure the judges can access the code.',
  },
  { key: 'commitSha', label: 'Final commit SHA' },
  {
    key: 'setupInstructions',
    label: 'Setup and testing instructions',
    kind: 'long',
  },
  { key: 'demoUrl', label: 'Live demo link', kind: 'url' },
  { key: 'videoUrl', label: 'Demo video link', kind: 'url' },
  { key: 'finalDeckUrl', label: 'Final presentation link', kind: 'url' },
  {
    key: 'thirdPartyApisUsed',
    label: 'Third-party models and APIs',
    kind: 'long',
  },
];
type Props = {
  final: boolean;
  record?: Submission;
  locked: string;
  complete: boolean;
  needsBrief: boolean;
  busy: boolean;
  deadline?: string | null;
  onSave: (payload: Record<string, string | string[]>, submit: boolean) => Promise<boolean>;
};
export function SubmissionForm({
  final,
  record,
  locked,
  complete,
  needsBrief,
  busy,
  deadline,
  onSave,
}: Props) {
  const fields = final ? project : pitch;
  const [edits, edit] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const [version, setVersion] = useState<number | null>(null);
  const changed = version !== null && version !== (record?.version ?? 0);
  function value(key: keyof Submission) {
    const current = record?.[key];
    return (
      (!locked ? edits[key] : undefined) ??
      (Array.isArray(current) ? current.join(', ') : String(current ?? ''))
    );
  }
  const invalid = fields.filter(({ key, kind, required }) => {
    const v = value(key).trim();
    if (!v) return required;
    if (kind !== 'url') return false;
    try {
      const url = new URL(v);
      return url.protocol !== 'https:' || !!url.username || !!url.password || v.length > 1000;
    } catch {
      return true;
    }
  });
  const reset = () => {
    edit({});
    setVersion(null);
    setReview(false);
  };
  async function save(submit: boolean) {
    const payload: Record<string, string | string[]> = {};
    for (const { key } of fields) {
      const text = value(key).trim();
      payload[key] =
        key === 'techStack'
          ? text
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean)
          : text;
    }
    if (await onSave(payload, submit)) reset();
  }
  return (
    <section className={s.card}>
      <div className={s.row}>
        <span className={s.eyebrow}>{final ? 'Round 02' : 'Round 01'}</span>
        <span className={s.badge}>{record ? readable(record.status) : 'No draft yet'}</span>
      </div>
      <h2>{final ? 'Final project' : 'Presentation pitch'}</h2>
      {deadline && <p>Submission deadline · {ist(deadline)}</p>}
      {record?.submittedAt && (
        <p className={s.success}>
          <CheckCircle2 size={17} /> Submitted {ist(record.submittedAt)} · Receipt {record.id}
        </p>
      )}
      {locked && (
        <p className={s.hint}>
          <Lock size={15} /> {locked}
        </p>
      )}
      {changed && !locked && (
        <p role="alert">
          A newer draft was saved elsewhere.{' '}
          <button onClick={reset}>Load latest draft and discard local edits</button>
        </p>
      )}
      {!locked && (
        <p>Required fields are marked *. Save a draft to keep your work before leaving.</p>
      )}
      {(!locked || record) && (
        <div className={s.fields}>
          {fields.map(({ key, label, hint, kind, required }) => {
            const v = value(key);
            if (locked || review)
              return v ? (
                <div key={key}>
                  <strong>{label}</strong>
                  {kind === 'url' && v.startsWith('https://') ? (
                    <p>
                      <a href={v} target="_blank" rel="noreferrer">
                        {v} ↗
                      </a>
                    </p>
                  ) : (
                    <p className={s.prose}>{v}</p>
                  )}
                </div>
              ) : null;
            const props = {
              value: v,
              disabled: busy,
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                setVersion(version ?? record?.version ?? 0);
                edit({ ...edits, [key]: e.target.value });
              },
            };
            return (
              <label key={key}>
                {label}
                {required ? ' *' : ''}
                {kind === 'long' ? (
                  <textarea rows={3} {...props} />
                ) : (
                  <input
                    type={kind === 'url' ? 'url' : 'text'}
                    placeholder={kind === 'url' ? 'https://' : undefined}
                    {...props}
                  />
                )}
                {hint && <small>{hint}</small>}
              </label>
            );
          })}
        </div>
      )}
      {!locked && (
        <>
          {needsBrief && (
            <p className={s.warn}>
              Choose a brief in Problems before submitting. You can still save a draft.
            </p>
          )}
          {!complete && <p className={s.warn}>Complete your team roster before submitting.</p>}
          {invalid.length > 0 && (
            <p className={s.hint}>
              Still needed ·{' '}
              {invalid.map((f) => f.label + (f.kind === 'url' ? ' (HTTPS)' : '')).join(', ')}
            </p>
          )}
          {review && (
            <p className={s.warn}>
              Open each link in a private window to check judge access. Confirming locks your
              submission and any selected brief.
            </p>
          )}
          <div className={s.actions}>
            {review ? (
              <button disabled={busy} onClick={() => setReview(false)}>
                Back to edit
              </button>
            ) : (
              <button disabled={busy || changed} onClick={() => void save(false)}>
                Save draft
              </button>
            )}
            <button
              className={s.primary}
              disabled={busy || needsBrief || !complete || !!invalid.length || changed}
              onClick={() => {
                if (review) void save(true);
                else {
                  setVersion(record?.version ?? 0);
                  setReview(true);
                }
              }}
            >
              <Send size={16} />
              {review ? 'Confirm submission' : 'Review submission'}
            </button>
            {Object.keys(edits).length > 0 && !review && <small>Unsaved changes</small>}
          </div>
        </>
      )}
    </section>
  );
}
