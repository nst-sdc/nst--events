-- Tekron 3.0 Prompt 6.6: Allow nst_worker to use audit_logs_id_seq for refund audit log inserts.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nst_worker')
     AND EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = 'public' AND c.relname = 'audit_logs_id_seq' AND c.relkind = 'S') THEN
    GRANT USAGE, SELECT ON SEQUENCE public.audit_logs_id_seq TO "nst_worker";
  END IF;
END
$$;
