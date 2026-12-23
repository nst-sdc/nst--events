-- Anonymous reporters may read only the ticket matching their transaction-local receipt.
CREATE POLICY support_tickets_receipt ON public.support_tickets FOR SELECT TO nst_app
USING (access_token = NULLIF(current_setting('app.support_receipt',true),''));

CREATE POLICY support_tickets_create ON public.support_tickets FOR INSERT TO nst_app
WITH CHECK (
  access_token = NULLIF(current_setting('app.support_receipt',true),'')
  AND user_id IS NOT DISTINCT FROM public.current_user_id()
  AND status = 'OPEN' AND assigned_to IS NULL
  AND (event_id IS NULL OR EXISTS (
    SELECT 1 FROM public.events e WHERE e.id = support_tickets.event_id
      AND e.fest_id = support_tickets.fest_id AND e.deleted_at IS NULL
  ))
);
