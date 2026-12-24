// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react-native';

const toQRSpy = vi.hoisted(() => vi.fn());
vi.mock('toqr', async () => {
  const actual = await vi.importActual<typeof import('toqr')>('toqr');
  return {
    ...actual,
    toQR: (input: string | Uint8Array, ecc?: number) => {
      toQRSpy(input, ecc);
      return actual.toQR(input, ecc);
    },
  };
});

import { buildMobilePublicProfileUrl, TekronProfileQR } from '../src/ui/TekronProfileQR';

const originalWebUrl = process.env.EXPO_PUBLIC_WEB_APP_URL;

beforeEach(() => {
  toQRSpy.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  if (originalWebUrl === undefined) delete process.env.EXPO_PUBLIC_WEB_APP_URL;
  else process.env.EXPO_PUBLIC_WEB_APP_URL = originalWebUrl;
});

describe('TekronProfileQR', () => {
  it('builds the exact same HTTPS public profile URL as web and rejects invalid inputs', () => {
    const tokenA = '0123456789abcdef0123456789abcdef';
    const tokenB = 'fedcba9876543210fedcba9876543210';

    expect(buildMobilePublicProfileUrl('https://events.nstsdc.org', tokenA)).toBe(
      `https://events.nstsdc.org/tekron/p/${tokenA}`,
    );
    expect(buildMobilePublicProfileUrl('https://events.nstsdc.org/', tokenA)).toBe(
      `https://events.nstsdc.org/tekron/p/${tokenA}`,
    );
    expect(buildMobilePublicProfileUrl('https://events.nstsdc.org', tokenB)).not.toBe(
      buildMobilePublicProfileUrl('https://events.nstsdc.org', tokenA),
    );
    expect(buildMobilePublicProfileUrl('http://events.nstsdc.org', tokenA)).toBeNull();
    expect(buildMobilePublicProfileUrl('https://events.nstsdc.org/path', tokenA)).toBeNull();
    expect(buildMobilePublicProfileUrl('https://events.nstsdc.org', 'short')).toBeNull();
    expect(buildMobilePublicProfileUrl('', tokenA)).toBeNull();
    expect(buildMobilePublicProfileUrl(undefined, tokenA)).toBeNull();
  });

  it('encodes exact public URL with ECC M into QR matrix and enlarges via modal', () => {
    const token = '0123456789abcdef0123456789abcdef';
    const expectedUrl = `https://events.nstsdc.org/tekron/p/${token}`;
    process.env.EXPO_PUBLIC_WEB_APP_URL = 'https://events.nstsdc.org';
    render(<TekronProfileQR publicToken={token} />);

    expect(toQRSpy).toHaveBeenCalledTimes(1);
    expect(toQRSpy).toHaveBeenCalledWith(expectedUrl, 1);
    expect(screen.getByLabelText('Permanent Tekron profile QR code')).toBeTruthy();
    expect(screen.getByText(expectedUrl)).toBeTruthy();

    fireEvent.press(screen.getByText('Enlarge QR'));
    expect(screen.getByLabelText('Enlarged permanent Tekron profile QR code')).toBeTruthy();
    fireEvent.press(screen.getByText('Close'));
    expect(() => screen.getByLabelText('Enlarged permanent Tekron profile QR code')).toThrow();
  });

  it('shows graceful fallback when public token or web origin is missing or empty', () => {
    delete process.env.EXPO_PUBLIC_WEB_APP_URL;
    render(<TekronProfileQR publicToken="0123456789abcdef0123456789abcdef" />);
    expect(() => screen.getByLabelText('Permanent Tekron profile QR code')).toThrow();
    expect(screen.getByText(/unavailable right now/i)).toBeTruthy();

    process.env.EXPO_PUBLIC_WEB_APP_URL = '';
    render(<TekronProfileQR publicToken="0123456789abcdef0123456789abcdef" />);
    expect(() => screen.getByLabelText('Permanent Tekron profile QR code')).toThrow();
    expect(screen.getByText(/unavailable right now/i)).toBeTruthy();

    process.env.EXPO_PUBLIC_WEB_APP_URL = 'https://events.nstsdc.org';
    render(<TekronProfileQR publicToken="" />);
    expect(() => screen.getByLabelText('Permanent Tekron profile QR code')).toThrow();
    expect(toQRSpy).not.toHaveBeenCalled();
  });
});
