BEGIN;
ALTER TABLE public.hackathon_campuses ADD COLUMN no_award_reason text;
-- Return only the decision. Timer operators need no access to individual appeals or entries.
CREATE FUNCTION public.hackathon_stage_ready(cid uuid,next_stage text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(public.hackathon_scope(c.id,ARRAY['HEAD','SUBHEAD']) AND (CASE next_stage WHEN 'SHORTLISTED' THEN e.r2_confirm_by>now() AND EXISTS(SELECT FROM public.fest_results WHERE event_id=c.event_id AND status='PUBLISHED' AND kind='SHORTLIST')
WHEN 'COMPLETED' THEN EXISTS(SELECT FROM public.fest_results WHERE event_id=c.event_id AND status='PUBLISHED' AND kind='FINAL')
WHEN 'CHECKIN' THEN EXISTS(SELECT FROM public.fest_results f WHERE f.event_id=c.event_id AND f.status='PUBLISHED' AND f.kind='SHORTLIST' AND now()>=f.published_at+make_interval(mins=>e.appeal_window_minutes)) AND NOT EXISTS(SELECT FROM public.hackathon_appeals WHERE campus_id=c.id AND status IN ('OPEN','REVIEWING'))
AND NOT EXISTS(SELECT FROM public.hackathon_team_meta WHERE campus_id=c.id AND track_status IN ('SHORTLISTED','BYPASSED_DIRECT') AND coalesce(reserve_until,e.r2_confirm_by)>now())
AND EXISTS(SELECT FROM public.hackathon_team_meta WHERE campus_id=c.id AND track_status='R2_CONFIRMED')
WHEN 'R1_EVAL' THEN (e.r1_closes_at IS NULL OR now()>=e.r1_closes_at) AND EXISTS(SELECT FROM public.hackathon_submissions WHERE campus_id=c.id AND round='ROUND_1_PPT' AND status IN ('SUBMITTED','LOCKED','LATE')) AND NOT EXISTS(SELECT FROM public.hackathon_submissions WHERE campus_id=c.id AND status='DRAFT' AND late_allowed_until>now())
WHEN 'DEMOS' THEN now()>=least(c.phase_ends_at,c.hackathon_ends_at,c.hackathon_starts_at+interval '510 minutes') AND NOT EXISTS(SELECT FROM public.hackathon_submissions WHERE campus_id=c.id AND status='DRAFT' AND round='ROUND_2_FINAL' AND late_allowed_until>now()) AND EXISTS(SELECT FROM public.hackathon_submissions WHERE campus_id=c.id AND round='ROUND_2_FINAL' AND status IN ('SUBMITTED','LOCKED','LATE'))
ELSE true END
),false)
 FROM public.hackathon_campuses c JOIN public.hackathon_editions e ON c.edition_id=e.id
 WHERE c.id=cid AND e.status='ACTIVE'
$$;
REVOKE ALL ON FUNCTION public.hackathon_stage_ready(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hackathon_stage_ready(uuid,text) TO nst_app;
CREATE OR REPLACE FUNCTION public.hackathon_public_winners(p_slug text) RETURNS TABLE(code text, display_name text, team_id uuid, team_name text, placement integer, label text, prize_note text, published_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT c.code,c.display_name,t.id,t.name,fre.placement,coalesce(fre.label,''),coalesce(fre.prize_note,''),fr.published_at
 FROM public.hackathon_editions e JOIN public.hackathon_campuses c ON c.edition_id=e.id
 JOIN public.events ev ON ev.id=c.event_id AND ev.deleted_at IS NULL AND ev.fest_visibility IN ('PUBLISHED','ENDED')
 JOIN public.fest_results fr ON fr.event_id=c.event_id AND fr.kind='FINAL' AND fr.status='PUBLISHED'
 JOIN public.fest_result_entries fre ON fre.result_id=fr.id JOIN public.teams t ON t.id=fre.team_id AND t.event_id=c.event_id
 WHERE e.slug=p_slug AND e.status IN ('ACTIVE','ARCHIVED') AND t.deleted_at IS NULL ORDER BY c.sort_order,fre.placement NULLS LAST;
$$;
CREATE OR REPLACE FUNCTION public.hackathon_broadcast_users(eid uuid, cid uuid, aud text) RETURNS TABLE(user_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 WITH campuses AS (
   SELECT c.id,c.event_id,e.fest_id,ev.department_id FROM public.hackathon_campuses c
   JOIN public.hackathon_editions e ON e.id=c.edition_id JOIN public.events ev ON ev.id=c.event_id AND ev.fest_id=e.fest_id
   WHERE e.id=eid AND (cid IS NULL OR c.id=cid)
   AND (public.is_src(e.fest_id) OR (cid IS NOT NULL AND public.hackathon_scope(cid,ARRAY['HEAD'])))
 )
 SELECT r.user_id FROM campuses c JOIN public.event_registrations r ON r.event_id=c.event_id
 LEFT JOIN public.hackathon_team_meta m ON m.team_id=r.team_id
 LEFT JOIN public.hackathon_submissions s ON s.team_id=r.team_id AND s.round='ROUND_1_PPT'
 WHERE r.deleted_at IS NULL AND r.registration_status='REGISTERED' AND (
 aud='ALL_REGISTERED' OR (aud='NO_PPT_YET' AND m.direct_entry_approved_at IS NULL AND (s.id IS NULL OR s.status='DRAFT'))
 OR (aud='R1_SUBMITTED' AND s.status IN ('SUBMITTED','LOCKED','LATE'))
 OR (aud='SHORTLISTED' AND m.track_status IN ('SHORTLISTED','BYPASSED_DIRECT','R2_CONFIRMED','R2_CHECKED_IN','FINAL_SUBMITTED','WINNER'))
 OR (aud='R2_CONFIRMED' AND m.track_status IN ('R2_CONFIRMED','R2_CHECKED_IN','FINAL_SUBMITTED','WINNER'))
 OR (aud='NOT_FINAL_SUBMITTED' AND m.track_status IN ('R2_CONFIRMED','R2_CHECKED_IN'))
 OR (aud='WINNERS' AND m.track_status='WINNER'))
 UNION SELECT a.user_id FROM campuses c JOIN public.hackathon_judge_assignments a ON a.campus_id=c.id
 WHERE aud='JUDGES' AND public.hackathon_active_judge(a.id)
 UNION SELECT fm.user_id FROM campuses c JOIN public.fest_members fm ON fm.department_id=c.department_id AND fm.fest_id=c.fest_id
 WHERE fm.active AND fm.user_id IS NOT NULL AND ((aud='MENTORS' AND fm.fest_role::text='MENTOR') OR
 (aud='LOCAL_STAFF' AND fm.fest_role::text IN ('HEAD','SUBHEAD','VOLUNTEER','CAMPUS_REP','FACULTY_COORDINATOR')));
$$;
COMMIT;
