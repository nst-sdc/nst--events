import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TekronHubPage from '../app/(fest)/tekron/page';
import TekronSchedulePage from '../app/(fest)/tekron/schedule/page';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Tekron Batch 1 public discovery & schedule pages', () => {
  it('derives date range from published events, removes hardcoded dates, and renders safe sponsor logo/links', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/v1/fests/tekron')) {
        return new Response(
          JSON.stringify({
            fest: { name: 'Tekron Test', venue: 'Pune Campus' },
            schedule: [],
            sponsors: [
              {
                id: 'sp-1',
                name: 'Acme Cloud',
                tier: 'Title',
                logo_url: 'https://cdn.example.com/acme.png',
                link: 'https://acme.example.com',
              },
              {
                id: 'sp-2',
                name: 'Unsafe Co',
                tier: 'Partner',
                logo_url: 'javascript:alert(1)',
                link: 'javascript:alert(2)',
              },
            ],
            faqs: [],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/v1/fests/tekron/events')) {
        return new Response(
          JSON.stringify({
            events: [
              {
                id: 'ev-1',
                title: 'Hackathon',
                slug: 'hackathon',
                start_time: '2027-03-10T04:30:00Z',
                end_time: '2027-03-12T10:30:00Z',
                is_paid: false,
                price_paise: 0,
                registration_count: 0,
                registration_state: 'OPEN',
                registration_type: 'TEAM',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ people: [] }), { status: 200 });
    });

    const el = await TekronHubPage();
    render(el);

    expect(screen.queryByText(/29–31 Jan 2027/)).toBeNull();
    expect(screen.getByText(/10–12 Mar 2027/)).toBeTruthy();

    const logo = screen.getByRole('img', { name: 'Acme Cloud' }) as HTMLImageElement;
    expect(logo.getAttribute('src')).toBe('https://cdn.example.com/acme.png');
    const link = logo.closest('a');
    expect(link?.getAttribute('href')).toBe('https://acme.example.com/');

    // Unsafe javascript: URLs are stripped and never rendered as links or images.
    expect(screen.queryByRole('img', { name: 'Unsafe Co' })).toBeNull();
    expect(screen.getByText('Unsafe Co').closest('a')).toBeNull();
  });

  it('links public schedule entries to event detail pages and exposes full schedule ICS export', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/v1/fests/tekron')) {
        return new Response(
          JSON.stringify({
            schedule: [
              {
                id: 'sch-1',
                title: 'RoboWars Finals',
                starts_at: '2027-03-11T05:30:00Z',
                ends_at: '2027-03-11T07:30:00Z',
                venue: 'Main Arena',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          events: [{ id: 'ev-rw', title: 'RoboWars Finals', slug: 'robowars-finals' }],
        }),
        { status: 200 },
      );
    });

    const el = await TekronSchedulePage();
    render(el);

    const link = screen.getByRole('link', { name: 'RoboWars Finals' });
    expect(link.getAttribute('href')).toBe('/tekron/robowars-finals');
    expect(screen.getByRole('button', { name: 'Export Full Schedule (.ics)' })).toBeTruthy();
  });
});

