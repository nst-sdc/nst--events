-- Revoke default PUBLIC EXECUTE on SECURITY DEFINER trigger functions so nst_worker
-- cannot invoke them directly (PostgreSQL invokes triggers as the table owner).
REVOKE ALL ON FUNCTION public.hackathon_guard_checkin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.hackathon_guard_handover() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tekron_publish_registration() FROM PUBLIC;
