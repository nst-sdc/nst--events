import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TekronEventCatalog, type FestEventCard } from '../components/tekron/TekronEventCatalog';
import { RegisterPanel } from '../components/tekron/RegisterPanel';

vi.mock('next/link', () => ({
  default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const sampleEvents: FestEventCard[] = [
  {
    id: '1',
    slug: 'algo-arena',
    title: 'Algo Arena',
    description: 'Competitive programming sprint',
    location_name: 'Hall A',
    registration_type: 'INDIVIDUAL',
    is_paid: false,
    price_paise: 0,
  },
  {
    id: '2',
    slug: 'code-storm',
    title: 'CodeStorm Hackathon',
    description: '24-hour team buildathon',
    location_name: 'Main Auditorium',
    registration_type: 'TEAM',
    is_paid: true,
    price_paise: 25000,
  },
];

describe('TekronEventCatalog (guest-first discovery)', () => {
  it('renders all events and filters by search, format, and fee', () => {
    render(<TekronEventCatalog events={sampleEvents} />);
    expect(screen.getByText('Algo Arena')).toBeTruthy();
    expect(screen.getByText('CodeStorm Hackathon')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Team' }));
    expect(screen.queryByText('Algo Arena')).toBeNull();
    expect(screen.getByText('CodeStorm Hackathon')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Free' }));
    expect(screen.getByText(/No events match/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reset Filters' }));
    expect(screen.getByText('Algo Arena')).toBeTruthy();
    expect(screen.getByText('CodeStorm Hackathon')).toBeTruthy();

    fireEvent.change(screen.getByRole('searchbox', { name: /Search Tekron events/i }), {
      target: { value: 'sprint' },
    });
    expect(screen.getByText('Algo Arena')).toBeTruthy();
    expect(screen.queryByText('CodeStorm Hackathon')).toBeNull();
  });

  it('blocks registration button when registration_state is CLOSED', () => {
    render(
      <RegisterPanel
        event={{
          id: 'ev-closed',
          title: 'Closed Event',
          slug: 'closed-event',
          start_time: '2027-01-29T09:00:00Z',
          end_time: '2027-01-29T12:00:00Z',
          is_paid: false,
          price_paise: 0,
          registration_count: 10,
          registration_state: 'CLOSED',
          registration_type: 'INDIVIDUAL',
        }}
      />
    );
    expect(screen.getByText(/Registration is currently/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Register Now/i })).toBeNull();
  });
});
