'use client';

import Link from 'next/link';
import React from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

export type BadgeTone = 'success' | 'danger' | 'warning' | 'purple' | 'info' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300',
  danger: 'border-rose-500/30 bg-rose-500/12 text-rose-300',
  warning: 'border-amber-500/30 bg-amber-500/12 text-amber-300',
  purple: 'border-violet-500/30 bg-violet-500/12 text-violet-300',
  info: 'border-sky-500/30 bg-sky-500/12 text-sky-300',
  neutral: 'border-zinc-700/80 bg-zinc-800/70 text-zinc-300',
};

const AUTO_TONE: Record<string, BadgeTone> = {
  ACTIVE: 'success',
  PUBLISHED: 'success',
  VERIFIED: 'success',
  COMPLETED: 'success',
  RESOLVED: 'success',
  PRESENT: 'success',
  CHECKED_IN: 'success',
  R2_CONFIRMED: 'success',
  R2_CHECKED_IN: 'success',
  LOCKED: 'success',
  ISSUED: 'success',
  CONFIRMED: 'success',
  CRITICAL: 'danger',
  URGENT: 'danger',
  ABSENT: 'danger',
  DISQUALIFIED: 'danger',
  CANCELLED: 'danger',
  BLOCKED: 'danger',
  ISSUE: 'danger',
  REJECTED: 'danger',
  HIGH: 'warning',
  PENDING: 'warning',
  OPEN: 'warning',
  LATE: 'warning',
  DRAFT: 'warning',
  IN_PROGRESS: 'warning',
  WAITING_USER: 'warning',
  DOCS_SUBMITTED: 'warning',
  SCHEDULED: 'info',
  SHORTLISTED: 'purple',
  BYPASSED_DIRECT: 'purple',
  WINNER: 'purple',
  ALLOCATED: 'purple',
  SUBMITTED: 'info',
  R1_SUBMITTED: 'info',
  FINAL_SUBMITTED: 'info',
  INACTIVE: 'neutral',
  EXCUSED: 'neutral',
  ARCHIVED: 'neutral',
  CLOSED: 'neutral',
  N_A: 'neutral',
};

export function StaffStatusBadge({
  status,
  label,
  tone,
}: {
  status: string;
  label?: string;
  tone?: BadgeTone;
}) {
  const key = status.toUpperCase().replaceAll(' ', '_');
  const resolved = tone ?? AUTO_TONE[key] ?? 'neutral';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide whitespace-nowrap ${TONE_CLASSES[resolved]}`}
    >
      {label ?? status.replaceAll('_', ' ')}
    </span>
  );
}

export function StaffPageHeader({
  breadcrumbs,
  title,
  description,
  context,
  primaryAction,
  secondaryActions,
}: {
  breadcrumbs?: Array<{ label: string; href?: string }>;
  title: string;
  description?: string;
  context?: React.ReactNode;
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 border-b border-[var(--rule)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1 text-xs text-[var(--mute)]"
          >
            {breadcrumbs.map((b, i) => (
              <React.Fragment key={b.label}>
                {i > 0 && <ChevronRight className="h-3 w-3 opacity-60" aria-hidden />}
                {b.href ? (
                  <Link href={b.href} className="hover:text-[var(--ink)] hover:underline">
                    {b.label}
                  </Link>
                ) : (
                  <span className="text-[var(--sub)]">{b.label}</span>
                )}
              </React.Fragment>
            ))}
          </nav>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink)] sm:text-[26px]">
            {title}
          </h1>
          {context && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rule)] bg-[var(--wash)] px-2.5 py-0.5 text-xs font-medium text-[var(--sub)]">
              {context}
            </span>
          )}
        </div>
        {description && <p className="max-w-3xl text-sm text-[var(--sub)]">{description}</p>}
      </div>
      {(primaryAction || secondaryActions) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {secondaryActions}
          {primaryAction}
        </div>
      )}
    </header>
  );
}

export function StaffKpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'neutral',
  href,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'purple';
  href?: string;
}) {
  const valueTone: Record<string, string> = {
    neutral: 'text-[var(--ink)]',
    success: 'text-[var(--green)]',
    warning: 'text-amber-400',
    danger: 'text-rose-400',
    info: 'text-sky-400',
    purple: 'text-violet-400',
  };
  const inner = (
    <div className="flex h-full flex-col justify-between rounded-lg border border-[var(--rule)] bg-[var(--sheet)] p-4 transition-colors hover:border-emerald-500/40">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-[var(--mute)]">
          {label}
        </span>
        {Icon && <Icon className="h-4 w-4 text-[var(--mute)]" aria-hidden />}
      </div>
      <div className="mt-2.5">
        <p
          className={`font-mono text-2xl font-semibold leading-none tabular-nums ${valueTone[tone]}`}
        >
          {value}
        </p>
        {hint && <p className="mt-1.5 text-xs text-[var(--sub)]">{hint}</p>}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full">
      {inner}
    </Link>
  ) : (
    inner
  );
}

export function StaffEmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--rule)] bg-[var(--sheet)]/60 px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--rule)] bg-[var(--wash)] text-[var(--mute)]">
          <Icon className="h-5 w-5" aria-hidden />
        </div>
      )}
      <h3 className="text-sm font-semibold text-[var(--ink)]">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--sub)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function StaffConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  children,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  const descriptionId = React.useId();
  React.useEffect(() => {
    const node = dialog.current;
    if (!open || !node) return;
    const previous = document.activeElement;
    if (typeof node.showModal === 'function') node.showModal();
    else node.setAttribute('open', '');
    node.querySelector('button')?.focus();
    return () => {
      node.close?.();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="fixed inset-0 z-50 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-[var(--rule)] bg-[var(--sheet)] p-5 text-[var(--ink)] shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-xs"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (!busy) onClose();
          return;
        }
        if (e.key !== 'Tab') return;
        const controls = e.currentTarget.querySelectorAll<HTMLElement>(
          'button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], [tabindex="0"]',
        );
        const first = controls[0],
          last = controls[controls.length - 1];
        if (!first) {
          e.preventDefault();
          return;
        }
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
    >
      <div className="space-y-4">
        <div className="space-y-1">
          <h3 id={titleId} className="text-base font-semibold text-[var(--ink)]">
            {title}
          </h3>
          <p id={descriptionId} className="text-xs leading-relaxed text-[var(--sub)]">
            {description}
          </p>
        </div>
        {children}
        <div className="flex justify-end gap-2 border-t border-[var(--rule)] pt-3">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg border border-[var(--rule)] px-3.5 py-2 text-xs font-medium text-[var(--sub)] hover:bg-[var(--wash)] hover:text-[var(--ink)] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
              danger ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
