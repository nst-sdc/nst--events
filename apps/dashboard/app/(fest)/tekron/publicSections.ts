import type { FestEventCard } from '../../../components/tekron/TekronEventCatalog';

interface LeaderboardPerson {
  user_id: string;
  full_name: string;
  organisation_name: string;
  total_points: number;
}

interface ScheduleItem {
  id: string;
  title: string;
  startsAt?: string;
  endsAt?: string;
  starts_at: string;
  ends_at: string;
  venue?: string | null;
  event_id?: string | null;
  eventId?: string | null;
  event_slug?: string | null;
  eventSlug?: string | null;
}

interface SponsorItem {
  id: string;
  name: string;
  logo_url: string;
  link?: string | null;
  tier: string;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export type PublicSections = {
  '': {
    fest?: { name?: string; venue?: string };
    schedule?: ScheduleItem[];
    sponsors?: SponsorItem[];
    faqs?: FaqItem[];
  };
  '/events': { events: FestEventCard[] };
  '/leaderboard/people': { people: LeaderboardPerson[] };
};

export const publicPath = '/v1/fests/tekron';
export const publicHeaders = { 'X-App-Version': '1.0.0', 'X-Client-Platform': 'web' };

// An empty array is a published response. A missing array is a failed request.
export async function readPublicSection<K extends keyof PublicSections>(
  path: K,
  response: Response,
): Promise<PublicSections[K]> {
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const body = await response.json();
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid response');
  if (
    path === '/events' &&
    (!Array.isArray(body.events) ||
      !body.events.every(
        (event: FestEventCard | null) =>
          event && typeof event.title === 'string' && typeof event.id === 'string',
      ))
  ) {
    throw new Error('Invalid lineup');
  }
  if (path === '/leaderboard/people' && !Array.isArray(body.people))
    throw new Error('Invalid leaderboard');
  if (path === '') {
    if (!body.fest && !Array.isArray(body.schedule)) throw new Error('Invalid festival');
    for (const key of ['schedule', 'sponsors', 'faqs']) {
      if (body[key] != null && !Array.isArray(body[key]))
        throw new Error('Invalid festival section');
    }
  }
  return body;
}
