-- Tekron 3.0 Milestone 9: Extend aggregate-only tekron_event_checked_in_count
-- to also allow active HEADs for their OWN department's events only.
-- Zero PII exposed; cross-department events still return 0.

CREATE OR REPLACE FUNCTION public.tekron_event_checked_in_count(p_event_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COUNT(*)::int
  FROM public.event_registrations r
  JOIN public.events e ON e.id = r.event_id
  WHERE r.event_id = p_event_id
    AND r.deleted_at IS NULL
    AND r.checked_in_at IS NOT NULL
    AND (
      public.is_src(e.fest_id)
      OR EXISTS (
        SELECT 1 FROM public.fest_members fm
        WHERE fm.fest_id = e.fest_id
          AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND fm.active = true
          AND fm.fest_role = 'HEAD'
          AND fm.department_id = e.department_id
      )
    );
$$;
