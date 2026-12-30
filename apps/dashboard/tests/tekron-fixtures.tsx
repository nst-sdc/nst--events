import React from 'react';
import { render } from '@testing-library/react';
import { StaffContext, type Workspace, type DutyEvent } from '../components/tekron/staff/workspace';
export const duty: DutyEvent = {
  id: 'a',
  title: 'Robotics',
  department: 'Ops',
  venue: 'Hall A',
  start: '2027-01-29T09:00:00Z',
  end: '2027-01-29T12:00:00Z',
  registrations: 0,
  checked: 0,
  scheduled: 1,
  present: 0,
  scan: true,
  kit: false,
  undo: false,
  desk: false,
  revision: '1',
  visibility: 'PUBLISHED',
};
export const workspace: Workspace = {
  id: 'f1',
  userId: 'u1',
  roles: ['VOLUNTEER'],
  caps: { 'checkin.assigned': true },
  events: [duty],
  campuses: [],
  starts: duty.start,
  ends: duty.end,
  unread: 0,
  tasks: 1,
  tickets: 0,
  requests: 0,
  incidents: 0,
};
export function staffView(page: React.ReactNode, access: Partial<Workspace> = {}) {
  return render(
    <StaffContext.Provider value={{ ...workspace, ...access }}>{page}</StaffContext.Provider>,
  );
}
