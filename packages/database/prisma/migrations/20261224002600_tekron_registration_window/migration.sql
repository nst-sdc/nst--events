-- The stored state is the operator switch. A scheduled window never
-- reopens a manually closed event. All bounds are absolute instants.
CREATE FUNCTION public.tekron_effective_state(
    configured public."TekronRegState", visibility public."TekronEventVisibility",
    opens timestamptz, closes timestamptz, ends timestamptz
) RETURNS public."TekronRegState"
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN visibility IS DISTINCT FROM 'PUBLISHED' OR ends <= statement_timestamp()
      OR closes <= statement_timestamp() OR configured='CLOSED' THEN 'CLOSED'::public."TekronRegState"
    WHEN opens > statement_timestamp() THEN 'SCHEDULED'::public."TekronRegState"
    ELSE configured
  END
$$;
