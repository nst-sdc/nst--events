-- Support ticket conversation workflow: persistent participant & staff messages
-- with strict RLS scoping (receipt token for participants, active fest support
-- staff for staff).

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('PARTICIPANT', 'STAFF')),
  sender_user_id uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  sender_label text NOT NULL,
  body text NOT NULL CHECK (char_length(btrim(body)) >= 1 AND char_length(body) <= 2000),
  created_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS support_ticket_messages_ticket_created_idx
  ON public.support_ticket_messages (ticket_id, created_at ASC, id ASC);

ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.support_ticket_messages TO nst_app;

DROP POLICY IF EXISTS support_ticket_messages_receipt_select ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_receipt_select ON public.support_ticket_messages
  FOR SELECT TO nst_app
  USING (
    EXISTS (
      SELECT 1
      FROM public.support_tickets t
      WHERE t.id = support_ticket_messages.ticket_id
        AND NULLIF(current_setting('app.support_receipt', true), '') IS NOT NULL
        AND t.access_token = current_setting('app.support_receipt', true)
    )
  );

DROP POLICY IF EXISTS support_ticket_messages_receipt_insert ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_receipt_insert ON public.support_ticket_messages
  FOR INSERT TO nst_app
  WITH CHECK (
    sender_type = 'PARTICIPANT'
    AND EXISTS (
      SELECT 1
      FROM public.support_tickets t
      WHERE t.id = support_ticket_messages.ticket_id
        AND NULLIF(current_setting('app.support_receipt', true), '') IS NOT NULL
        AND t.access_token = current_setting('app.support_receipt', true)
    )
  );

DROP POLICY IF EXISTS support_ticket_messages_staff_select ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_staff_select ON public.support_ticket_messages
  FOR SELECT TO nst_app
  USING (
    EXISTS (
      SELECT 1
      FROM public.support_tickets t
      JOIN public.fest_members fm ON fm.fest_id = t.fest_id
      WHERE t.id = support_ticket_messages.ticket_id
        AND fm.user_id = public.current_user_id()
        AND fm.active = true
        AND fm.fest_role::text IN ('SRC', 'SRC_2YR', 'SRC_1YR', 'HEAD', 'SUBHEAD')
    )
  );

DROP POLICY IF EXISTS support_ticket_messages_staff_insert ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_staff_insert ON public.support_ticket_messages
  FOR INSERT TO nst_app
  WITH CHECK (
    sender_type = 'STAFF'
    AND sender_user_id = public.current_user_id()
    AND EXISTS (
      SELECT 1
      FROM public.support_tickets t
      JOIN public.fest_members fm ON fm.fest_id = t.fest_id
      WHERE t.id = support_ticket_messages.ticket_id
        AND fm.user_id = public.current_user_id()
        AND fm.active = true
        AND fm.fest_role::text IN ('SRC', 'SRC_2YR', 'SRC_1YR', 'HEAD', 'SUBHEAD')
    )
  );

