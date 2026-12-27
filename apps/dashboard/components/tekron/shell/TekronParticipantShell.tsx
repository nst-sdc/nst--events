'use client';

import { usePathname } from 'next/navigation';
import React from 'react';
import { TekronFooter } from './TekronFooter';
import { TekronNavbar } from './TekronNavbar';

/**
 * Strict shell boundary separating the Tekron Participant Application (`/tekron/*`)
 * from the Organiser/Staff Portal (`/tekron/staff/*`).
 * Staff routes render directly without participant navigation or footer.
 */
export function TekronParticipantShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/tekron';
  const isStaffRoute = pathname === '/tekron/staff' || pathname.startsWith('/tekron/staff/');

  if (isStaffRoute) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--tekron-canvas)] text-[var(--tekron-text-primary)] antialiased">
      <TekronNavbar />
      <div className="flex-1">{children}</div>
      <TekronFooter />
    </div>
  );
}
