import s from '../../../../../components/tekron/participant.module.css';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import React from 'react';
import { ProfileAvatar } from '../../../../../components/tekron/ProfileAvatar';
import { getServerApiBase } from '../../../../../lib/api';
import { safeExternalUrl } from '../../../../../lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Tekron Participant Profile',
  robots: {
    index: false,
    follow: false,
  },
};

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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'T';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function loadPublicProfile(token: string): Promise<PublicProfile | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  try {
    const res = await fetch(`${getServerApiBase()}/v1/profiles/public/${encodeURIComponent(token)}`, {
      cache: 'no-store',
      headers: {
        'X-Client-Platform': 'web',
        'X-App-Version': '1.0.0',
      },
    });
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
    {
      label: 'Instagram',
      href: safeExternalUrl(profile.instagramUrl, true, ['instagram.com', 'www.instagram.com']),
    },
    {
      label: 'LinkedIn',
      href: safeExternalUrl(profile.linkedinUrl, true, [
        'linkedin.com',
        'www.linkedin.com',
        'in.linkedin.com',
      ]),
    },
    {
      label: 'GitHub',
      href: safeExternalUrl(profile.githubUrl, true, ['github.com', 'www.github.com']),
    },
    { label: 'Portfolio', href: safeExternalUrl(profile.portfolioUrl, false) },
  ].filter((item): item is { label: string; href: string } => Boolean(item.href));

  const academicLine = [profile.branch, profile.academicYear].filter(Boolean).join(' • ');

  return (
    <main>
      <article>
        <div className={s.identity}>
          <ProfileAvatar
            src={photo}
            alt={`${profile.fullName}'s profile photo`}
            initials={getInitials(profile.fullName)}
          />
          <div>
            <span className={s.kicker}>Tekron Participant Profile</span>
            <h1>{profile.fullName}</h1>
            {profile.college && <p className={s.sub}>{profile.college}</p>}
            {academicLine && <p className={s.sub}>{academicLine}</p>}
          </div>
        </div>
        {(profile.bio ||
          profile.skills?.length > 0 ||
          profile.interests?.length > 0 ||
          socialLinks.length > 0) && (
          <div className={s.panel}>
            {profile.bio && (
              <section className={s.article}>
                <h2>About</h2>
                <p>{profile.bio}</p>
              </section>
            )}
            {(
              [
                ['Skills', profile.skills],
                ['Interests', profile.interests],
              ] as const
            ).map(([title, items]) =>
              items?.length ? (
                <section key={title} className={s.article}>
                  <h2>{title}</h2>
                  <ul className={s.chips}>
                    {items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </section>
              ) : null,
            )}
            {socialLinks.length > 0 && (
              <section className={s.article}>
                <h2>Links</h2>
                <div className={s.actions}>
                  {socialLinks.map((link) => (
                    <a
                      key={link.label}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className={s.secondary}
                    >
                      {link.label} ↗
                    </a>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </article>
    </main>
  );
}
