import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TekronHubPage from '../app/(fest)/tekron/page';
import { EraHero } from '../components/tekron/EraHero';
import { TekronEventCatalog } from '../components/tekron/TekronEventCatalog';

const events = ['One', 'Two'].map((title, i) => ({
  id: String(i),
  title,
  slug: title.toLowerCase(),
  registration_type: 'TEAM',
  is_paid: false,
  price_paise: 0,
  start_time: `2027-03-1${i}T19:00:00Z`,
}));

describe('Tekron landing', () => {
  it('keeps search and IST day filters when switching eras by keyboard or click', () => {
    render(
      <>
        <EraHero name="Tekron 3.0" dates="11–12 Mar 2027" venue="Pune" />
        <TekronEventCatalog events={events} />
      </>,
    );
    const buttons = ['Arabian Nights', 'Retro Theme', 'The Future Era'].map((name) =>
      screen.getByRole('button', { name }),
    );
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '11 Mar 2027' } });
    expect(screen.queryByText('Two')).toBeNull();
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'one' } });
    fireEvent.click(buttons[1]);
    expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(buttons[1], { key: '3' });
    expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true')).toEqual([buttons[2]]);
    expect(document.activeElement).toBe(buttons[2]);
    expect((input as HTMLInputElement).value).toBe('one');
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('11 Mar 2027');
    expect(screen.getByText('One').closest('a')?.getAttribute('href')).toBe('/tekron/one');
    expect(screen.getByRole('link', { name: /explore events/i }).getAttribute('href')).toBe(
      '#events',
    );
    expect(screen.getByRole('link', { name: /view schedule/i }).getAttribute('href')).toBe(
      '/tekron/schedule',
    );
  });
  it('keeps the lineup available when standings fail', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/people')) throw new Error('Unavailable');
      return Response.json(String(url).endsWith('/events') ? { events } : {});
    });
    try {
      render(await TekronHubPage());
      expect(screen.getByText('Two')).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Tekron 3.0' })).toBeTruthy();
    } finally {
      fetchMock.mockRestore();
    }
  });
});

it('wraps the era controls and requests only the selected full scene', () => {
  localStorage.setItem('tekron:era', 'arabian-nights');
  const { container } = render(<EraHero name="Tekron 3.0" dates={null} venue="Pune" />);
  expect(container.querySelectorAll('picture')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Previous era' }));
  expect(container.querySelector('picture img')?.getAttribute('src')).toContain('future-era.webp');
  fireEvent.click(screen.getByRole('button', { name: 'Next era' }));
  expect(container.querySelector('picture source')?.getAttribute('srcset')).toContain(
    'arabian-nights-compact.webp',
  );
  fireEvent.keyDown(screen.getByRole('button', { name: 'Arabian Nights' }), { key: 'ArrowRight' });
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Retro Theme' }));
});
