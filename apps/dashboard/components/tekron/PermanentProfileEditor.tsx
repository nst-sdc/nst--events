'use client';
import ui from './participant.module.css';
import { ParticipantDialog } from './ParticipantDialog';

import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../lib/api';
import { tekronFetch } from '../../lib/tekron-fetch';
import { safeExternalUrl } from '../../lib/utils';

const PUBLIC_TOKEN_PATTERN = /^[a-z0-9_-]{22,64}$/;

export function buildPublicProfileUrl(token?: string | null, originOverride?: string): string | null {
  if (!token || !PUBLIC_TOKEN_PATTERN.test(token)) return null;
  const rawOrigin = (
    originOverride?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (typeof window !== 'undefined' ? window.location.origin : '')
  )
    .trim()
    .replace(/\/$/, '');
  if (!rawOrigin) return null;
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.username || parsed.password) return null;
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) return null;
    return `${parsed.origin}/tekron/p/${token}`;
  } catch {
    return null;
  }
}

interface OrgOption {
  id: string;
  name: string;
}

export interface PermanentProfileData {
  public_token?: string;
  full_name?: string;
  avatar_url?: string | null;
  photo_url?: string | null;
  organisation_id?: string | null;
  organisation_name?: string | null;
  organisation_raw?: string | null;
  branch?: string | null;
  academic_year?: string | null;
  bio?: string | null;
  skills?: string[];
  interests?: string[];
  instagram_url?: string | null;
  linkedin_url?: string | null;
  github_url?: string | null;
  portfolio_url?: string | null;
}

interface PermanentProfileEditorProps {
  profile: PermanentProfileData;
  onSaved: (updated: PermanentProfileData) => void;
}

function parseTags(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function PermanentProfileEditor({ profile, onSaved }: PermanentProfileEditorProps) {
  const [fullName, setFullName] = useState(profile.full_name || '');
  const [photoUrl, setPhotoUrl] = useState(profile.photo_url || '');
  const [orgQuery, setOrgQuery] = useState(profile.organisation_name || profile.organisation_raw || '');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(profile.organisation_id || null);
  const [orgResults, setOrgResults] = useState<OrgOption[]>([]);
  const [branch, setBranch] = useState(profile.branch || '');
  const [academicYear, setAcademicYear] = useState(profile.academic_year || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [skillsText, setSkillsText] = useState((profile.skills || []).join(', '));
  const [interestsText, setInterestsText] = useState((profile.interests || []).join(', '));
  const [instagramUrl, setInstagramUrl] = useState(profile.instagram_url || '');
  const [linkedinUrl, setLinkedinUrl] = useState(profile.linkedin_url || '');
  const [githubUrl, setGithubUrl] = useState(profile.github_url || '');
  const [portfolioUrl, setPortfolioUrl] = useState(profile.portfolio_url || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [copyFailure, setCopyFailure] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrEnlarged, setQrEnlarged] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const q = orgQuery.trim();
    if (q.length < 2 || selectedOrgId) {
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
        // Ignore transient autocomplete failures
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [orgQuery, selectedOrgId]);

  const hasValidToken = Boolean(profile.public_token && PUBLIC_TOKEN_PATTERN.test(profile.public_token));
  const publicPath = hasValidToken ? `/tekron/p/${profile.public_token}` : null;
  const publicUrl = buildPublicProfileUrl(profile.public_token);

  const copyPublicLink = async () => {
    const target =
      publicUrl ||
      (publicPath && typeof window !== 'undefined' ? `${window.location.origin}${publicPath}` : null);
    if (!target) return;
    try {
      setCopyFailure('');
      await navigator.clipboard.writeText(target);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopyFailure(target);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);

    const skills = parseTags(skillsText);
    const interests = parseTags(interestsText);
    if (skills.length > 15) {
      setError('You can add up to 15 skills.');
      return;
    }
    if (interests.length > 15) {
      setError('You can add up to 15 interests.');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        fullName: fullName.trim(),
        organisationId: selectedOrgId,
        organisationName: orgQuery.trim(),
        photoUrl: photoUrl.trim(),
        branch: branch.trim(),
        academicYear: academicYear.trim(),
        bio: bio.trim(),
        skills,
        interests,
        instagramUrl: instagramUrl.trim(),
        linkedinUrl: linkedinUrl.trim(),
        githubUrl: githubUrl.trim(),
        portfolioUrl: portfolioUrl.trim(),
      };

      const res = await tekronFetch('/v1/me/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.detail || data.title || 'Could not save your profile.');
        return;
      }
      setSavedMsg('Permanent profile updated.');
      onSaved(data as PermanentProfileData);
    } catch {
      setError('Network error while saving profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const previewPhoto = safeExternalUrl(photoUrl, true) || safeExternalUrl(profile.avatar_url, true);

  return (
    <section className={ui.formCard + ' space-y-6'}>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] pb-4">
        <div>
          <h2 className="text-lg font-bold text-white">Permanent Tekron Profile</h2>
          <p className="mt-1 text-sm text-[color:var(--muted)]">
            Shared across all Tekron events. Only these approved fields appear on your public profile
            link — never your email, phone, tickets, points, or certificates.
          </p>
        </div>
        {publicPath && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copyPublicLink()}
              className="rounded-lg border border-[var(--tekron-border-strong)] px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-[var(--tekron-surface-raised)]"
            >
              {copiedLink ? 'Link Copied!' : 'Copy Public Link'}
            </button>
            <Link href={publicPath} className={ui.primary}>
              View Public Profile
            </Link>
          </div>
        )}
      </div>

      {copyFailure && (
        <p role="status">
          Copy manually <code className="select-all">{copyFailure}</code>
        </p>
      )}
      {publicUrl && publicPath ? (
        <div className="flex flex-col items-center gap-4 rounded-lg border border-[var(--line)] bg-[var(--ink)] p-4 sm:flex-row sm:items-center">
          <div className="shrink-0 rounded-lg bg-white p-3">
            <QRCodeSVG
              value={publicUrl}
              size={144}
              level="M"
              marginSize={4}
              bgColor="#ffffff"
              fgColor="#000000"
              title="Permanent Tekron profile QR code"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
            <p className="text-sm font-semibold text-white">Permanent Profile QR</p>
            <p className="text-sm text-[color:var(--muted)]">
              Share this QR at any Tekron event. Anyone can scan it to open your public profile without
              signing in. It encodes only your profile link.
            </p>
            <p className="break-all font-mono text-xs text-zinc-300">{publicUrl}</p>
            <button
              type="button"
              onClick={() => setQrEnlarged(true)}
              className="rounded-lg border border-[var(--tekron-border-strong)] px-3 py-1.5 text-sm font-semibold text-zinc-200 hover:bg-[var(--tekron-surface-raised)]"
            >
              Enlarge QR
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--line)] bg-[var(--ink)] px-3 py-2 text-sm text-[color:var(--muted)]">
          {publicPath
            ? `Public profile QR is temporarily unavailable for this URL. Path: ${publicPath}`
            : 'Public profile QR is unavailable until your profile link is ready.'}
        </div>
      )}

      {qrEnlarged && publicUrl && (
        <ParticipantDialog
          label="Enlarged permanent profile QR code"
          onClose={() => setQrEnlarged(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-bold text-white">Permanent Profile QR</p>
            <div className="mx-auto mt-4 inline-block max-w-full rounded-xl bg-white p-3">
              <QRCodeSVG
                value={publicUrl}
                size={260}
                level="M"
                marginSize={4}
                bgColor="#ffffff"
                fgColor="#000000"
                title="Enlarged permanent Tekron profile QR code"
              />
            </div>
            <p className="mt-3 break-all font-mono text-xs text-[color:var(--muted)]">{publicUrl}</p>
            <button
              type="button"
              onClick={() => setQrEnlarged(false)}
              className="mt-4 rounded-lg border border-[var(--tekron-border-strong)] px-4 py-2 text-sm font-semibold text-zinc-200 hover:bg-[var(--tekron-surface-raised)]"
            >
              Close
            </button>
          </div>
        </ParticipantDialog>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200"
          >
            {error}
          </div>
        )}
        {savedMsg && (
          <div
            role="status"
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200"
          >
            {savedMsg}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tp-name" className="block text-sm font-medium text-zinc-300">
              Name
            </label>
            <input
              id="tp-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tp-photo" className="block text-sm font-medium text-zinc-300">
              Profile Photo URL (Optional, https://)
            </label>
            <div className="mt-1 flex items-center gap-2">
              {previewPhoto && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewPhoto}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 shrink-0 rounded-full border border-[var(--tekron-border-strong)] object-cover"
                />
              )}
              <input
                id="tp-photo"
                type="url"
                maxLength={500}
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://example.com/photo.jpg"
                className="w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <label htmlFor="tp-college" className="block text-sm font-medium text-zinc-300">
              College
            </label>
            <input
              id="tp-college"
              type="text"
              maxLength={120}
              value={orgQuery}
              onChange={(e) => {
                const val = e.target.value;
                setOrgQuery(val);
                setSelectedOrgId(null);
                setOrgResults([]);
              }}
              placeholder="College / university"
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
            {orgResults.length > 0 && !selectedOrgId && (
              <ul className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] text-sm shadow-lg">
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
            <label htmlFor="tp-branch" className="block text-sm font-medium text-zinc-300">
              Branch / Course (Optional)
            </label>
            <input
              id="tp-branch"
              type="text"
              maxLength={80}
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="e.g. Computer Science"
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tp-year" className="block text-sm font-medium text-zinc-300">
              Academic Year (Optional)
            </label>
            <input
              id="tp-year"
              type="text"
              maxLength={40}
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="e.g. 2nd Year"
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="tp-bio" className="block text-sm font-medium text-zinc-300">
              Short Bio (Optional)
            </label>
            <span className="text-xs text-[color:var(--muted)]">{bio.length}/280</span>
          </div>
          <textarea
            id="tp-bio"
            rows={3}
            maxLength={280}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="A brief introduction about yourself"
            className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tp-skills" className="block text-sm font-medium text-zinc-300">
              Skills (Optional, comma-separated, max 15)
            </label>
            <input
              id="tp-skills"
              type="text"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="React, Go, UI Design"
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tp-interests" className="block text-sm font-medium text-zinc-300">
              Interests (Optional, comma-separated, max 15)
            </label>
            <input
              id="tp-interests"
              type="text"
              value={interestsText}
              onChange={(e) => setInterestsText(e.target.value)}
              placeholder="Robotics, AI, Hackathons"
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tp-instagram" className="block text-sm font-medium text-zinc-300">
              Instagram URL (Optional)
            </label>
            <input
              id="tp-instagram"
              type="url"
              maxLength={300}
              value={instagramUrl}
              onChange={(e) => setInstagramUrl(e.target.value)}
              placeholder="https://instagram.com/username"
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tp-linkedin" className="block text-sm font-medium text-zinc-300">
              LinkedIn URL (Optional)
            </label>
            <input
              id="tp-linkedin"
              type="url"
              maxLength={300}
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://linkedin.com/in/username"
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tp-github" className="block text-sm font-medium text-zinc-300">
              GitHub URL (Optional)
            </label>
            <input
              id="tp-github"
              type="url"
              maxLength={300}
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              placeholder="https://github.com/username"
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tp-portfolio" className="block text-sm font-medium text-zinc-300">
              Personal Portfolio URL (Optional)
            </label>
            <input
              id="tp-portfolio"
              type="url"
              maxLength={300}
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              placeholder="https://your-site.example"
              className="mt-1 w-full rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--ink)] px-3 py-2 text-sm text-white focus:border-[var(--edge)] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-xs text-zinc-400">
            By saving, your chosen public fields appear on your shareable Tekron profile. See our{' '}
            <Link href="/privacy-policy" className="text-blue-400 underline hover:text-blue-300">
              Privacy Policy
            </Link>
            .
          </p>
          <button type="submit" disabled={saving} className={ui.primary + ' disabled:opacity-50'}>
            {saving ? 'Saving…' : 'Save Profile'}
          </button>
        </div>
      </form>

      <div className="mt-6 rounded-xl border border-red-900/60 bg-red-950/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-red-200">Delete Account</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Permanently remove your profile data and sign-in access. Active registrations, pending payments, or pending refunds must be resolved first.
            </p>
          </div>
          {!showDeleteConfirm && (
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setShowDeleteConfirm(true);
              }}
              className="rounded-lg border border-red-700 px-4 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-900/40"
            >
              Delete Account
            </button>
          )}
        </div>

        {showDeleteConfirm && (
          <div className="mt-3 space-y-3 border-t border-red-900/50 pt-3">
            <p className="text-xs text-red-200">
              Confirm permanent account deletion? Attendance and payment ledger records may be retained in anonymized form as required by institutional policy.
            </p>
            {deleteError && (
              <p role="alert" className="rounded-lg border border-red-700 bg-red-950/60 px-3 py-2 text-xs text-red-200">
                {deleteError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={async () => {
                  setDeleteError(null);
                  setDeletingAccount(true);
                  try {
                    const res = await tekronFetch('/v1/me', { method: 'DELETE' });
                    if (!res.ok) {
                      const body = (await res.json().catch(() => null)) as { detail?: string; title?: string } | null;
                      setDeleteError(
                        body?.detail ||
                          body?.title ||
                          'Unable to delete your account right now. Resolve active registrations or pending payments first.'
                      );
                      setDeletingAccount(false);
                      return;
                    }
                    if (typeof window !== 'undefined') {
                      window.location.assign('/tekron');
                    }
                  } catch {
                    setDeleteError('Network error while deleting account. Please try again.');
                    setDeletingAccount(false);
                  }
                }}
                className="rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                {deletingAccount ? 'Deleting…' : 'Confirm Delete Account'}
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => {
                  setDeleteError(null);
                  setShowDeleteConfirm(false);
                }}
                className="rounded-lg border border-zinc-700 px-4 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
