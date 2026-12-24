import type { Metadata } from 'next';
import React from 'react';
import { TekronParticipantShell } from '../../../components/tekron/shell/TekronParticipantShell';

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://events.nstsdc.org';
const tekronUrl = `${siteUrl.replace(/\/$/, '')}/tekron`;
const title = 'Tekron 3.0 — Newton School of Technology | NST Events';
const description =
  'Explore competitions, hackathons, and hands-on workshops at Tekron 3.0 by Newton School of Technology (NST SDC) at ADYPU Pune. Browse events freely and register with Google.';

export const metadata: Metadata = {
  title: {
    default: title,
    template: '%s | Tekron 3.0 — NST Events',
  },
  description,
  openGraph: {
    type: 'website',
    siteName: 'NST Events',
    title,
    description,
    url: tekronUrl,
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
  },
};

export default function TekronLayout({ children }: { children: React.ReactNode }) {
  return <TekronParticipantShell>{children}</TekronParticipantShell>;
}
