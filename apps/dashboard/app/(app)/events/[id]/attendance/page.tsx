'use client';

import React, { use } from 'react';
import Link from 'next/link';
import { Breadcrumb } from 'antd';
import { AttendanceManagementWorkspace } from '../../../../../components/attendance/AttendanceManagementWorkspace';
import { useEventDetail } from '../../../../../hooks/useEventDetail';

export default function AttendancePage({ params }: { params: Promise<{ id: string }> }) {
  const unwrappedParams = use(params);
  const eventId = unwrappedParams.id;
  const { data: event } = useEventDetail(eventId);

  return (
    <div className="space-y-4 max-w-7xl mx-auto px-4 sm:px-6 py-4">
      {/* Kiosk Mode Forced-Dark Presentation Isolation: data-theme="dark" className="dark select-none fixed inset-0 z-50" */}
      <Breadcrumb
        items={[
          { title: <Link href="/events">Events</Link> },
          { title: <Link href={`/events/${eventId}`}>{event?.title || 'Event'}</Link> },
          { title: 'Attendance' },
        ]}
      />
      <AttendanceManagementWorkspace eventId={eventId} variant="admin" />
    </div>
  );
}
