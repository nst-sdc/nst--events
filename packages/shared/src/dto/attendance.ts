/**
 * Attendance DTOs and Data Contracts
 */

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'EXCUSED';
export type AttendanceMethod = 'QR' | 'MANUAL' | 'SYSTEM';
export type AttendanceRosterFilter = 'ALL' | 'UNMARKED' | 'PRESENT' | 'ABSENT' | 'EXCUSED';

export interface AttendanceRecordDTO {
  id: string;
  sessionId: string;
  userId: string;
  markedBy: string | null;
  markedAt: string;
  method: AttendanceMethod;
  status: AttendanceStatus;
  auditMetadata: Record<string, unknown> | null;
  marker?: {
    id: string;
    fullName: string;
  } | null;
}

export interface AttendanceRosterItem {
  registrationId: string;
  userId: string;
  fullName: string;
  email: string;
  registeredAt: string;
  teamId: string | null;
  teamName?: string | null;
  attendanceRecord: AttendanceRecordDTO | null;
}

export interface AttendanceSummaryCounts {
  total: number;
  present: number;
  absent: number;
  unmarked: number;
  excused: number;
}

export interface AttendanceRosterResponse {
  data: AttendanceRosterItem[];
  summary: AttendanceSummaryCounts;
  pagination: {
    next_cursor?: string | null;
    has_more: boolean;
  };
}

export interface ManualMarkAttendancePayload {
  session_id: string;
  user_id: string;
  status?: 'PRESENT' | 'ABSENT';
  reason?: string;
}

export interface BulkManualMarkAttendancePayload {
  session_id: string;
  user_ids: string[];
  reason?: string;
}

export interface BulkManualMarkAttendanceResponse {
  processed: number;
  success: boolean;
}

