import { serverClock } from '../lib/server-clock';

/**
 * Computes the 30-second step index using the synced server clock offset
 * so offline ticket QRs match server validation even if the phone clock drifts.
 */
export function getTicketStep(nowMs = serverClock.getServerNowMs()): number {
  return Math.floor(nowMs / 1000 / 30);
}

/**
 * Formats the ticket QR payload prefix and step for offline HMAC signing.
 */
export function getTicketSigningInput(registrationId: string, step = getTicketStep()): string {
  return `${registrationId}:${step}`;
}
