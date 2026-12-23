BEGIN;
-- Authenticated onboarding may suggest a school or reuse a visible match.
-- The owner is derived from the caller and existing records cannot be renamed.
CREATE FUNCTION public.tekron_profile_organisation(display_name text, canonical text)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 INSERT INTO public.organisations AS o (name,normalized_name,created_by)
 SELECT btrim(display_name),canonical,u.id FROM public.users u
 WHERE u.id=public.current_user_id() AND u.deleted_at IS NULL
   AND length(btrim(display_name)) BETWEEN 1 AND 120 AND length(btrim(canonical)) BETWEEN 1 AND 120
 ON CONFLICT (normalized_name) DO UPDATE SET use_count=o.use_count+1,updated_at=now()
   WHERE NOT o.hidden AND o.alias_of_id IS NULL
 RETURNING o.id
$$;
REVOKE ALL ON FUNCTION public.tekron_profile_organisation(text,text) FROM PUBLIC,nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_profile_organisation(text,text) TO nst_app;
COMMIT;
