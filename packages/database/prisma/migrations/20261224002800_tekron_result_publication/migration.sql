BEGIN;
-- Only active SRC and own-department HEAD can prepare or publish results.
CREATE POLICY result_lead_read ON public.fest_results FOR SELECT TO nst_app
 USING (public.tekron_event_lead(event_id));
CREATE POLICY result_lead_create ON public.fest_results FOR INSERT TO nst_app
 WITH CHECK (status='DRAFT' AND public.tekron_event_lead(event_id));
CREATE POLICY result_lead_update ON public.fest_results FOR UPDATE TO nst_app
 USING (public.tekron_event_lead(event_id))
 WITH CHECK (public.tekron_event_lead(event_id) AND (status<>'PUBLISHED' OR published_by=public.current_user_id()));
CREATE POLICY entry_lead_read ON public.fest_result_entries FOR SELECT TO nst_app
 USING (EXISTS(SELECT FROM public.fest_results f WHERE f.id=result_id AND public.tekron_event_lead(f.event_id)));
CREATE POLICY entry_lead_insert ON public.fest_result_entries FOR INSERT TO nst_app
 WITH CHECK (EXISTS(SELECT FROM public.fest_results f WHERE f.id=result_id AND f.status='DRAFT' AND public.tekron_event_lead(f.event_id)));
CREATE POLICY entry_lead_delete ON public.fest_result_entries FOR DELETE TO nst_app
 USING (EXISTS(SELECT FROM public.fest_results f WHERE f.id=result_id AND f.status='DRAFT' AND public.tekron_event_lead(f.event_id)));
CREATE POLICY entry_lead_handover ON public.fest_result_entries FOR UPDATE TO nst_app
 USING (EXISTS(SELECT FROM public.fest_results f WHERE f.id=result_id AND f.status='PUBLISHED' AND public.tekron_event_lead(f.event_id)))
 WITH CHECK (EXISTS(SELECT FROM public.fest_results f WHERE f.id=result_id AND f.status='PUBLISHED' AND public.tekron_event_lead(f.event_id)));
REVOKE UPDATE ON public.fest_result_entries FROM nst_app;
GRANT UPDATE(prize_handed_over,handover_at,handover_by,handover_note) ON public.fest_result_entries TO nst_app;

CREATE FUNCTION public.tekron_result_attendees(ev uuid)
RETURNS TABLE (user_id uuid,team_id uuid,full_name text,email text,team_name text,join_code text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT c.user_id,r.team_id,u.full_name,u.email,t.name,t.join_code FROM public.check_ins c
 JOIN public.event_registrations r ON r.id=c.registration_id AND r.user_id=c.user_id AND r.event_id=c.event_id
 JOIN public.users u ON u.id=c.user_id AND u.deleted_at IS NULL
 LEFT JOIN public.teams t ON t.id=r.team_id AND t.event_id=c.event_id
 WHERE c.event_id=ev AND public.tekron_event_lead(ev) AND r.deleted_at IS NULL AND r.registration_status='REGISTERED';
$$;

-- Derive grants from saved results and current attendance, never from a caller-supplied point total.
CREATE FUNCTION public.tekron_apply_final(rid uuid, reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE ev uuid; withdrawn boolean;
BEGIN
 SELECT event_id,status='WITHDRAWN' INTO ev,withdrawn FROM public.fest_results
 WHERE id=rid AND kind='FINAL' AND status IN ('PUBLISHED','WITHDRAWN') AND public.tekron_event_lead(event_id) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Final result unavailable' USING ERRCODE='42501'; END IF;
 DELETE FROM public.points_ledger WHERE event_id=ev AND source='RESULT';
 UPDATE public.certificates SET revoked_at=now(),revoked_by=public.current_user_id(),revoke_reason=reason
   WHERE event_id=ev AND kind='WINNER' AND revoked_at IS NULL;
 IF withdrawn THEN RETURN; END IF;
 WITH winners AS (
   SELECT a.user_id,a.full_name,coalesce(nullif(e.label,''),'Winner') AS label,e.points_awarded
   FROM public.fest_result_entries e JOIN public.tekron_result_attendees(ev) a
     ON a.user_id=e.user_id OR a.team_id=e.team_id WHERE e.result_id=rid
 ), awards AS (
   INSERT INTO public.points_ledger(event_id,user_id,source,points,result_id)
     SELECT ev,user_id,'RESULT',points_awarded,rid FROM winners WHERE points_awarded>0
 )
 INSERT INTO public.certificates(event_id,user_id,kind,placement_label,name_snapshot,issued_at)
   SELECT ev,user_id,'WINNER',label,full_name,now() FROM winners
   ON CONFLICT(event_id,user_id,kind) DO UPDATE SET placement_label=EXCLUDED.placement_label,
     name_snapshot=EXCLUDED.name_snapshot,issued_at=now(),revoked_at=NULL,revoked_by=NULL,revoke_reason=NULL;
END
$$;

CREATE FUNCTION public.tekron_public_scores(fest uuid)
RETURNS TABLE (user_id uuid,full_name text,organisation_name text,is_internal boolean,total_points bigint,events_entered bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT pl.user_id,u.full_name,coalesce(o.name,p.organisation_raw,'Independent'),coalesce(p.is_internal,false),
        sum(pl.points)::bigint,count(DISTINCT pl.event_id)
 FROM public.points_ledger pl JOIN public.users u ON u.id=pl.user_id
 LEFT JOIN public.participant_profiles p ON p.user_id=u.id LEFT JOIN public.organisations o ON o.id=p.organisation_id
 JOIN public.events e ON e.id=pl.event_id JOIN public.fests f ON f.id=e.fest_id
 WHERE e.fest_id=fest AND f.status='PUBLISHED' AND e.fest_visibility IN ('PUBLISHED','ENDED')
   AND e.deleted_at IS NULL AND u.deleted_at IS NULL
 GROUP BY pl.user_id,u.full_name,o.name,p.organisation_raw,p.is_internal;
$$;
REVOKE ALL ON FUNCTION public.tekron_result_attendees(uuid),public.tekron_apply_final(uuid,text),
 public.tekron_public_scores(uuid) FROM PUBLIC,nst_worker;
GRANT EXECUTE ON FUNCTION public.tekron_result_attendees(uuid),public.tekron_apply_final(uuid,text),
 public.tekron_public_scores(uuid) TO nst_app;
COMMIT;
