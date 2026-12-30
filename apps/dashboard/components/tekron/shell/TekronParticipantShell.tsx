'use client';

import { usePathname, useSelectedLayoutSegments } from 'next/navigation';
import React from 'react';
import { LandingShell } from './LandingShell';

/**
 * Strict shell boundary separating the Tekron Participant Application (`/tekron/*`)
 * from the Organiser/Staff Portal (`/tekron/staff/*`).
 * Staff routes render directly without participant navigation or footer.
 */
export function TekronParticipantShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/tekron';
  const segments = useSelectedLayoutSegments();
  const isCampaign = segments.length === 1 && segments[0] === 'hackathon';
  const isStaffRoute = pathname === '/tekron/staff' || pathname.startsWith('/tekron/staff/');

  if (isStaffRoute || isCampaign) {
    return <>{children}</>;
  }

  return <LandingShell pathname={pathname}>{children}</LandingShell>;
}
