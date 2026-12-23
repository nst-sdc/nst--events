// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TekronStaffEventsPage from '../app/(fest)/tekron/staff/events/page';
import { createBlankEvent, EventEditor } from '../components/tekron/EventEditor';
import { FestCMSManager } from '../components/tekron/FestCMSManager';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('Tekron Event Management & Editor', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a draft event with INR-to-paise pricing conversion', async () => {
    let postedBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          postedBody = JSON.parse(String(init.body));
          return new Response(
            JSON.stringify({ id: 'ev-new', slug: 'ai-sprint', fest_visibility: 'HIDDEN', version: 1 }),
            { status: 201 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    const onSaved = vi.fn();
    render(
      <EventEditor
        initialEvent={createBlankEvent('fest-1', 'dept-1')}
        departments={[{ id: 'dept-1', name: 'Technical', slug: 'technical' }]}
        onSaved={onSaved}
        onCancel={vi.fn()}
      />
    );

    fireEvent.change(screen.getByPlaceholderText('e.g. Tekron Hackathon'), {
      target: { value: 'AI Sprint' },
    });

    // Switch to Pricing tab and enable paid event ₹250
    fireEvent.click(screen.getByText('5. Pricing'));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByDisplayValue('0'), { target: { value: '250' } });

    fireEvent.click(screen.getByText('Save Draft'));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledWith('ev-new');
      expect(postedBody?.slug).toBe('ai-sprint');
      expect(postedBody?.isPaid).toBe(true);
      expect(postedBody?.pricePaise).toBe(25000);
    });
  });

  it('lists events on /tekron/staff/events and filters by search', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/users/me')) return new Response('{}', { status: 401 });
        if (url.endsWith('/v1/fests/tekron')) {
          return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
        }
        if (url.includes('/v1/staff/events?')) {
          return new Response(
            JSON.stringify({
              events: [
                {
                  id: 'ev-1',
                  title: 'CodeClash',
                  slug: 'codeclash',
                  department_id: 'dept-1',
                  fest_visibility: 'PUBLISHED',
                  registration_state: 'OPEN',
                  registration_type: 'INDIVIDUAL',
                  is_paid: false,
                  price_paise: 0,
                  max_capacity: 50,
                  registration_count: 12,
                  start_time: '2027-01-29T09:00:00Z',
                },
                {
                  id: 'ev-2',
                  title: 'RoboSoccer',
                  slug: 'robosoccer',
                  department_id: 'dept-1',
                  fest_visibility: 'HIDDEN',
                  registration_state: 'OPEN',
                  registration_type: 'TEAM',
                  is_paid: true,
                  price_paise: 30000,
                  max_capacity: 20,
                  registration_count: 0,
                  start_time: '2027-01-30T09:00:00Z',
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes('/v1/staff/departments')) {
          return new Response(
            JSON.stringify({ departments: [{ id: 'dept-1', name: 'Technical', slug: 'technical' }] }),
            { status: 200 }
          );
        }
        if (url.includes('/v1/staff/fests/tekron/cms')) {
          return new Response(JSON.stringify({ sponsors: [], schedule: [], faqs: [] }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<TekronStaffEventsPage />);

    await waitFor(() => {
      expect(screen.getByText('CodeClash')).toBeTruthy();
      expect(screen.getByText('RoboSoccer')).toBeTruthy();
    });

    expect(screen.queryByRole('button', { name: /Create Event/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'View details' })).toHaveLength(2);
    fireEvent.change(screen.getByPlaceholderText('Search events…'), {
      target: { value: 'Robo' },
    });
    expect(screen.queryByText('CodeClash')).toBeNull();
    expect(screen.getByText('RoboSoccer')).toBeTruthy();
  });

  it('supports editing sponsors and confirming deletion in FestCMSManager', async () => {
    let sponsors = [
      {
        id: 'sp-1',
        name: 'Acme',
        logoUrl: 'https://example.com/a.png',
        link: 'https://acme.test',
        tier: 'Gold',
        sortOrder: 1,
        visible: true,
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/cms')) {
          return new Response(JSON.stringify({ sponsors, schedule: [], faqs: [] }), { status: 200 });
        }
        if (url.endsWith('/v1/staff/sponsors/sp-1') && init?.method === 'PATCH') {
          const b = JSON.parse(String(init.body));
          sponsors = [{ ...sponsors[0], ...b }];
          return new Response(JSON.stringify({ updated: true }), { status: 200 });
        }
        if (url.endsWith('/v1/staff/sponsors/sp-1') && init?.method === 'DELETE') {
          sponsors = [];
          return new Response(JSON.stringify({ deleted: true }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<FestCMSManager festSlug="tekron" />);
    await waitFor(() => expect(screen.getByText('Acme')).toBeTruthy());

    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(screen.getByPlaceholderText('Sponsor Name'), { target: { value: 'Acme Updated' } });
    fireEvent.click(screen.getByText('Save Sponsor'));

    await waitFor(() => expect(screen.getByText('Acme Updated')).toBeTruthy());

    fireEvent.click(screen.getByText('Remove'));
    fireEvent.click(screen.getByText('Confirm Remove'));

    await waitFor(() => expect(screen.queryByText('Acme Updated')).toBeNull());
  });
});
