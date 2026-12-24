// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OnboardingModal } from '../components/tekron/OnboardingModal';
import { getWebAuthStore } from '../lib/auth-store';

describe('Tekron OnboardingModal (Feature 4)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    getWebAuthStore().setAccessToken('owner-token');
  });

  it('prefills Google name, allows editing, requires terms, and completes with optional fields empty', async () => {
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/users/me')) {
          return new Response(JSON.stringify({ fullName: 'Google Alice' }), { status: 200 });
        }
        if (url.endsWith('/v1/me/profile') && (!init?.method || init.method === 'GET')) {
          return new Response(
            JSON.stringify({ completed: false, currentTermsVersion: 1, profile: { full_name: '' } }),
            { status: 200 }
          );
        }
        if (url.endsWith('/v1/me/profile') && init?.method === 'PATCH') {
          sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return new Response(JSON.stringify({ public_token: '0123456789abcdef0123456789abcdef' }), {
            status: 200,
          });
        }
        return new Response('{}', { status: 404 });
      })
    );
    const onComplete = vi.fn();

    render(<OnboardingModal open mode="profile" onClose={vi.fn()} onComplete={onComplete} />);

    const nameInput = (await screen.findByLabelText('Full Name')) as HTMLInputElement;
    expect(nameInput.value).toBe('Google Alice');
    fireEvent.change(nameInput, { target: { value: 'Alice Custom' } });

    // Optional fields are not required.
    expect((screen.getByLabelText(/Phone Number \(Optional\)/i) as HTMLInputElement).required).toBe(false);
    expect((screen.getByLabelText(/College \/ Organisation \(Optional\)/i) as HTMLInputElement).required).toBe(false);
    expect((screen.getByLabelText(/Year \/ Role \(Optional\)/i) as HTMLInputElement).required).toBe(false);

    // Terms acceptance is mandatory.
    fireEvent.click(screen.getByRole('button', { name: 'Save & Continue' }));
    expect(await screen.findByText(/Please accept the Tekron 3.0 Terms/i)).toBeTruthy();
    expect(onComplete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save & Continue' }));

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(sentBody).toEqual({
      fullName: 'Alice Custom',
      phone: '',
      organisationId: null,
      organisationName: '',
      yearOrRole: null,
      acceptTerms: true,
    });
  });

  it('sends explicit acceptTerms and current version in terms-only mode', async () => {
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/users/me')) {
          return new Response(JSON.stringify({ fullName: 'Alice Custom' }), { status: 200 });
        }
        if (url.endsWith('/v1/me/profile')) {
          return new Response(
            JSON.stringify({ completed: true, currentTermsVersion: 1, profile: { terms_version: 0 } }),
            { status: 200 }
          );
        }
        if (url.endsWith('/v1/me/terms') && init?.method === 'POST') {
          sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return new Response(JSON.stringify({ termsVersion: 1 }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );
    const onComplete = vi.fn();

    render(<OnboardingModal open mode="terms" onClose={vi.fn()} onComplete={onComplete} />);
    await screen.findByRole('button', { name: 'Accept Terms' });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Accept Terms' }));

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(sentBody).toEqual({ acceptTerms: true, version: 1 });
  });
});
