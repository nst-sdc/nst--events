-- Migration: 20261121000000_modern_attendance_management
-- Updates manual_mark_attendance to support status (PRESENT/ABSENT), state transitions,
-- idempotent operations, locked event administrative overrides with mandatory audit reason,
-- EXCUSED protection, and bulk manual attendance marking.

DROP FUNCTION IF EXISTS public.manual_mark_attendance(uuid, uuid);
DROP FUNCTION IF EXISTS public.manual_mark_attendance(uuid, uuid, text, text);

CREATE OR REPLACE FUNCTION public.manual_mark_attendance(
  p_session_id uuid,
  p_user_id uuid,
  p_status text,
  p_reason text
)
RETURNS attendance_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_admin_id UUID;
  v_event_id UUID;
  v_event_state text;
  v_is_locked boolean;
  v_end_time timestamptz;
  v_is_effective_locked boolean;
  v_target_status "AttendanceStatus";
  v_new_record attendance_records;
  v_existing_record attendance_records;
BEGIN
  v_admin_id := current_user_id();
  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  -- 1. Validate status argument
  IF p_status NOT IN ('PRESENT', 'ABSENT') THEN
    RAISE EXCEPTION 'INVALID_ATTENDANCE_STATUS' USING ERRCODE = 'U0004';
  END IF;
  v_target_status := p_status::"AttendanceStatus";

  -- 2. Authorization check: Platform Admin, Faculty Admin, or Primary Club Admin
  IF NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_admin_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) AND NOT EXISTS (
    SELECT 1 FROM attendance_sessions s
    JOIN event_clubs ec ON ec.event_id = s.event_id
    JOIN club_memberships cm ON ec.club_id = cm.club_id
    WHERE s.id = p_session_id
      AND ec.is_primary = true
      AND cm.user_id = v_admin_id
      AND cm.role = 'CLUB_ADMIN'
      AND cm.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  -- 3. Fetch session and event state
  SELECT e.id, e.state::text, e.is_locked, e.end_time
  INTO v_event_id, v_event_state, v_is_locked, v_end_time
  FROM attendance_sessions s
  JOIN events e ON s.event_id = e.id
  WHERE s.id = p_session_id AND s.deleted_at IS NULL AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0005';
  END IF;

  -- 4. Check event state and lock policies
  IF v_event_state = 'CANCELLED' THEN
    RAISE EXCEPTION 'EVENT_CANCELLED (EVENT_LOCKED)' USING ERRCODE = 'U0006';
  END IF;

  v_is_effective_locked := (
    v_is_locked = true 
    OR v_event_state IN ('COMPLETED', 'ARCHIVED') 
    OR now() >= v_end_time + interval '24 hours'
  );

  IF v_is_effective_locked THEN
    IF p_reason IS NULL OR trim(p_reason) = '' THEN
      RAISE EXCEPTION 'REASON_REQUIRED_FOR_LOCKED_EVENT' USING ERRCODE = 'U0006';
    END IF;
  ELSIF v_event_state != 'PUBLISHED' THEN
    RAISE EXCEPTION 'EVENT_LOCKED' USING ERRCODE = 'U0006';
  END IF;

  -- 5. Shared eligibility check (must be registered, not waitlisted/cancelled, not primary club admin participating)
  PERFORM check_attendance_eligibility(v_event_id, p_user_id);

  -- 6. Check existing attendance record
  SELECT * INTO v_existing_record
  FROM attendance_records
  WHERE session_id = p_session_id AND user_id = p_user_id;

  IF v_existing_record.id IS NOT NULL THEN
    -- Prevent silently overwriting EXCUSED dispute records
    IF v_existing_record.status = 'EXCUSED' AND v_target_status != 'EXCUSED' THEN
      RAISE EXCEPTION 'EXCUSED_STATUS_PROTECTED' USING ERRCODE = 'U0004';
    END IF;

    -- Idempotent check: if status is already target status, no state change
    IF v_existing_record.status = v_target_status THEN
      PERFORM set_config('app.attendance_is_new', 'false', true);
      RETURN v_existing_record;
    END IF;

    -- Update existing record to new status
    UPDATE attendance_records
    SET status = v_target_status,
        marked_by = v_admin_id,
        marked_at = now(),
        method = 'MANUAL',
        audit_metadata = COALESCE(audit_metadata, '{}'::jsonb) || jsonb_build_object(
          'method', 'MANUAL',
          'previous_status', v_existing_record.status,
          'reason', p_reason
        )
    WHERE id = v_existing_record.id
    RETURNING * INTO v_new_record;

    PERFORM set_config('app.attendance_is_new', 'false', true);

    -- Log update to audit_logs
    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
    VALUES (
      v_admin_id,
      'ATTENDANCE_MANUAL_UPDATE',
      'attendance_records',
      v_new_record.id,
      jsonb_build_object(
        'id', v_existing_record.id,
        'session_id', v_existing_record.session_id,
        'user_id', v_existing_record.user_id,
        'event_id', v_event_id,
        'status', v_existing_record.status,
        'method', v_existing_record.method,
        'marked_by', v_existing_record.marked_by,
        'marked_at', v_existing_record.marked_at
      ),
      jsonb_build_object(
        'id', v_new_record.id,
        'session_id', v_new_record.session_id,
        'user_id', v_new_record.user_id,
        'event_id', v_event_id,
        'status', v_new_record.status,
        'method', v_new_record.method,
        'marked_by', v_new_record.marked_by,
        'marked_at', v_new_record.marked_at,
        'reason', p_reason
      ),
      now()
    );

    RETURN v_new_record;
  ELSE
    -- Insert new record
    INSERT INTO attendance_records (
      id, session_id, user_id, marked_by, marked_at, method, status, audit_metadata
    ) VALUES (
      gen_random_uuid(),
      p_session_id,
      p_user_id,
      v_admin_id,
      now(),
      'MANUAL',
      v_target_status,
      jsonb_build_object('method', 'MANUAL', 'reason', p_reason)
    )
    RETURNING * INTO v_new_record;

    PERFORM set_config('app.attendance_is_new', 'true', true);

    -- Log creation to audit_logs
    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
    VALUES (
      v_admin_id,
      'ATTENDANCE_MANUAL_MARK',
      'attendance_records',
      v_new_record.id,
      NULL,
      jsonb_build_object(
        'id', v_new_record.id,
        'session_id', v_new_record.session_id,
        'user_id', v_new_record.user_id,
        'event_id', v_event_id,
        'status', v_new_record.status,
        'method', v_new_record.method,
        'marked_by', v_new_record.marked_by,
        'marked_at', v_new_record.marked_at,
        'reason', p_reason
      ),
      now()
    );

    RETURN v_new_record;
  END IF;
END;
$function$;

-- Overload for backward compatibility with 2 arguments
CREATE OR REPLACE FUNCTION public.manual_mark_attendance(p_session_id uuid, p_user_id uuid)
RETURNS attendance_records
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
  SELECT public.manual_mark_attendance(p_session_id, p_user_id, 'PRESENT', NULL);
$$;

-- Bulk manual mark function (marks selected users PRESENT)
CREATE OR REPLACE FUNCTION public.bulk_manual_mark_attendance(
  p_session_id uuid,
  p_user_ids uuid[],
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_user_id UUID;
  v_processed INT := 0;
  v_rec attendance_records;
  v_deduped_ids UUID[];
BEGIN
  IF p_user_ids IS NULL OR array_length(p_user_ids, 1) = 0 THEN
    RETURN jsonb_build_object('processed', 0);
  END IF;

  -- Enforce 200-item maximum batch size
  IF array_length(p_user_ids, 1) > 200 THEN
    RAISE EXCEPTION 'BATCH_SIZE_EXCEEDED' USING ERRCODE = 'U0004';
  END IF;

  -- Deduplicate user IDs so duplicate submissions do not process twice
  SELECT COALESCE(array_agg(DISTINCT u), ARRAY[]::uuid[]) INTO v_deduped_ids
  FROM unnest(p_user_ids) AS u;

  FOREACH v_user_id IN ARRAY v_deduped_ids
  LOOP
    v_rec := public.manual_mark_attendance(p_session_id, v_user_id, 'PRESENT', p_reason);
    v_processed := v_processed + 1;
  END LOOP;

  RETURN jsonb_build_object('processed', v_processed);
END;
$function$;
