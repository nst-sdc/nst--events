BEGIN;

-- Add a unique, opaque, immutable static event ticket token on event_registrations.
-- Generated ONLY when registration_status = 'REGISTERED' (confirmed).
-- Contains 128 bits of CSPRNG hex with zero PII, user IDs, registration IDs, or secrets.

ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS ticket_token text;

UPDATE public.event_registrations
  SET ticket_token = encode(public.gen_random_bytes(16), 'hex')
  WHERE registration_status = 'REGISTERED'
    AND ticket_token IS NULL;

ALTER TABLE public.event_registrations
  ADD CONSTRAINT event_registrations_ticket_token_key UNIQUE (ticket_token),
  ADD CONSTRAINT event_registrations_ticket_token_chk CHECK (ticket_token IS NULL OR ticket_token ~ '^[a-z0-9]{32,64}$');

CREATE OR REPLACE FUNCTION public.tekron_assign_static_ticket_token()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.ticket_token IS NOT NULL AND NEW.ticket_token IS DISTINCT FROM OLD.ticket_token THEN
    RAISE EXCEPTION 'ticket_token is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.registration_status = 'REGISTERED' AND NEW.ticket_token IS NULL THEN
    NEW.ticket_token := encode(public.gen_random_bytes(16), 'hex');
  ELSIF NEW.registration_status <> 'REGISTERED' AND (TG_OP = 'INSERT' OR OLD.ticket_token IS NULL) THEN
    NEW.ticket_token := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_event_registrations_ticket_token
  BEFORE INSERT OR UPDATE ON public.event_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.tekron_assign_static_ticket_token();

-- Lookup registration for gate check-in strictly by opaque static ticket_token.
-- Never returns cross-event PII: returns wrong_event = true with empty fields if token
-- belongs to a different event. Enforces tekron_gate_allowed(ev, 'scan').
CREATE OR REPLACE FUNCTION public.tekron_gate_ticket_by_token(ev uuid, tok text)
RETURNS TABLE (
  reg_id uuid,
  participant uuid,
  status text,
  full_name text,
  photo_url text,
  organisation text,
  team text,
  starts timestamp with time zone,
  ends timestamp with time zone,
  checked_in_at timestamp with time zone,
  wrong_event boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT public.tekron_gate_allowed(ev, 'scan') THEN
    RETURN;
  END IF;
  IF tok IS NULL OR tok !~ '^[a-z0-9]{32,64}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.user_id,
    r.registration_status::text,
    u.full_name,
    COALESCE(NULLIF(pp.photo_url, ''), u.avatar_url) AS photo_url,
    COALESCE(o.name, pp.organisation_raw, 'Independent'),
    t.name,
    e.start_time,
    e.end_time,
    r.checked_in_at,
    false AS wrong_event
  FROM public.event_registrations r
  JOIN public.events e ON e.id = r.event_id
  JOIN public.users u ON u.id = r.user_id AND u.deleted_at IS NULL
  LEFT JOIN public.participant_profiles pp ON pp.user_id = u.id
  LEFT JOIN public.organisations o ON o.id = pp.organisation_id
  LEFT JOIN public.teams t ON t.id = r.team_id
  WHERE r.ticket_token = tok
    AND r.event_id = ev
    AND r.deleted_at IS NULL
    AND e.state = 'PUBLISHED'
    AND e.fest_visibility = 'PUBLISHED'
  FOR UPDATE OF r;

  IF FOUND THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_registrations r
    WHERE r.ticket_token = tok
      AND r.event_id <> ev
      AND r.deleted_at IS NULL
  ) THEN
    RETURN QUERY SELECT
      NULL::uuid,
      NULL::uuid,
      ''::text,
      ''::text,
      NULL::text,
      ''::text,
      NULL::text,
      NULL::timestamp with time zone,
      NULL::timestamp with time zone,
      NULL::timestamp with time zone,
      true;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.tekron_gate_ticket_by_token(uuid, text) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_gate_ticket_by_token(uuid, text) TO nst_app;

COMMIT;
