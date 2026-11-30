-- Least-privilege hardening: apps/worker never invokes legacy public.get_team_members(uuid).
-- Revokes pre-existing historical EXECUTE grant from nst_worker (and PUBLIC) while preserving nst_app.
REVOKE ALL ON FUNCTION public.get_team_members(uuid) FROM PUBLIC, nst_worker;
GRANT EXECUTE ON FUNCTION public.get_team_members(uuid) TO nst_app;

