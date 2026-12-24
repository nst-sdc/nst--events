-- Security Hardening Batch 1: Database Authorization and RLS.
-- Fixes:
--   1. event_results INSERT RLS tautology (ec.event_id = ec.event_id -> ec.event_id = event_results.event_id)
--   2. certificates_read RLS (USING (true) -> owner, event lead, or PLATFORM_ADMIN) + narrow SECURITY DEFINER verifier
--   3. tekron_issue_participation_certificates internal authorization & actor attribution from current_user_id()
--   4. support_tickets_read RLS (is_fest_member -> is_fest_staff_global_reader, excluding VOLUNTEER)

-- 1. Fix cross-club event_results INSERT authorization.
DROP POLICY IF EXISTS "Allow INSERT on event_results" ON public.event_results;
CREATE POLICY "Allow INSERT on event_results" ON public.event_results
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.event_clubs ec
      WHERE ec.event_id = event_results.event_id
        AND public.has_club_role(
          ec.club_id,
          public.current_user_id(),
          ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text]
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = public.current_user_id()
        AND u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])
    )
  );

-- 2. Restrict certificates_read RLS and expose public verification strictly via narrow SECURITY DEFINER function.
DROP POLICY IF EXISTS certificates_read ON public.certificates;
CREATE POLICY certificates_read ON public.certificates
  FOR SELECT
  USING (
    user_id = public.current_user_id()
    OR public.tekron_event_lead(event_id)
    OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
  );

CREATE OR REPLACE FUNCTION public.tekron_verify_certificate(p_cert_id uuid)
RETURNS TABLE (
  id uuid,
  name_snapshot text,
  event_title text,
  event_start_time timestamp with time zone,
  kind public."CertificateKind",
  placement_label text,
  issued_at timestamp with time zone,
  revoked_at timestamp with time zone,
  revoke_reason text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT
    c.id,
    c.name_snapshot,
    e.title AS event_title,
    e.start_time AS event_start_time,
    c.kind,
    c.placement_label,
    c.issued_at,
    c.revoked_at,
    CASE WHEN c.revoked_at IS NOT NULL THEN c.revoke_reason ELSE NULL END AS revoke_reason
  FROM public.certificates c
  JOIN public.events e ON e.id = c.event_id
  WHERE c.id = p_cert_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.tekron_verify_certificate(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_verify_certificate(uuid) TO nst_app;

-- 3. Enforce authorization and non-spoofable audit actor inside tekron_issue_participation_certificates.
CREATE OR REPLACE FUNCTION public.tekron_issue_participation_certificates(
  p_event_id uuid,
  p_actor_id uuid,
  p_ip_address text DEFAULT ''::text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_actor_id uuid;
  v_cert_enabled boolean;
  v_end_time timestamptz;
  v_issued integer := 0;
BEGIN
  v_actor_id := public.current_user_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF p_actor_id IS NOT NULL AND p_actor_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'ACTOR_MISMATCH' USING ERRCODE = '42501';
  END IF;

  IF NOT public.tekron_event_lead(p_event_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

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
      v_actor_id,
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

-- 4. Restrict support_tickets_read RLS to ticket owner or authorized fest support staff (excluding VOLUNTEER).
DROP POLICY IF EXISTS support_tickets_read ON public.support_tickets;
CREATE POLICY support_tickets_read ON public.support_tickets
  FOR SELECT
  USING (
    user_id = public.current_user_id()
    OR public.is_fest_staff_global_reader(fest_id)
  );

