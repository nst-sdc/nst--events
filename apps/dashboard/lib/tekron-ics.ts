/**
 * Builds and triggers download of an RFC 5545 .ics calendar invite for a Tekron event.
 */
function escapeICS(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,')
    .replaceAll('\r\n', '\\n')
    .replaceAll('\n', '\\n');
}

function formatICSDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildEventICS(event: {
  id: string;
  title: string;
  startTime: string;
  endTime?: string | null;
  locationName?: string | null;
}): string {
  const start = formatICSDate(event.startTime);
  const end = event.endTime
    ? formatICSDate(event.endTime)
    : formatICSDate(new Date(new Date(event.startTime).getTime() + 2 * 60 * 60 * 1000).toISOString());

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NST SDC//Tekron 3.0//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:tekron-${event.id}@events.nstsdc.org`,
    `DTSTAMP:${formatICSDate(new Date().toISOString())}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeICS(event.title)} — Tekron 3.0`,
    `LOCATION:${escapeICS(event.locationName || 'NST Campus, Pune')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadEventICS(event: {
  id: string;
  title: string;
  startTime: string;
  endTime?: string | null;
  locationName?: string | null;
}): void {
  const content = buildEventICS(event);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'tekron-event'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
