BEGIN;

-- Preserve user-edited full_name across subsequent Google OAuth sign-ins.
-- Google display name is still used as the initial default when creating a user
-- or when the existing stored full_name is blank.

CREATE OR REPLACE FUNCTION public.upsert_oauth_user(p_google_sub text, p_email text, p_full_name text) RETURNS SETOF public.users
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_role "GlobalRole" := 'PARTICIPANT'::"GlobalRole";
  v_user users%ROWTYPE;
BEGIN
  IF lower(p_email) LIKE '%@adypu.edu.in' THEN
    v_role := 'STUDENT'::"GlobalRole";
  ELSIF lower(p_email) LIKE '%@newtonschool.co' THEN
    v_role := 'FACULTY_MENTOR'::"GlobalRole";
  END IF;

  SELECT * INTO v_user FROM users WHERE email = p_email AND deleted_at IS NULL;

  IF FOUND THEN
    IF v_user.google_sub IS DISTINCT FROM p_google_sub THEN
      IF v_user.google_sub LIKE 'provisioned:%'
         OR v_user.google_sub LIKE 'pending-oauth-%'
         OR v_user.google_sub LIKE 'unverified%'
         OR v_user.google_sub IS NULL THEN
        UPDATE users
        SET google_sub = p_google_sub,
            full_name = COALESCE(NULLIF(btrim(v_user.full_name), ''), p_full_name),
            updated_at = NOW()
        WHERE id = v_user.id
        RETURNING * INTO v_user;
      ELSE
        RAISE EXCEPTION 'ACCOUNT_LINK_CONFLICT: Email is already linked to another Google identity'
          USING ERRCODE = 'U0001';
      END IF;
    ELSIF btrim(COALESCE(v_user.full_name, '')) = '' AND btrim(COALESCE(p_full_name, '')) <> '' THEN
      UPDATE users
      SET full_name = p_full_name, updated_at = NOW()
      WHERE id = v_user.id
      RETURNING * INTO v_user;
    END IF;
    RETURN NEXT v_user;
    RETURN;
  END IF;

  RETURN QUERY
  INSERT INTO users (id, google_sub, email, full_name, global_role)
  VALUES (gen_random_uuid(), p_google_sub, p_email, p_full_name, v_role)
  ON CONFLICT (google_sub) DO UPDATE
  SET
    email = EXCLUDED.email,
    full_name = COALESCE(NULLIF(btrim(users.full_name), ''), EXCLUDED.full_name),
    updated_at = NOW()
  WHERE users.deleted_at IS NULL
  RETURNING *;
END;
$$;

COMMIT;
