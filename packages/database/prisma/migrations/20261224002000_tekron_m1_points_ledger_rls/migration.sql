-- Tekron M1 Critical Fix: Scoped RLS write policies on points_ledger.
-- Previously only points_ledger_read existed, causing SRC adjustPoints and
-- check-in PARTICIPATION awards to fail with RLS_DENIED under nst_app.

DROP POLICY IF EXISTS "points_ledger_src_write" ON "points_ledger";
CREATE POLICY "points_ledger_src_write" ON "points_ledger"
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = points_ledger.event_id
        AND public.is_src(e.fest_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = points_ledger.event_id
        AND public.is_src(e.fest_id)
    )
  );

DROP POLICY IF EXISTS "points_ledger_checkin_participation_insert" ON "points_ledger";
CREATE POLICY "points_ledger_checkin_participation_insert" ON "points_ledger"
  FOR INSERT
  WITH CHECK (
    source = 'PARTICIPATION'
    AND EXISTS (
      SELECT 1 FROM public.event_staff es
      WHERE es.event_id = points_ledger.event_id
        AND es.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND es.can_checkin = true
        AND es.active = true
    )
  );

DROP POLICY IF EXISTS "points_ledger_checkin_participation_delete" ON "points_ledger";
CREATE POLICY "points_ledger_checkin_participation_delete" ON "points_ledger"
  FOR DELETE
  USING (
    source = 'PARTICIPATION'
    AND EXISTS (
      SELECT 1 FROM public.event_staff es
      WHERE es.event_id = points_ledger.event_id
        AND es.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND es.can_checkin = true
        AND es.active = true
    )
  );
