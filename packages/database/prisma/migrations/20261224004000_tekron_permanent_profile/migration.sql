BEGIN;

-- Extend existing participant_profiles with permanent public Tekron profile fields.
-- Reuses the single participant_profiles table (1:1 with users); no duplicate identity system.
-- public_token is a stable, opaque, non-sequential identifier (128-bit CSPRNG hex by default)
-- that contains no personal information and is immutable at the database level.

CREATE OR REPLACE FUNCTION public.tekron_valid_profile_tags(tags text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT tags IS NOT NULL
    AND cardinality(tags) <= 15
    AND array_position(tags, NULL) IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM unnest(tags) AS tag
      WHERE char_length(btrim(tag)) = 0 OR char_length(tag) > 40
    );
$$;

ALTER TABLE public.participant_profiles
  ADD COLUMN IF NOT EXISTS public_token text NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex'),
  ADD COLUMN IF NOT EXISTS photo_url text,
  ADD COLUMN IF NOT EXISTS branch text,
  ADD COLUMN IF NOT EXISTS academic_year text,
  ADD COLUMN IF NOT EXISTS bio text,
  ADD COLUMN IF NOT EXISTS skills text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS interests text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS instagram_url text,
  ADD COLUMN IF NOT EXISTS linkedin_url text,
  ADD COLUMN IF NOT EXISTS github_url text,
  ADD COLUMN IF NOT EXISTS portfolio_url text;

ALTER TABLE public.participant_profiles
  ADD CONSTRAINT participant_profiles_public_token_key UNIQUE (public_token),
  ADD CONSTRAINT participant_profiles_public_token_chk CHECK (public_token ~ '^[a-z0-9_-]{22,64}$'),
  ADD CONSTRAINT participant_profiles_photo_url_chk CHECK (photo_url IS NULL OR (length(photo_url) <= 500 AND photo_url ~* '^https://')),
  ADD CONSTRAINT participant_profiles_branch_chk CHECK (branch IS NULL OR length(branch) <= 80),
  ADD CONSTRAINT participant_profiles_academic_year_chk CHECK (academic_year IS NULL OR length(academic_year) <= 40),
  ADD CONSTRAINT participant_profiles_bio_chk CHECK (bio IS NULL OR length(bio) <= 280),
  ADD CONSTRAINT participant_profiles_skills_chk CHECK (public.tekron_valid_profile_tags(skills)),
  ADD CONSTRAINT participant_profiles_interests_chk CHECK (public.tekron_valid_profile_tags(interests)),
  ADD CONSTRAINT participant_profiles_instagram_url_chk CHECK (instagram_url IS NULL OR (length(instagram_url) <= 300 AND instagram_url ~* '^https://')),
  ADD CONSTRAINT participant_profiles_linkedin_url_chk CHECK (linkedin_url IS NULL OR (length(linkedin_url) <= 300 AND linkedin_url ~* '^https://')),
  ADD CONSTRAINT participant_profiles_github_url_chk CHECK (github_url IS NULL OR (length(github_url) <= 300 AND github_url ~* '^https://')),
  ADD CONSTRAINT participant_profiles_portfolio_url_chk CHECK (portfolio_url IS NULL OR (length(portfolio_url) <= 300 AND portfolio_url ~* '^https?://'));

-- Enforce public_token immutability at the database layer (even for direct SQL updates).
CREATE OR REPLACE FUNCTION public.tekron_prevent_public_token_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NEW.public_token IS DISTINCT FROM OLD.public_token THEN
    RAISE EXCEPTION 'public_token is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_participant_profiles_immutable_token
  BEFORE UPDATE OF public_token ON public.participant_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.tekron_prevent_public_token_change();

-- Narrowly scoped public profile lookup for unauthenticated QR/link opens.
-- Exposes ONLY the approved Fixed Decision #1 fields; NEVER exposes email, phone, user_id,
-- internal flags, terms metadata, registrations, schedule, points, or certificates.
-- Users with deleted_at IS NOT NULL return zero rows.
CREATE OR REPLACE FUNCTION public.tekron_get_public_profile(p_token text)
RETURNS TABLE (
  public_token text,
  full_name text,
  photo_url text,
  college text,
  branch text,
  academic_year text,
  bio text,
  skills text[],
  interests text[],
  instagram_url text,
  linkedin_url text,
  github_url text,
  portfolio_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT
    pp.public_token,
    u.full_name,
    COALESCE(NULLIF(pp.photo_url, ''), u.avatar_url) AS photo_url,
    COALESCE(o.name, NULLIF(pp.organisation_raw, '')) AS college,
    pp.branch,
    pp.academic_year,
    pp.bio,
    pp.skills,
    pp.interests,
    pp.instagram_url,
    pp.linkedin_url,
    pp.github_url,
    pp.portfolio_url
  FROM public.participant_profiles pp
  JOIN public.users u ON u.id = pp.user_id AND u.deleted_at IS NULL
  LEFT JOIN public.organisations o ON o.id = pp.organisation_id
  WHERE pp.public_token = p_token
    AND p_token ~ '^[a-z0-9_-]{22,64}$'
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.tekron_get_public_profile(text) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_get_public_profile(text) TO nst_app;

COMMIT;
