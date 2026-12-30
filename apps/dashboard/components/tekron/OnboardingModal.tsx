'use client';
import { tekronSignInUrl } from '../../lib/tekron-sign-in';
import { ParticipantDialog } from './ParticipantDialog';

import ui from './participant.module.css';
import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../lib/api';
import { tekronFetch } from '../../lib/tekron-fetch';

interface OrgOption {
  id: string;
  name: string;
}

interface OnboardingModalProps {
  open: boolean;
  mode: 'profile' | 'terms';
  onClose: () => void;
  onComplete: () => void;
}

export function OnboardingModal(props: OnboardingModalProps) {
  return props.open ? <OnboardingForm key={props.mode} {...props} /> : null;
}

function OnboardingForm({ mode, onClose, onComplete }: OnboardingModalProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [orgQuery, setOrgQuery] = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [orgResults, setOrgResults] = useState<OrgOption[]>([]);
  const [yearOrRole, setYearOrRole] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [termsVersion, setTermsVersion] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    Promise.all([
      tekronFetch('/users/me').then((r) => (r.ok ? r.json() : null)),
      tekronFetch('/v1/me/profile').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([meData, profData]) => {
        if (!active) return;
        const user = meData?.user ?? meData;
        const prof = profData?.profile;
        if (profData?.currentTermsVersion) {
          setTermsVersion(profData.currentTermsVersion);
        }
        setFullName(prof?.full_name || user?.fullName || user?.full_name || '');
        setPhone(prof?.phone || '');
        setOrgQuery(prof?.organisation_name || prof?.organisation_raw || '');
        setSelectedOrgId(prof?.organisation_id || null);
        setYearOrRole(prof?.year_or_role || '');
      })
      .catch(() => {
        if (active) setError('Could not load existing profile details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (selectedOrgId || mode !== 'profile') return;
    const q = orgQuery.trim();
    if (q.length < 2) {
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/v1/organisations?q=${encodeURIComponent(q)}`, {
          headers: { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' },
        });
        if (res.ok && active) {
          const data = await res.json();
          if (active) setOrgResults(Array.isArray(data?.organisations) ? data.organisations : []);
        }
      } catch {
        // Ignore transient search errors
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [mode, orgQuery, selectedOrgId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    if (!acceptTerms) {
      setError('Please accept the Tekron 3.0 Terms & Code of Conduct to continue.');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'terms') {
        const res = await tekronFetch('/v1/me/terms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ acceptTerms: true, version: termsVersion }),
        });
        if (res.status === 401) {
          const dest =
            typeof window !== 'undefined'
              ? `${window.location.pathname}${window.location.search}`
              : '/tekron/me';
          window.location.assign(tekronSignInUrl(dest));
          return;
        }
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(data.detail || data.title || 'Failed to accept terms.');
          return;
        }
        onComplete();
        return;
      }

      const trimmedName = fullName.trim();
      const trimmedOrg = orgQuery.trim();
      if (trimmedName.length < 2 || trimmedName.length > 80) {
        setError('Full name must be between 2 and 80 characters.');
        return;
      }

      const res = await tekronFetch('/v1/me/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: trimmedName,
          phone: phone.trim(),
          organisationId: selectedOrgId,
          organisationName: trimmedOrg,
          yearOrRole: yearOrRole.trim() || null,
          acceptTerms: true,
        }),
      });
      if (res.status === 401) {
        const dest =
          typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}`
            : '/tekron/me';
        window.location.assign(tekronSignInUrl(dest));
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.detail || data.title || 'Failed to save participant profile.');
        return;
      }
      onComplete();
    } catch {
      setError('Network error while saving profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ParticipantDialog
      label={mode === 'terms' ? 'Updated Terms and Conditions' : 'Complete Participant Profile'}
      onClose={onClose}
      locked={saving}
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--tekron-border-strong)] bg-[var(--tekron-surface)] p-6 text-[var(--tekron-text-primary)] shadow-[var(--tekron-shadow-card)]">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--tekron-border)] pb-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white">
              {mode === 'terms' ? 'Updated Terms & Conditions' : 'Complete Participant Profile'}
            </h2>
            <p className="mt-1 text-sm text-[var(--tekron-text-muted)]">
              {mode === 'terms'
                ? `Please review and accept Terms v${termsVersion} before registering.`
                : 'Required once before registering for any Tekron 3.0 event.'}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-xl border border-[var(--tekron-border-strong)] px-3 py-1.5 text-sm font-medium text-[var(--tekron-text-secondary)] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none"
          >
            Close
          </button>
        </div>

        {loading ? (
          <div className="mt-5 space-y-4 py-2" aria-label="Loading profile details">
            <div className="h-10 w-full animate-pulse rounded-xl bg-white/[0.06] motion-reduce:animate-none" />
            <div className="h-10 w-full animate-pulse rounded-xl bg-white/[0.06] motion-reduce:animate-none" />
            <div className="h-10 w-2/3 animate-pulse rounded-xl bg-white/[0.06] motion-reduce:animate-none" />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                {error}
              </div>
            )}

            {mode === 'profile' && (
              <>
                <div>
                  <label htmlFor="onb-name" className="block text-sm font-medium text-zinc-300">
                    Full Name
                  </label>
                  <input
                    id="onb-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your name (shown on certificates)"
                    className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="onb-phone" className="block text-sm font-medium text-zinc-300">
                    Phone Number (Optional)
                  </label>
                  <input
                    id="onb-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 9876543210 or 10-digit mobile"
                    className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <label htmlFor="onb-org" className="block text-sm font-medium text-zinc-300">
                    College / Organisation (Optional)
                  </label>
                  <input
                    id="onb-org"
                    type="text"
                    maxLength={120}
                    value={orgQuery}
                    onChange={(e) => {
                      setOrgResults([]);
                      setOrgQuery(e.target.value);
                      setSelectedOrgId(null);
                    }}
                    placeholder="Search or enter your college / company"
                    className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
                  />
                  {orgResults.length > 0 && !selectedOrgId && (
                    <ul className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] text-sm shadow-lg">
                      {orgResults.map((org) => (
                        <li key={org.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrgId(org.id);
                              setOrgQuery(org.name);
                              setOrgResults([]);
                            }}
                            className="w-full px-3 py-2 text-left text-zinc-200 hover:bg-[var(--tekron-surface-raised)]"
                          >
                            {org.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <label htmlFor="onb-year" className="block text-sm font-medium text-zinc-300">
                    Year / Role (Optional)
                  </label>
                  <input
                    id="onb-year"
                    type="text"
                    maxLength={60}
                    value={yearOrRole}
                    onChange={(e) => setYearOrRole(e.target.value)}
                    placeholder="e.g. B.Tech 2nd Year, Developer, Student"
                    className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
                  />
                </div>
              </>
            )}

            <label className="flex items-start gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--ink)] p-3 text-sm text-zinc-300">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 !h-4 !w-4 shrink-0 rounded border-zinc-600 bg-[var(--panel)] accent-emerald-500"
              />
              <span className="min-w-0 flex-1 leading-relaxed">
                I accept the Tekron 3.0 Participant Terms &amp; Code of Conduct (v{termsVersion}) and
                consent to event check-in, leaderboard, and certificate processing.
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="rounded-lg border border-[var(--tekron-border-strong)] px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-[var(--tekron-surface-raised)]"
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className={ui.primary + ' disabled:opacity-50'}>
                {saving ? 'Saving…' : mode === 'terms' ? 'Accept Terms' : 'Save & Continue'}
              </button>
            </div>
          </form>
        )}
      </div>
    </ParticipantDialog>
  );
}
