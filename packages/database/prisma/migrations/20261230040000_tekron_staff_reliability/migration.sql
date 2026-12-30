-- Staff may see event totals without access to individual registrations or payments.
CREATE OR REPLACE FUNCTION public.tekron_staff_event_totals(ev uuid)
RETURNS TABLE(confirmed bigint, pending bigint, waitlisted bigint, checked_in bigint, teams bigint, individuals bigint, paid bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT count(*) FILTER (WHERE registration_status='REGISTERED'),
        count(*) FILTER (WHERE registration_status='PENDING_PAYMENT' AND hold_expires_at>now()),
        count(*) FILTER (WHERE registration_status='WAITLISTED'),
        count(*) FILTER (WHERE checked_in_at IS NOT NULL),
        count(DISTINCT team_id) FILTER (WHERE registration_status IN ('REGISTERED','PENDING_PAYMENT')),
        count(*) FILTER (WHERE team_id IS NULL AND registration_status IN ('REGISTERED','PENDING_PAYMENT')),
        (SELECT count(*) FROM public.payments p JOIN public.event_registrations pr ON pr.id=p.registration_id
         WHERE pr.event_id=ev AND pr.deleted_at IS NULL AND p.status IN ('PAID','REFUND_PENDING'))
 FROM public.event_registrations r
 WHERE r.event_id=ev AND r.deleted_at IS NULL
 HAVING EXISTS (
   SELECT FROM public.events e JOIN public.users u ON u.id=public.current_user_id() AND u.deleted_at IS NULL
   WHERE e.id=ev AND e.deleted_at IS NULL AND (u.global_role='PLATFORM_ADMIN' OR EXISTS (
     SELECT FROM public.fest_members fm WHERE fm.user_id=u.id AND fm.fest_id=e.fest_id AND fm.active
     AND (fm.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR
          (fm.fest_role IN ('HEAD','SUBHEAD') AND fm.department_id=e.department_id))
   ))
 )
$$;
REVOKE ALL ON FUNCTION public.tekron_staff_event_totals(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_staff_event_totals(uuid) TO nst_app;

-- A registration count update must not invalidate a schedule review.
CREATE OR REPLACE FUNCTION public.tekron_schedule_revision(starts timestamptz, ends timestamptz, opens timestamptz, closes timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=pg_catalog,pg_temp AS $$
 SELECT extract(epoch FROM starts)::text || '/' || extract(epoch FROM ends)::text || '/' ||
        coalesce(extract(epoch FROM opens)::text,'-') || '/' || coalesce(extract(epoch FROM closes)::text,'-')
$$;
GRANT EXECUTE ON FUNCTION public.tekron_schedule_revision(timestamptz,timestamptz,timestamptz,timestamptz) TO nst_app;

-- Private eligibility set shared by preview and issuance. Never expose names to the application.
CREATE OR REPLACE FUNCTION public.tekron_pending_participation(p_event_id uuid)
RETURNS TABLE(user_id uuid, full_name text)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT eligible.user_id, eligible.full_name::text FROM (
    SELECT DISTINCT u.id AS user_id, u.full_name
    FROM public.check_ins ci
    JOIN public.event_registrations r
      ON r.id = ci.registration_id
     AND r.registration_status = 'REGISTERED'
     AND r.deleted_at IS NULL
    JOIN public.users u
      ON u.id = ci.user_id
     AND u.deleted_at IS NULL
    WHERE ci.event_id = p_event_id

    UNION

    SELECT DISTINCT u.id AS user_id, u.full_name
    FROM public.hackathon_campuses hc
    JOIN public.hackathon_submissions hs
      ON hs.campus_id = hc.id
     AND hs.round = 'ROUND_1_PPT'
     AND hs.status IN ('SUBMITTED', 'LOCKED', 'LATE')
    JOIN public.event_registrations r
      ON r.event_id = hc.event_id
     AND r.team_id = hs.team_id
     AND r.registration_status = 'REGISTERED'
     AND r.deleted_at IS NULL
    JOIN public.users u
      ON u.id = r.user_id
     AND u.deleted_at IS NULL
    WHERE hc.event_id = p_event_id
 ) eligible
 WHERE NOT EXISTS (SELECT FROM public.certificates cert WHERE cert.event_id=p_event_id
   AND cert.user_id=eligible.user_id AND cert.kind='PARTICIPATION')
$$;
REVOKE ALL ON FUNCTION public.tekron_pending_participation(uuid) FROM PUBLIC, nst_app;

CREATE OR REPLACE FUNCTION public.tekron_participation_preview(ev uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN public.tekron_event_lead(ev) THEN
   (SELECT count(*)::integer FROM public.tekron_pending_participation(ev)) END
$$;
REVOKE ALL ON FUNCTION public.tekron_participation_preview(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_participation_preview(uuid) TO nst_app;

-- Allow hackathon participation certificates to be issued to every registered
-- team member whose team submitted at least Round 1 PPT (SUBMITTED, LOCKED, or LATE),
-- even when Round 1 is online and participants were not physically checked in.
CREATE OR REPLACE FUNCTION public.tekron_issue_participation_certificates(
  p_event_id uuid,
  p_actor_id uuid,
  p_ip_address text DEFAULT ''::text
)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
  v_actor_id uuid;
  v_cert_enabled boolean;
  v_end_time timestamptz;
  v_is_hackathon boolean := false;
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

  SELECT EXISTS (
    SELECT 1 FROM public.hackathon_campuses hc WHERE hc.event_id = p_event_id
  ) INTO v_is_hackathon;

  INSERT INTO public.certificates (id, event_id, user_id, kind, name_snapshot, issued_at)
  SELECT gen_random_uuid(), p_event_id, eligible.user_id, 'PARTICIPATION', eligible.full_name, clock_timestamp()
  FROM public.tekron_pending_participation(p_event_id) eligible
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
      jsonb_build_object(
        'issued', v_issued,
        'kind', 'PARTICIPATION',
        'includesHackathonPpt', v_is_hackathon
      ),
      NULLIF(btrim(p_ip_address), '')
    );
  END IF;

  RETURN v_issued;
END;
$function$;

REVOKE ALL ON FUNCTION public.tekron_issue_participation_certificates(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tekron_issue_participation_certificates(uuid, uuid, text) TO nst_app;

-- Resolve only the email already on an authorized roster write. User profile
-- visibility must not affect whether an invited account receives its duties.
CREATE OR REPLACE FUNCTION public.tekron_bind_active_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF NEW.active AND NEW.user_id IS NULL THEN
    SELECT u.id INTO NEW.user_id FROM public.users u
    WHERE lower(u.email)=lower(NEW.email) AND u.deleted_at IS NULL
    ORDER BY u.id LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.tekron_bind_active_member() FROM PUBLIC, nst_app;
CREATE TRIGGER tekron_bind_active_member BEFORE INSERT OR UPDATE OF active ON public.fest_members
FOR EACH ROW EXECUTE FUNCTION public.tekron_bind_active_member();
