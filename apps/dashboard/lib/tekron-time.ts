// The 2027 fest uses India Standard Time throughout. datetime-local carries
// no zone, so neither direction may use the browser's local date fields.
export function toLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  return new Date(time + 330 * 60_000).toISOString().slice(0, 16);
}

export function toISOOrNull(wall: string): string | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(wall)) return null;
  const time = Date.parse(wall + ':00+05:30');
  if (!Number.isFinite(time)) return null;
  const iso = new Date(time).toISOString();
  return toLocalInput(iso) === wall ? iso : null;
}
