import { tekronFetch } from './tekron-fetch';

// sqlc encodes the nullable visibility enum as a wrapper on the staff list.
// Other deployments and older responses may already provide a string.
export type StaffVisibility = string | { valid: boolean; TekronEventVisibility: string } | null;

export function staffVisibility(value?: StaffVisibility): string {
  const visibility = typeof value === 'string' ? value : value?.valid && value.TekronEventVisibility;
  return visibility || 'HIDDEN';
}

export async function tekronFestId(): Promise<string> {
  const res = await tekronFetch('/v1/fests/tekron');
  const id = res.ok ? (await res.json())?.fest?.id : null;
  if (typeof id !== 'string' || !id) throw new Error('Tekron festival unavailable');
  return id;
}
