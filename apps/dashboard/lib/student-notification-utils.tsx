import React from 'react';
import { Notification } from '../hooks/useNotifications';

export function resolveStudentNotificationTarget(notification: Notification): string | null {
  const meta = notification.metadata || {};
  const routing = meta.routing || {};
  const entityIds = meta.entity_ids || {};
  
  const eventId = entityIds.event_id || routing.params?.event_id;

  const type = notification.type;

  // 1. Teams -> Student Team Hub
  if (
    [
      'TEAM_REGISTERED', 
      'TEAM_WAITLISTED', 
      'TEAM_CANCELLED', 
      'TEAM_LEADERSHIP_TRANSFERRED', 
      'TEAM_MEMBER_REMOVED', 
      'TEAM_WAITLIST_PROMOTED',
      'TEAM_INVITATION' // if this exists
    ].includes(type)
  ) {
    if (eventId) return `/student/events/${eventId}/team`;
  }

  // 2. Events & Attendance -> Student Event Detail
  if (
    [
      'EVENT_REMINDER',
      'WAITLIST_PROMOTED',
      'ATTENDANCE_DISPUTE_RESOLVED',
      'ATTENDANCE_ALERT',
      'EVENT_CANCELLED',
      'SCHEDULE_VENUE_CHANGE',
      'RESULTS_PUBLISHED',
      'CERTIFICATE_ISSUED',
      'EVENT_CHECKED_IN',
      'SWAG_CLAIMED',
    ].includes(type)
  ) {
    if (type === 'EVENT_CHECKED_IN' || type === 'SWAG_CLAIMED') {
      return '/tekron/me';
    }
    if (eventId) return `/student/events/${eventId}`;
    if (type === 'CERTIFICATE_ISSUED' || type === 'RESULTS_PUBLISHED') {
      return '/tekron/me';
    }
  }

  // 2b. Support ticket replies -> Tekron Support Center
  if (type === 'SUPPORT_TICKET_REPLIED') {
    return '/tekron/support';
  }

  // 3. Fallback routing
  if (routing.fallback && typeof routing.fallback === 'string') {
    if (routing.fallback.startsWith('/student/') || routing.fallback.startsWith('/tekron/')) {
      return routing.fallback;
    }
  }

  // 4. Club / fest announcements -> clubs directory or tekron hub
  if (type === 'CLUB_ANNOUNCEMENT') {
    return '/student/clubs';
  }
  if (type === 'FEST_ANNOUNCEMENT') {
    return '/tekron/me';
  }

  return null;
}
