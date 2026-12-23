-- Persist the receipt before contacting the gateway. An ambiguous outcome
-- remains visible to reconciliation and blocks further orders for this hold.
CREATE TABLE public.payment_order_reservations (
  registration_id uuid PRIMARY KEY REFERENCES public.event_registrations(id) ON DELETE CASCADE ON UPDATE CASCADE,
  receipt uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  gateway text NOT NULL,
  is_test boolean NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_order_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_order_reservations FROM PUBLIC, nst_app, nst_worker;
GRANT SELECT, INSERT, DELETE ON public.payment_order_reservations TO nst_app;
CREATE POLICY own_order_read ON public.payment_order_reservations FOR SELECT TO nst_app
  USING (EXISTS (SELECT FROM public.event_registrations r WHERE r.id = registration_id AND r.user_id = public.current_user_id()));
CREATE POLICY own_order_reserve ON public.payment_order_reservations FOR INSERT TO nst_app
  WITH CHECK (EXISTS (SELECT FROM public.event_registrations r WHERE r.id = registration_id
    AND r.user_id = public.current_user_id() AND r.registration_status = 'PENDING_PAYMENT'
    AND r.deleted_at IS NULL AND r.price_quoted_paise = amount_paise));
CREATE POLICY own_order_finish ON public.payment_order_reservations FOR DELETE TO nst_app
  USING (EXISTS (SELECT FROM public.payments p JOIN public.event_registrations r ON r.id = p.registration_id
    WHERE p.registration_id = payment_order_reservations.registration_id
    AND p.idempotency_key = payment_order_reservations.idempotency_key AND r.user_id = public.current_user_id()));
