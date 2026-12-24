BEGIN;

-- Atomically handle team leadership transfer or team cancellation when a team leader
-- cancels their registration. Executed inside the caller's cancellation transaction.
-- Safe under RLS (SECURITY DEFINER), idempotent, and serialized via FOR UPDATE on teams.
CREATE OR REPLACE FUNCTION public.tekron_handle_leader_cancel(p_team_id uuid, p_leaving_user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_leader_id uuid;
  v_next_leader uuid;
BEGIN
  IF p_team_id IS NULL OR p_leaving_user_id IS NULL OR p_leaving_user_id IS DISTINCT FROM public.current_user_id() THEN
    RETURN 'unchanged';
  END IF;

  SELECT t.leader_id INTO v_leader_id
  FROM public.teams t
  WHERE t.id = p_team_id
    AND t.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND OR v_leader_id IS DISTINCT FROM p_leaving_user_id THEN
    RETURN 'unchanged';
  END IF;

  SELECT r.user_id INTO v_next_leader
  FROM public.event_registrations r
  WHERE r.team_id = p_team_id
    AND r.user_id <> p_leaving_user_id
    AND r.registration_status = 'REGISTERED'
    AND r.deleted_at IS NULL
  ORDER BY r.registered_at ASC, r.id ASC
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.teams
    SET leader_id = v_next_leader
    WHERE id = p_team_id;

    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, new_state)
    VALUES (
      p_leaving_user_id,
      'TEAM_LEADERSHIP_TRANSFERRED',
      'TEAM',
      p_team_id,
      jsonb_build_object('previousLeaderId', p_leaving_user_id, 'newLeaderId', v_next_leader)
    );
    RETURN 'transferred';
  END IF;

  UPDATE public.teams
  SET status = 'CANCELLED', deleted_at = NOW()
  WHERE id = p_team_id;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, new_state)
  VALUES (
    p_leaving_user_id,
    'TEAM_CANCELLED',
    'TEAM',
    p_team_id,
    jsonb_build_object('reason', 'leader_cancelled_no_confirmed_members')
  );
  RETURN 'cancelled';
END;
$$;

REVOKE ALL ON FUNCTION public.tekron_handle_leader_cancel(uuid, uuid) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_handle_leader_cancel(uuid, uuid) TO nst_app;

COMMIT;
