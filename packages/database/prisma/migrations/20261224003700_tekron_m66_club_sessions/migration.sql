BEGIN;

-- Serialize rotation and membership invalidation on the same user, in that
-- order (user before token). After a wait, re-read the token under its lock.
CREATE OR REPLACE FUNCTION public.lookup_refresh_token(p_token_hash text)
RETURNS TABLE(id uuid, user_id uuid, family_id uuid, expires_at timestamptz, revoked_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id uuid;
BEGIN
  SELECT u.id INTO owner_id
  FROM public.refresh_tokens r JOIN public.users u ON u.id = r.user_id
  WHERE r.token_hash = p_token_hash
  FOR NO KEY UPDATE OF u;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT r.id, r.user_id, r.family_id, r.expires_at, r.revoked_at
  FROM public.refresh_tokens r
  WHERE r.token_hash = p_token_hash AND r.user_id = owner_id
  FOR UPDATE;
END;
$$;

-- Only authorized writes that pass the membership RLS checks reach this
-- trigger. Derive the subject from the row and keep the caller's identity.
CREATE FUNCTION public.apply_club_membership_sessions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  club_name text;
  notice_id uuid;
  idem text;
BEGIN
  IF public.current_user_id() IS NULL OR row_security_active('public.refresh_tokens'::regclass) THEN
    RAISE EXCEPTION 'Club session invalidation requires actor and full token visibility'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.users SET security_version = security_version + 1
  WHERE id = NEW.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Club member version update failed';
  END IF;

  UPDATE public.refresh_tokens SET revoked_at = clock_timestamp()
  WHERE user_id = NEW.user_id AND revoked_at IS NULL;
  IF EXISTS (SELECT FROM public.refresh_tokens WHERE user_id = NEW.user_id AND revoked_at IS NULL) THEN
    RAISE EXCEPTION 'Club session invalidation incomplete';
  END IF;

  -- Role-change notifications used to switch to the recipient's RLS identity.
  -- Preserve their payload, preference gate and existing idempotency keys.
  IF TG_OP = 'UPDATE' AND NEW.deleted_at IS NULL AND OLD.deleted_at IS NULL THEN
    SELECT name INTO STRICT club_name FROM public.clubs WHERE id = NEW.club_id;
    idem := encode(sha256(convert_to('ROLE_CHANGED' || NEW.user_id::text ||
                  NEW.club_id::text || NEW.role::text, 'UTF8')), 'hex');
    INSERT INTO public.notifications (id, user_id, title, body, type, metadata, idempotency_key)
    VALUES (gen_random_uuid(), NEW.user_id, 'Your role has been updated',
            'You are now a ' || NEW.role::text || ' in ' || club_name || '.', 'ROLE_CHANGED',
            jsonb_build_object(
              'schema_version', 1,
              'routing', jsonb_build_object('target', '/clubs/' || NEW.club_id::text,
                'fallback', '/clubs', 'params', jsonb_build_object('club_id', NEW.club_id)),
              'entity_ids', jsonb_build_object('club_id', NEW.club_id),
              'action_payload', jsonb_build_object('role', NEW.role)), idem)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING id INTO notice_id;

    IF notice_id IS NOT NULL AND NOT EXISTS (
        SELECT FROM public.notification_preferences WHERE user_id = NEW.user_id AND NOT push_enabled
    ) THEN
      INSERT INTO public.notification_jobs (id, payload, idempotency_key)
      VALUES (gen_random_uuid(), jsonb_build_object('notification_id', notice_id, 'user_id', NEW.user_id),
              'job:' || idem)
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_club_membership_sessions() FROM PUBLIC, nst_app, nst_worker;

-- Include inherited logins acting on behalf of a caller. Direct nst_app
-- writes without an actor fail closed. Leave actorless fixture loads alone.
CREATE TRIGGER club_membership_sessions
AFTER INSERT OR UPDATE OF role, deleted_at ON public.club_memberships
FOR EACH ROW WHEN (CURRENT_USER = 'nst_app' OR public.current_user_id() IS NOT NULL)
EXECUTE FUNCTION public.apply_club_membership_sessions();

COMMIT;
