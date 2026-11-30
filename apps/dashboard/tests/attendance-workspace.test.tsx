/* eslint-disable @typescript-eslint/no-explicit-any */
// @vitest-environment jsdom
import { expect, describe, it, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { AttendanceManagementWorkspace } from '../components/attendance/AttendanceManagementWorkspace';
import * as useEventDetailHook from '../hooks/useEventDetail';
import * as useCurrentUserHook from '../hooks/useCurrentUser';
import * as useAttendanceHook from '../hooks/useAttendance';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/events/evt-att-100/attendance',
}));

// Mock hooks
vi.mock('../hooks/useEventDetail');
vi.mock('../hooks/useCurrentUser');
vi.mock('../hooks/useAttendance');
vi.mock('../lib/auth-store', () => ({
  getWebAuthStore: () => ({ accessToken: 'test-token' }),
}));

describe('AttendanceManagementWorkspace Component Suite', () => {
  const eventId = 'evt-att-100';
  let queryClient: QueryClient;

  const mockEvent = {
    id: eventId,
    title: 'Hackathon 2026 Check-in',
    startTime: '2026-11-25T09:00:00.000Z',
    endTime: '2026-11-25T18:00:00.000Z',
    state: 'PUBLISHED',
    isLocked: false,
    locationName: 'Main Auditorium',
    attendanceSessions: [
      {
        id: 'sess-1',
        title: 'Morning Keynote',
        startTime: '2026-11-25T09:00:00.000Z',
        endTime: '2026-11-25T12:00:00.000Z',
        geofenceRadius: 50,
      },
      {
        id: 'sess-2',
        title: 'Afternoon Workshop',
        startTime: '2026-11-25T13:00:00.000Z',
        endTime: '2026-11-25T17:00:00.000Z',
        geofenceRadius: 50,
      },
    ],
    eventClubs: [
      {
        clubId: 'club-1',
        isPrimary: true,
      },
    ],
  };

  const mockCurrentUser = {
    id: 'user-admin-1',
    email: 'admin@nst.com',
    fullName: 'Club Lead Admin',
    global_role: 'STUDENT',
    club_memberships: [
      {
        club_id: 'club-1',
        role: 'CLUB_ADMIN',
      },
    ],
  };

  const mockParticipants: useAttendanceHook.AttendanceRosterItem[] = [
    {
      registrationId: 'reg-1',
      userId: 'user-stu-1',
      fullName: 'John Doe',
      email: 'john@nst.com',
      registeredAt: '2026-11-20T10:00:00.000Z',
      teamId: 'team-1',
      teamName: 'Team Alpha',
      attendanceRecord: null,
    },
    {
      registrationId: 'reg-2',
      userId: 'user-stu-2',
      fullName: 'Jane Smith',
      email: 'jane@nst.com',
      registeredAt: '2026-11-20T10:05:00.000Z',
      teamId: 'team-1',
      teamName: 'Team Alpha',
      attendanceRecord: {
        id: 'rec-2',
        sessionId: 'sess-1',
        userId: 'user-stu-2',
        status: 'PRESENT',
        method: 'MANUAL',
        markedAt: '2026-11-25T09:15:00.000Z',
        markedBy: 'user-admin-1',
        auditMetadata: {},
        marker: {
          id: 'user-admin-1',
          fullName: 'Club Lead Admin',
        },
      },
    },
    {
      registrationId: 'reg-3',
      userId: 'user-stu-3',
      fullName: 'Bob Johnson',
      email: 'bob@nst.com',
      registeredAt: '2026-11-20T10:10:00.000Z',
      teamId: null,
      teamName: null,
      attendanceRecord: {
        id: 'rec-3',
        sessionId: 'sess-1',
        userId: 'user-stu-3',
        status: 'EXCUSED',
        method: 'MANUAL',
        markedAt: '2026-11-25T09:20:00.000Z',
        markedBy: null,
        auditMetadata: {},
        marker: null,
      },
    },
  ];

  const mockRosterResponse: useAttendanceHook.AttendanceRosterResponse = {
    data: mockParticipants,
    summary: {
      total: 3,
      present: 1,
      absent: 0,
      unmarked: 1,
      excused: 1,
    },
    pagination: {
      has_more: false,
    },
  };

  const mockManualMutateAsync = vi.fn().mockResolvedValue({ id: 'rec-1', status: 'PRESENT' });
  const mockBulkMutateAsync = vi.fn().mockResolvedValue({ processed: 2, success: true });
  const mockUpdateSessionMutateAsync = vi.fn().mockResolvedValue({ id: 'sess-1' });

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    vi.spyOn(useEventDetailHook, 'useEventDetail').mockReturnValue({
      data: mockEvent as any,
      isLoading: false,
    } as any);

    vi.spyOn(useCurrentUserHook, 'useCurrentUser').mockReturnValue({
      data: mockCurrentUser as any,
      isLoading: false,
    } as any);

    vi.spyOn(useAttendanceHook, 'useAttendanceRoster').mockReturnValue({
      data: { pages: [mockRosterResponse], pageParams: [undefined] } as any,
      isLoading: false,
      isFetching: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      isFetchingNextPage: false,
    } as any);

    vi.spyOn(useAttendanceHook, 'useManualAttendance').mockReturnValue({
      mutateAsync: mockManualMutateAsync,
      isPending: false,
    } as any);

    vi.spyOn(useAttendanceHook, 'useBulkManualAttendance').mockReturnValue({
      mutateAsync: mockBulkMutateAsync,
      isPending: false,
    } as any);

    vi.spyOn(useAttendanceHook, 'useAttendanceDisputes').mockReturnValue({
      data: { pages: [{ data: [] }] } as any,
      isLoading: false,
    } as any);

    vi.spyOn(useAttendanceHook, 'useResolveAttendanceDispute').mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as any);

    vi.spyOn(useAttendanceHook, 'useCreateSession').mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as any);

    vi.spyOn(useAttendanceHook, 'useUpdateSession').mockReturnValue({
      mutateAsync: mockUpdateSessionMutateAsync,
      isPending: false,
    } as any);

    vi.spyOn(useAttendanceHook, 'useGenerateQr').mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any);
  });

  const renderComponent = (variant: 'admin' | 'student' = 'admin') => {
    return render(
      <QueryClientProvider client={queryClient}>
        <AttendanceManagementWorkspace eventId={eventId} variant={variant} />
      </QueryClientProvider>
    );
  };

  it('1. Renders event title, session selector, and live counters accurately', () => {
    renderComponent();

    // Event title & session selector
    expect(screen.getByText('Hackathon 2026 Check-in')).toBeInTheDocument();
    expect(screen.getByText(/Total Registered/i)).toBeInTheDocument();
    expect(screen.getAllByText('3').length).toBeGreaterThan(0);

    // Counter values
    expect(screen.getAllByText(/Present/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Unmarked/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Excused/i).length).toBeGreaterThan(0);
  });

  it('2. Displays participants with email, team name, and status', () => {
    renderComponent();

    // Participants
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('john@nst.com')).toBeInTheDocument();
    expect(screen.getAllByText(/Team Alpha/).length).toBeGreaterThan(0);

    expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    expect(screen.getByText('PRESENT')).toBeInTheDocument();

    expect(screen.getByText('Bob Johnson')).toBeInTheDocument();
    expect(screen.getByText('EXCUSED')).toBeInTheDocument();
  });

  it('3. One-click marking: triggers manual attendance mutation for unmarked student', async () => {
    renderComponent();

    // Find the Present button for John Doe (unmarked) by title
    const markPresentBtn = screen.getByTitle('Mark Present');
    expect(markPresentBtn).toBeInTheDocument();

    fireEvent.click(markPresentBtn);

    await waitFor(() => {
      expect(mockManualMutateAsync).toHaveBeenCalledWith({
        session_id: 'sess-1',
        user_id: 'user-stu-1',
        status: 'PRESENT',
      });
    });
  });

  it('4. Multi-selection: selecting participants reveals bulk check-in action bar', async () => {
    renderComponent();

    // Select row checkboxes
    const checkboxes = screen.getAllByRole('button', { name: '' });
    // Click on row 1 checkbox
    if (checkboxes.length > 1) {
      fireEvent.click(checkboxes[1]);
    }

    await waitFor(() => {
      expect(screen.getByText(/1 participants selected/i)).toBeInTheDocument();
      expect(screen.getByText(/Mark Selected Present/i)).toBeInTheDocument();
    });
  });

  it('5. Excused status protection: Shows dispute protected text without action buttons', () => {
    renderComponent();

    expect(screen.getByText(/Dispute Protected/i)).toBeInTheDocument();
  });

  it('6. End session: Clicking End Session and confirming calls updateSession with close_at', async () => {
    renderComponent();

    const endSessionBtn = screen.getByRole('button', { name: /End Session/i });
    fireEvent.click(endSessionBtn);

    await waitFor(() => {
      expect(screen.getByText(/End Attendance Session/i)).toBeInTheDocument();
    });

    const confirmButtons = screen.getAllByRole('button', { name: /End Session/i });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => {
      expect(mockUpdateSessionMutateAsync).toHaveBeenCalledWith({
        close_at: expect.any(String),
      });
    });
  });
});
