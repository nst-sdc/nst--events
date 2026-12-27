-- Execute in a transaction that will be rolled back by the test harness.
DO $$
DECLARE
    fest uuid;
    dept uuid := gen_random_uuid();
    ev uuid := gen_random_uuid();
    coordinator uuid := gen_random_uuid();
    lead uuid := gen_random_uuid();
    volunteer uuid := gen_random_uuid();
    visitor uuid := gen_random_uuid();
    waiting uuid := gen_random_uuid();
    reg uuid := gen_random_uuid();
    queued uuid := gen_random_uuid();
    notice uuid := gen_random_uuid();
    person uuid;
BEGIN
    INSERT INTO fests(slug,name,starts_at,ends_at,venue)
        VALUES('tekron','Tekron',now(),now()+interval '2 days','Campus')
        ON CONFLICT (slug) DO NOTHING;
    SELECT id INTO STRICT fest FROM fests WHERE slug='tekron';
    INSERT INTO departments(id,fest_id,name,slug) VALUES(dept,fest,'Staff regression',dept::text);
    FOREACH person IN ARRAY ARRAY[coordinator,lead,volunteer,visitor,waiting] LOOP
        INSERT INTO users(id,google_sub,email,full_name,global_role)
            VALUES(person,person::text,person||'@example.com','Staff test','PARTICIPANT');
    END LOOP;
    INSERT INTO fest_members(fest_id,email,user_id,fest_role,department_id) VALUES
        (fest,coordinator||'@example.com',coordinator,'SRC',NULL),
        (fest,lead||'@example.com',lead,'HEAD',dept),
        (fest,volunteer||'@example.com',volunteer,'VOLUNTEER',dept);
    INSERT INTO events(id,fest_id,department_id,title,start_time,end_time,event_type,created_by,
                       state,fest_visibility,max_capacity,max_participants)
        VALUES(ev,fest,dept,'Staff test',now(),now()+interval '1 hour','WORKSHOP',lead,'PUBLISHED','PUBLISHED',2,2);
    INSERT INTO event_registrations(id,event_id,user_id,registration_status,waitlist_position) VALUES
        (reg,ev,visitor,'REGISTERED',NULL),(queued,ev,waiting,'WAITLISTED',1);

    SET LOCAL ROLE nst_app;
    PERFORM set_config('app.user_id',lead::text,true);
    INSERT INTO staff_operations(id,fest_id,department_id,author_id,kind,title,detail)
        VALUES(notice,fest,dept,lead,'NOTICE','Gate open','');
    PERFORM public.tekron_set_gate_access(ev,volunteer,true,false,now()+interval '1 hour');
    IF NOT public.tekron_review_entry(ev,reg,'REQUEST_BLOCK','Review admission')
       OR public.tekron_review_entry(ev,reg,'APPROVE_BLOCK','') THEN
        RAISE EXCEPTION 'Entry restriction must require a second manager';
    END IF;
    PERFORM set_config('app.user_id',volunteer::text,true);
    INSERT INTO staff_operation_reads(operation_id,user_id) VALUES(notice,volunteer);
    IF NOT public.tekron_gate_allowed(ev,'scan') OR public.tekron_gate_allowed(ev,'swag')
       OR EXISTS (SELECT FROM public.tekron_desk_rows(ev)) THEN
        RAISE EXCEPTION 'Gate access leaked beyond the assigned permission';
    END IF;
    PERFORM set_config('app.user_id',visitor::text,true);
    IF EXISTS(SELECT FROM staff_operations WHERE id=notice) THEN
        RAISE EXCEPTION 'Non-staff member saw a staff notice';
    END IF;
    PERFORM set_config('app.user_id',coordinator::text,true);
    IF NOT public.tekron_review_entry(ev,reg,'APPROVE_BLOCK','') THEN
        RAISE EXCEPTION 'Second manager could not approve restriction';
    END IF;
    RESET ROLE;
    IF NOT EXISTS(SELECT FROM notifications WHERE user_id=volunteer AND type='TEKRON_STAFF') THEN
        RAISE EXCEPTION 'Missing staff notification';
    END IF;
    BEGIN
        INSERT INTO check_ins(event_id,user_id,registration_id,method,by_user_id)
            VALUES(ev,visitor,reg,'QR',volunteer);
        RAISE EXCEPTION 'Entry restriction not enforced';
    EXCEPTION WHEN SQLSTATE 'P1002' THEN NULL;
    END;
    PERFORM public.tekron_review_entry(ev,reg,'CLEAR_BLOCK','');
    INSERT INTO check_ins(event_id,user_id,registration_id,method,by_user_id)
        VALUES(ev,visitor,reg,'QR',volunteer);
    UPDATE event_registrations SET checked_in_at=now() WHERE id=reg;
    SET LOCAL ROLE nst_app;
    IF NOT public.tekron_desk_record(ev,reg,'MEAL') OR public.tekron_desk_record(ev,reg,'MEAL') THEN
        RAISE EXCEPTION 'Meal redemption must be single-use';
    END IF;
    IF NOT public.tekron_desk_record(ev,reg,'EXIT') OR public.tekron_desk_record(ev,reg,'EXIT') THEN
        RAISE EXCEPTION 'Exit must be single-use';
    END IF;
    IF NOT public.tekron_desk_record(ev,queued,'PROMOTE') OR NOT public.tekron_desk_record(ev,reg,'RESEND')
       OR public.tekron_desk_record(ev,reg,'RESEND') THEN
        RAISE EXCEPTION 'Invalid waitlist or confirmation state';
    END IF;
    IF NOT EXISTS(SELECT FROM public.tekron_desk_rows(ev) r WHERE r.reg=queued AND r.status='REGISTERED') THEN
        RAISE EXCEPTION 'Promoted participant absent from desk';
    END IF;
    RESET ROLE;
    UPDATE fest_members SET active=false WHERE user_id=volunteer;
    PERFORM set_config('app.user_id',volunteer::text,true);
    IF public.tekron_gate_allowed(ev,'scan') THEN
        RAISE EXCEPTION 'Revoked staff member retained gate access';
    END IF;
END $$;
