'use client';

import React, { useRef, useState } from 'react';
import { tekronFetch } from '../../lib/tekron-fetch';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
    };
  }
}

interface OrderResponse {
  gateway: string;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  checkoutPayload?: {
    keyId?: string;
    mode?: string;
  };
}

interface PaymentCheckoutButtonProps {
  registrationId: string;
  eventTitle: string;
  buttonLabel?: string;
  onConfirmed: (status: string) => void;
  onError?: (message: string) => void;
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    const script = existing ?? document.createElement('script');
    const finish = () => {
      window.clearTimeout(timeout);
      script.removeEventListener('load', finish);
      script.removeEventListener('error', finish);
      if (!window.Razorpay) script.remove();
      resolve(Boolean(window.Razorpay));
    };
    const timeout = window.setTimeout(finish, 15000);
    script.addEventListener('load', finish);
    script.addEventListener('error', finish);
    if (!existing) {
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      document.body.appendChild(script);
    }
  });
}

function formatAmount(paise: number, currency = 'INR'): string {
  const major = (paise / 100).toFixed(paise % 100 === 0 ? 0 : 2);
  return currency === 'INR' ? `₹${major}` : `${currency} ${major}`;
}

export function PaymentCheckoutButton({
  registrationId,
  eventTitle,
  buttonLabel = 'Pay Now',
  onConfirmed,
  onError,
}: PaymentCheckoutButtonProps) {
  const [busy, setBusy] = useState(false);
  const [refundPending, setRefundPending] = useState(false);
  const [fakeModal, setFakeModal] = useState<{
    order: OrderResponse;
  } | null>(null);
  const idemKeyRef = useRef<string | null>(null);

  const getIdempotencyKey = () => {
    if (!idemKeyRef.current) {
      idemKeyRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `pay-${registrationId}-${crypto.randomUUID()}`
          : `pay-${registrationId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
    return idemKeyRef.current;
  };

  const confirmOnBackend = async (
    paymentId: string,
    gatewayPaymentId?: string,
    gatewaySignature?: string
  ) => {
    setBusy(true);
    try {
      if (!gatewayPaymentId || !gatewaySignature) {
        onError?.('Incomplete checkout response. Check payment status in your dashboard.');
        return;
      }
      const res = await tekronFetch(`/v1/payments/${paymentId}/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          gatewayPaymentId,
          signature: gatewaySignature,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onError?.(data?.detail || data?.title || 'Payment verification failed');
        return;
      }
      if (data?.paymentId !== paymentId || data.status !== 'PAID') {
        if (data?.paymentId === paymentId && data.status === 'REFUND_PENDING') {
          setRefundPending(true);
          onError?.('This payment did not confirm a seat. Your refund is pending.');
        } else {
          onError?.('Payment could not be verified. Check your dashboard before retrying.');
        }
        return;
      }
      idemKeyRef.current = null;
      onConfirmed(data.status);
    } catch {
      onError?.('Network error while verifying payment. Please refresh your dashboard.');
    } finally {
      setBusy(false);
    }
  };

  const startCheckout = async () => {
    if (busy || refundPending) return;
    setBusy(true);
    try {
      const res = await tekronFetch(`/v1/registrations/${registrationId}/payments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': getIdempotencyKey(),
        },
      });
      const data = await res.json();
      if (!res.ok) {
        onError?.(data?.detail || data?.title || 'Unable to create payment order');
        setBusy(false);
        return;
      }

      const paymentId: string = data?.payment?.id;
      const order: OrderResponse = data?.order;
      if (!paymentId || !order) {
        onError?.('Invalid payment order response from server');
        setBusy(false);
        return;
      }

      if (order.gateway === 'razorpay') {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          onError?.('Failed to load Razorpay Checkout. Check your connection and retry.');
          setBusy(false);
          return;
        }
        const rzp = new window.Razorpay({
          key: order.checkoutPayload?.keyId || '',
          amount: order.amountPaise,
          currency: order.currency,
          name: 'Tekron 3.0 — NST',
          description: eventTitle,
          order_id: order.gatewayOrderId,
          handler: (response: {
            razorpay_payment_id?: string;
            razorpay_signature?: string;
          }) => {
            void confirmOnBackend(
              paymentId,
              response.razorpay_payment_id,
              response.razorpay_signature
            );
          },
          modal: {
            ondismiss: () => {
              setBusy(false);
              onError?.('Payment checkout cancelled. Your seat hold remains active until expiry.');
            },
          },
        });
        rzp.on('payment.failed', (resp) => {
          setBusy(false);
          onError?.(resp?.error?.description || 'Payment failed in checkout.');
        });
        rzp.open();
        return;
      }

      if (order.gateway === 'fake') setFakeModal({ order });
      else onError?.('Unsupported payment gateway.');
      setBusy(false);
    } catch {
      onError?.('Network error while starting payment.');
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={busy || refundPending}
        onClick={() => void startCheckout()}
        className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
      >
        {refundPending ? 'Refund pending' : busy ? 'Processing Payment…' : buttonLabel}
      </button>

      {fakeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Test Payment Checkout"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-6 text-zinc-100 shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
              Test Mode Checkout
            </p>
            <h3 className="mt-1 text-lg font-bold text-white">{eventTitle}</h3>
            <p className="mt-2 text-sm text-zinc-300">
              Server-confirmed amount:{' '}
              <strong className="text-white">
                {formatAmount(fakeModal.order.amountPaise, fakeModal.order.currency)}
              </strong>
            </p>
            <p className="mt-1 font-mono text-xs text-zinc-400">
              Order: {fakeModal.order.gatewayOrderId}
            </p>
            <div className="mt-5 flex gap-3">
              <p className="text-xs text-zinc-300">
                This test order is for automated checks. Use the Razorpay sandbox for interactive checkout.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => setFakeModal(null)}
                className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
