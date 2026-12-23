BEGIN;

REVOKE SELECT, UPDATE ON public.users, public.event_registrations, public.payments FROM nst_worker;
GRANT SELECT (id, email, full_name, deleted_at) ON public.users TO nst_worker;
GRANT SELECT (id, event_id, user_id, team_id, ticket_code, registration_status,
              hold_expires_at, waitlist_position, registered_at, deleted_at),
      UPDATE (registration_status, hold_expires_at, waitlist_position)
ON public.event_registrations TO nst_worker;
GRANT SELECT (id, registration_id, gateway_payment_id, gateway_order_id, gateway_refund_id,
              amount_paise, status, gateway, is_test, refund_error, refund_reason),
      UPDATE (status, gateway_refund_id, refund_error, updated_at)
ON public.payments TO nst_worker;

-- Keep shared reference reads and admin maintenance. No backend delete path.
REVOKE DELETE ON public.academic_programs, public.academic_batches FROM nst_app;
REVOKE INSERT, UPDATE, DELETE ON public.event_audience_batches FROM nst_app;
REVOKE UPDATE, DELETE ON public.consumed_sse_tickets FROM nst_app;
-- ON CONFLICT (jti) requires index-column SELECT. Retain expiry cleanup.
REVOKE SELECT ON public.consumed_sse_tickets FROM nst_app, nst_worker;
GRANT SELECT (jti) ON public.consumed_sse_tickets TO nst_app;
GRANT SELECT (expires_at) ON public.consumed_sse_tickets TO nst_worker;

ALTER POLICY "Allow INSERT on project_reports" ON public.project_reports
  WITH CHECK (reporter_id = public.current_user_id() AND EXISTS (
    SELECT 1 FROM public.projects p WHERE p.id = project_id
      AND p.deleted_at IS NULL AND p.visibility = 'PUBLISHED'));

CREATE OR REPLACE FUNCTION public.submit_project_report(p_project_id uuid, p_reporter_id uuid, p_reason public."ReportReason", p_details text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO pg_catalog, pg_temp
    AS $$
DECLARE
  v_report_id uuid;
BEGIN
  IF p_reporter_id IS NULL OR p_reporter_id IS DISTINCT FROM public.current_user_id() THEN
    RAISE EXCEPTION 'Reporter must match current user' USING ERRCODE = '42501';
  END IF;
  -- Verify project exists and is not soft-deleted
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id AND deleted_at IS NULL AND visibility = 'PUBLISHED') THEN
    RAISE EXCEPTION 'Project not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.project_reports (project_id, reporter_id, reason, details, status)
  VALUES (p_project_id, p_reporter_id, p_reason, p_details, 'PENDING')
  RETURNING id INTO v_report_id;

  RETURN v_report_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_published_result_winner(target_user_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO pg_catalog, pg_temp
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.student_achievements
    WHERE user_id = target_user_id
      AND is_active = true
  )
  OR EXISTS (
    SELECT 1 FROM public.award_recipients ar
    JOIN public.event_awards ea ON ea.id = ar.award_id
    JOIN public.event_result_revisions err ON err.id = ea.revision_id
    WHERE ar.user_id = target_user_id
      AND err.status = 'PUBLISHED'
  )
  OR EXISTS (
    SELECT 1 FROM public.award_recipient_members arm
    JOIN public.award_recipients ar ON ar.id = arm.recipient_id
    JOIN public.event_awards ea ON ea.id = ar.award_id
    JOIN public.event_result_revisions err ON err.id = ea.revision_id
    WHERE arm.user_id = target_user_id
      AND err.status = 'PUBLISHED'
  );
END;
$$;

-- Explicit legacy entry points only. Preserve existing application execution.
DO $acl$
DECLARE
  target regprocedure;
BEGIN
  FOR target IN
    SELECT oid::regprocedure FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace AND prosecdef
      AND proname IN ('mark_attendance', 'mark_attendance_v5', 'review_flagged_attendance',
        'submit_project_report', 'lookup_refresh_token', 'revoke_refresh_token_by_hash',
        'revoke_refresh_token_family', 'increment_user_security_version',
        'check_attendance_eligibility', 'emit_event_live_update', 'lookup_public_student_clubs',
        'audit_attendance_records_changes', 'audit_club_membership_changes',
        'check_event_registration_mode_invariants', 'check_event_registration_mode_transition',
        'prevent_global_role_escalation', 'sync_project_like_count',
        'get_session_qr_context', 'resolve_attendance_dispute', 'upsert_oauth_user',
        'cancel_registration', 'manual_promote_team', 'cancel_team', 'leave_team',
        'transfer_leadership', 'lock_event', 'unlock_event', 'reject_event',
        'submit_event_for_approval', 'increment_project_view_count',
        'lookup_authorized_student', 'find_user_by_institutional_email')
  LOOP
    IF has_function_privilege('nst_app', target, 'EXECUTE') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nst_app', target);
    END IF;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, nst_worker', target);
  END LOOP;
END
$acl$;

COMMIT;
