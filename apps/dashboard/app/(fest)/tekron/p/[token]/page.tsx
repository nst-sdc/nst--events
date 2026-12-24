import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import React from 'react';
import { ProfileAvatar } from '../../../../../components/tekron/ProfileAvatar';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Tekron Participant Profile',
  robots: {
    index: false,
    follow: false,
  },
};

const API_INTERNAL = process.env.API_INTERNAL_URL || 'http://localhost:3001';
const TOKEN_PATTERN = /^[a-z0-9_-]{22,64}$/;

interface PublicProfile {
  publicToken: string;
  fullName: string;
  photoUrl?: string | null;
  college?: string | null;
  branch?: string | null;
  academicYear?: string | null;
  bio?: string | null;
  skills: string[];
  interests: string[];
  instagramUrl?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
}

function safeExternalUrl(raw?: string | null, httpsOnly = true, allowedHosts?: string[]): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) return null;
    if (httpsOnly && parsed.protocol !== 'https:') return null;
    if (!httpsOnly && parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (allowedHosts && allowedHosts.length > 0) {
      const host = parsed.hostname.toLowerCase();
      if (!allowedHosts.includes(host)) return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'T';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function loadPublicProfile(token: string): Promise<PublicProfile | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  try {
    const res = await fetch(
      `${API_INTERNAL}/v1/profiles/public/${encodeURIComponent(token)}`,
      {
        cache: 'no-store',
        headers: {
          'X-Client-Platform': 'web',
          'X-App-Version': '1.0.0',
        },
      }
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicProfile;
  } catch {
    return null;
  }
}

export default async function TekronPublicProfilePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const profile = await loadPublicProfile(token);
  if (!profile) {
    notFound();
  }

  const photo = safeExternalUrl(profile.photoUrl, true);
  const socialLinks = [
    { label: 'Instagram', href: safeExternalUrl(profile.instagramUrl, true, ['instagram.com', 'www.instagram.com']) },
    { label: 'LinkedIn', href: safeExternalUrl(profile.linkedinUrl, true, ['linkedin.com', 'www.linkedin.com', 'in.linkedin.com']) },
    { label: 'GitHub', href: safeExternalUrl(profile.githubUrl, true, ['github.com', 'www.github.com']) },
    { label: 'Portfolio', href: safeExternalUrl(profile.portfolioUrl, false) },
  ].filter((item): item is { label: string; href: string } => Boolean(item.href));

  const academicLine = [profile.branch, profile.academicYear].filter(Boolean).join(' • ');

  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <article className="rounded-2xl border border-zinc-800 bg-[#0b0f19] p-6 text-zinc-100 shadow-xl sm:p-8">
        <div className="flex flex-col items-center gap-4 border-b border-zinc-800 pb-6 text-center sm:flex-row sm:items-start sm:text-left">
          <ProfileAvatar
            src={photo}
            alt={`${profile.fullName}'s profile photo`}
            initials={getInitials(profile.fullName)}
          />

          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
              Tekron Participant Profile
            </p>
            <h1 className="break-words text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {profile.fullName}
            </h1>
            {profile.college && (
              <p className="break-words text-sm font-medium text-zinc-300">{profile.college}</p>
            )}
            {academicLine && (
              <p className="break-words text-xs text-zinc-400">{academicLine}</p>
            )}
          </div>
        </div>

        {profile.bio && (
          <section className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">About</h2>
            <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-zinc-200">
              {profile.bio}
            </p>
          </section>
        )}

        {profile.skills.length > 0 && (
          <section className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Skills</h2>
            <ul className="mt-2.5 flex flex-wrap gap-2">
              {profile.skills.map((skill) => (
                <li
                  key={skill}
                  className="rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-200"
                >
                  {skill}
                </li>
              ))}
            </ul>
          </section>
        )}

        {profile.interests.length > 0 && (
          <section className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Interests
            </h2>
            <ul className="mt-2.5 flex flex-wrap gap-2">
              {profile.interests.map((interest) => (
                <li
                  key={interest}
                  className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-medium text-zinc-200"
                >
                  {interest}
                </li>
              ))}
            </ul>
          </section>
        )}

        {socialLinks.length > 0 && (
          <section className="mt-6 border-t border-zinc-800 pt-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Links</h2>
            <div className="mt-3 flex flex-wrap gap-2.5">
              {socialLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-blue-500/60 hover:text-white"
                >
                  {link.label} ↗
                </a>
              ))}
            </div>
          </section>
        )}
      </article>
    </main>
  );
}
