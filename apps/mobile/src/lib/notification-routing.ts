/**
 * Notification Deep-Link Route Resolver for NST-Events Mobile V1
 *
 * Strict Resolution Hierarchy:
 * 1. entity_ids.dispute_id exists → /(app)/disputes/[id]
 * 2. Event Results notification → /(app)/events/[id]/results
 * 3. Otherwise, entity_ids.event_id exists → /(app)/events/[id]
 * 4. Otherwise, notification type === 'ROLE_CHANGED' → /(app)/(tabs)/profile
 * 5. Otherwise → do not navigate (returns null)
 *
 * Non-negotiable Constraints:
 * - Do NOT route using routing.target alone.
 * - Do NOT route to /invitations (team invitations are deferred for V2).
 * - Do NOT invent fallback destinations.
 */

export interface NotificationPayloadForRouting {
  type?: string;
  metadata?: {
    entity_ids?: {
      dispute_id?: string;
      event_id?: string;
      club_id?: string;
      attendance_id?: string;
      announcement_id?: string;
      team_id?: string;
    };
    routing?: {
      target?: string;
      fallback?: string;
      params?: Record<string, string>;
    };
  } | null;
}

export function resolveNotificationRoute(notification: any): string | null {
  if (!notification) return null;

  const entityIds = notification.metadata?.entity_ids;
  const eventId = entityIds?.event_id || notification.metadata?.event_id;

  // 1. entity_ids.dispute_id exists → /(app)/disputes/[id]
  if (entityIds?.dispute_id) {
    return `/(app)/disputes/${entityIds.dispute_id}`;
  }

  // 2. Event Results notification → /(app)/events/[id]/results
  if (
    eventId &&
    (notification.metadata?.screen === 'EventResults' ||
      notification.type === 'RESULTS_PUBLISHED' ||
      notification.type === 'EVENT_RESULTS')
  ) {
    return `/(app)/events/${eventId}/results`;
  }

  // 3. Otherwise, event_id exists → /(app)/events/[id]
  if (eventId) {
    return `/(app)/events/${eventId}`;
  }

  // 4. Otherwise, notification type === 'ROLE_CHANGED' → /(app)/(tabs)/profile
  if (notification.type === 'ROLE_CHANGED') {
    return '/(app)/(tabs)/profile';
  }

  // 5. Known Tekron lifecycle types without event_id
  if (
    notification.type === 'EVENT_CHECKED_IN' ||
    notification.type === 'SWAG_CLAIMED' ||
    notification.type === 'SUPPORT_TICKET_REPLIED' ||
    notification.type === 'FEST_ANNOUNCEMENT'
  ) {
    return '/(app)/(tabs)/profile';
  }

  // 6. Otherwise → do not navigate
  return null;
}
