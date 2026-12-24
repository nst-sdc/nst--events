-- Feature 20: RLS-safe participation certificate issuance with DB-level guardrails.
-- Fixes silent 0-row issuance for Tekron fest staff (who cannot directly read other
-- participants' users/event_registrations rows under RLS) while strictly enforcing
-- cert_enabled = true, end_time <= now, REGISTERED non-deleted registrations,
-- duplicate-issuance protection, and audit logging.

CREATE OR REPLACE FUNCTION public.tekron_issue_participation_certificates(
  p_event_id uuid,
  p_actor_id uuid,
  p_ip_address text DEFAULT ''
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_cert_enabled boolean;
  v_end_time timestamptz;
  v_issued integer := 0;
BEGIN
  SELECT e.cert_enabled, e.end_time
    INTO v_cert_enabled, v_end_time
  FROM public.events e
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EVENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_cert_enabled THEN
    RAISE EXCEPTION 'CERTIFICATES_DISABLED' USING ERRCODE = 'U0060';
  END IF;

  IF clock_timestamp() < v_end_time THEN
    RAISE EXCEPTION 'EVENT_NOT_ENDED' USING ERRCODE = 'U0061';
  END IF;

  INSERT INTO public.certificates (id, event_id, user_id, kind, name_snapshot, issued_at)
  SELECT gen_random_uuid(), p_event_id, ci.user_id, 'PARTICIPATION', u.full_name, clock_timestamp()
  FROM public.check_ins ci
  JOIN public.event_registrations r
    ON r.id = ci.registration_id
   AND r.registration_status = 'REGISTERED'
   AND r.deleted_at IS NULL
  JOIN public.users u
    ON u.id = ci.user_id
   AND u.deleted_at IS NULL
  WHERE ci.event_id = p_event_id
  ON CONFLICT (event_id, user_id, kind) DO NOTHING;

  GET DIAGNOSTICS v_issued = ROW_COUNT;

  IF v_issued > 0 THEN
    INSERT INTO public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      new_state,
      ip_address
    ) VALUES (
      p_actor_id,
      'CERTIFICATES_ISSUED',
      'TEKRON_EVENT',
      p_event_id,
      jsonb_build_object('issued', v_issued, 'kind', 'PARTICIPATION'),
      NULLIF(btrim(p_ip_address), '')
    );
  END IF;

  RETURN v_issued;
END;
$$;

REVOKE ALL ON FUNCTION public.tekron_issue_participation_certificates(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_issue_participation_certificates(uuid, uuid, text) TO nst_app;

