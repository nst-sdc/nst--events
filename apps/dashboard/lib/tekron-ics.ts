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

export interface TekronICSEvent {
  id: string;
  title: string;
  startTime: string;
  endTime?: string | null;
  locationName?: string | null;
}

function buildVEvent(event: TekronICSEvent, stamp: string): string | null {
  const start = formatICSDate(event.startTime);
  if (!start) return null;
  const startMs = Date.parse(event.startTime);
  const end = event.endTime
    ? formatICSDate(event.endTime)
    : formatICSDate(new Date(startMs + 2 * 60 * 60 * 1000).toISOString());
  if (!end) return null;

  return [
    'BEGIN:VEVENT',
    `UID:tekron-${event.id}@events.nstsdc.org`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeICS(event.title)} — Tekron 3.0`,
    `LOCATION:${escapeICS(event.locationName || 'NST Campus, Pune')}`,
    'END:VEVENT',
  ].join('\r\n');
}

export function buildEventICS(event: TekronICSEvent): string {
  const vevent = buildVEvent(event, formatICSDate(new Date().toISOString()));
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NST SDC//Tekron 3.0//EN',
    'CALSCALE:GREGORIAN',
    ...(vevent ? [vevent] : []),
    'END:VCALENDAR',
  ].join('\r\n');
}

export function buildScheduleICS(events: TekronICSEvent[]): string {
  const stamp = formatICSDate(new Date().toISOString());
  const vevents = events
    .map((ev) => buildVEvent(ev, stamp))
    .filter((v): v is string => Boolean(v));
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NST SDC//Tekron 3.0//EN',
    'CALSCALE:GREGORIAN',
    ...vevents,
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadEventICS(event: TekronICSEvent): void {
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

export function downloadScheduleICS(events: TekronICSEvent[], filename = 'tekron-schedule.ics'): void {
  const content = buildScheduleICS(events);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface ScheduleConflictMap {
  [id: string]: string[];
}

export function findScheduleConflicts(events: TekronICSEvent[]): ScheduleConflictMap {
  const parsed = events
    .map((e) => {
      const start = Date.parse(e.startTime);
      const end = e.endTime ? Date.parse(e.endTime) : start + 2 * 60 * 60 * 1000;
      return { id: e.id, title: e.title, start, end };
    })
    .filter((e) => Number.isFinite(e.start) && Number.isFinite(e.end) && e.end > e.start);

  const conflicts: ScheduleConflictMap = {};
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      const a = parsed[i];
      const b = parsed[j];
      if (a.start < b.end && a.end > b.start) {
        (conflicts[a.id] ??= []).push(b.title);
        (conflicts[b.id] ??= []).push(a.title);
      }
    }
  }
  return conflicts;
}
