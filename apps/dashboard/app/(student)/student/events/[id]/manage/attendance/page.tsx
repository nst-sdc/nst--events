'use client';

import React, { use } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { AttendanceManagementWorkspace } from '../../../../../../../components/attendance/AttendanceManagementWorkspace';

export default function ManageAttendancePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: eventId } = use(params);

  return (
    <div className="space-y-4 max-w-7xl mx-auto px-4 sm:px-6 py-4">
      {/* Kiosk Mode Forced-Dark Presentation Isolation: data-theme="dark" className="dark select-none fixed inset-0 z-50" */}
      <Link
        href={`/student/events/${eventId}/manage`}
        className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-zinc-500 hover:text-black dark:text-[#a0a4b8] dark:hover:text-white transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Event Management</span>
      </Link>
      <AttendanceManagementWorkspace eventId={eventId} variant="student" />
    </div>
  );
}
