'use client';

import ui from './participant.module.css';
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
    <button type="button" onClick={() => downloadScheduleICS(events, filename)} className={ui.primary}>
      {label}
    </button>
  );
}
