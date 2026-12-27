import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TekronStaffAuditPage from '../app/(fest)/tekron/staff/audit/page';
import TekronSupportPage from '../app/(fest)/tekron/support/page';

const mockFetch = vi.fn();

vi.mock('@/lib/tekron-fetch', () => ({
  tekronFetch: (...args: unknown[]) => mockFetch(...args),
}));

vi.mock('../lib/tekron-fetch', () => ({
  tekronFetch: (...args: unknown[]) => mockFetch(...args),
}));

describe('Tekron Batch 2 support & audit pages', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('submits participant support ticket and shows tracking token', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'tk-1', accessToken: 'tok_abc123' }), { status: 201 }),
    );
    render(<TekronSupportPage />);

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'student@nst.edu' } });
    fireEvent.change(screen.getByPlaceholderText('Brief summary'), { target: { value: 'Team code issue' } });
    fireEvent.change(screen.getByPlaceholderText(/Describe the issue/i), { target: { value: 'Cannot join my friend team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Ticket' }));

    await waitFor(() => {
      expect(screen.getByText('Ticket submitted!')).toBeTruthy();
      expect(screen.getByText('tok_abc123')).toBeTruthy();
    });
  });

  it('loads ticket conversation history and sends participant reply', async () => {
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/v1/support/tickets/tok_abc123' && !init?.method) {
        return new Response(
          JSON.stringify({
            id: 'tk-1',
            subject: 'Team code issue',
            category: 'TEAMS',
            status: 'OPEN',
            body: 'Cannot join my friend team',
            messages: [
              {
                id: 'm-1',
                senderType: 'STAFF',
                senderLabel: 'Alice Staff',
                body: 'Which code did you enter?',
                createdAt: '2027-01-20T10:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === '/v1/support/tickets/tok_abc123/messages' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 'm-2',
            senderType: 'PARTICIPANT',
            senderLabel: 'Participant',
            body: 'I entered TUDKQB',
            createdAt: '2027-01-20T10:05:00Z',
          }),
          { status: 201 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    render(<TekronSupportPage />);
    fireEvent.change(screen.getByLabelText('Tracking token'), { target: { value: 'tok_abc123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check Status' }));

    await waitFor(() => {
      expect(screen.getByText('Which code did you enter?')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Reply message'), { target: { value: 'I entered TUDKQB' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send Reply' }));

    await waitFor(() => {
      expect(screen.getByText('I entered TUDKQB')).toBeTruthy();
      expect(screen.getByText('Reply sent.')).toBeTruthy();
    });
  });

  it('renders and filters scoped staff audit logs', async () => {
    mockFetch.mockResolvedValueOnce(Response.json({ fest: { id: 'f1' } }));
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          auditLogs: [
            { id: 1, action: 'CMS_SPONSOR_UPDATE', entityType: 'FEST_CMS', entityId: 'sp-1', createdAt: '2027-01-20T10:00:00Z' },
            { id: 2, action: 'REFUND_FAILED', entityType: 'TEKRON_PAYMENT', entityId: 'pay-9', createdAt: '2027-01-20T11:00:00Z' },
          ],
        }),
        { status: 200 },
      ),
    );
    render(<TekronStaffAuditPage />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/v1/staff/audit-logs?festId=f1');
      expect(screen.getByText('CMS_SPONSOR_UPDATE')).toBeTruthy();
      expect(screen.getByText('REFUND_FAILED')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Filter audit logs'), { target: { value: 'refund' } });
    expect(screen.queryByText('CMS_SPONSOR_UPDATE')).toBeNull();
    expect(screen.getByText('REFUND_FAILED')).toBeTruthy();
  });
});

