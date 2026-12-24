'use client';

import React from 'react';
import { downloadScheduleICS, type TekronICSEvent } from '../../lib/tekron-ics';

export function ScheduleExportButton({
  events,
  label = 'Export Full Schedule (.ics)',
  filename = 'tekron-schedule.ics',
}: {
  events: TekronICSEvent[];
  label?: string;
  filename?: string;
}) {
  if (events.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => downloadScheduleICS(events, filename)}
      className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-zinc-800"
    >
      {label}
    </button>
  );
}

