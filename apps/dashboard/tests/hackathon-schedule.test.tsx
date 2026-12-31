import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { tekronFetch } from '../lib/tekron-fetch';
import { staffView } from './tekron-fixtures';
import Staff from '../app/(fest)/tekron/staff/hackathon/page';
import { campaign } from '../app/(fest)/tekron/hackathon/campaign';
vi.mock('../lib/tekron-fetch', () => ({ tekronFetch: vi.fn() }));
const request = vi.mocked(tekronFetch);
afterEach(() => {
  cleanup();
  request.mockReset();
  history.replaceState(null, '', '/');
});
it('saves incomplete draft schedules in IST and keeps activation gated', async () => {
  request.mockImplementation(async (path) => {
    if (path.endsWith('/hackathons'))
      return Response.json({
        editions: [{ id: 'ed', slug: campaign, name: 'Intercampus', status: 'DRAFT' }],
      });
    if (path.endsWith('/overview')) return Response.json({ campuses: [] });
    return Response.json({});
  });
  staffView(<Staff />, {
    caps: { 'hackathon.manage_edition': true, 'hackathon.view_submissions': true },
  });
  const opens = (await screen.findByLabelText('Registration opens')) as HTMLInputElement;
  expect(opens.readOnly).toBe(false);
  expect(opens.value).toBe('');
  fireEvent.change(opens, { target: { value: '2027-05-06T10:30' } });
  fireEvent.click(screen.getByText('Check setup and activate'));
  expect(request.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  fireEvent.click(screen.getByText('Save schedule'));
  await waitFor(() =>
    expect(request.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true),
  );
  const call = request.mock.calls.find(([, init]) => init?.method === 'PATCH');
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
    status: 'DRAFT',
    replaceDraftSchedule: true,
    regOpensAt: '2027-05-06T05:00:00.000Z',
    regClosesAt: null,
    r1ClosesAt: null,
  });
});

it('links a local Pune competition without inheriting another campus event or accommodation', async () => {
  request.mockImplementation(async (path) => {
    if (path.endsWith('/hackathons'))
      return Response.json({
        editions: [{ id: 'ed', slug: campaign, name: 'Intercampus', status: 'DRAFT' }],
      });
    if (path.endsWith('/overview')) return Response.json({ campuses: [] });
    return Response.json({});
  });
  staffView(<Staff />, {
    caps: { 'hackathon.manage_edition': true, 'hackathon.view_submissions': true },
  });
  const campus = await screen.findByLabelText('Registration campus');
  expect(screen.getAllByText('Needs event')).toHaveLength(4);
  expect(screen.getByRole('option', { name: 'Delhi NCR' }).getAttribute('value')).toBe('ru');
  expect((screen.getByPlaceholderText('Display Name') as HTMLInputElement).value).toBe('Delhi NCR');
  const event = screen.getByLabelText('Campus event') as HTMLSelectElement;
  fireEvent.change(event, { target: { value: 'a' } });
  fireEvent.change(campus, { target: { value: 'pune' } });
  expect(event.value).toBe('');
  const accommodation = screen.getByLabelText('Outstation accommodation') as HTMLInputElement;
  expect(accommodation.checked).toBe(false);
  fireEvent.change(event, { target: { value: 'a' } });
  fireEvent.click(screen.getByText('Save campus'));
  await screen.findByText('Linked Pune.');
  const save = request.mock.calls.find(([path]) => path.endsWith('/ed/campuses'));
  expect(JSON.parse(String(save?.[1]?.body))).toMatchObject({
    code: 'pune',
    displayName: 'Pune',
    isOutstation: false,
    eventId: 'a',
  });
  fireEvent.change(campus, { target: { value: 'hyderabad' } });
  expect(accommodation.checked).toBe(true);
});
