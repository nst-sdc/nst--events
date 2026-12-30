-- NST x Tekron Inter-Campus Agentic AI Hackathon (Full Schema)
-- Separate dynamic campuses (RU, Pune, Bangalore, Hyderabad), URL-only submissions,
-- multi-judge rubric evaluations (per-field atomic saves + isolated score audit),
-- twist reveal, appeals, 12-hr hack-day ops (meals, mentor queue, demo slots),
-- SRC-approved direct-entry bypass, winner logistics, rep reports, and broadcasts.

-- Enum extensions must execute outside explicit transactions when followed by DDL.
ALTER TYPE public."FestRole" ADD VALUE IF NOT EXISTS 'JUDGE';
ALTER TYPE public."FestRole" ADD VALUE IF NOT EXISTS 'MENTOR';
ALTER TYPE public."FestRole" ADD VALUE IF NOT EXISTS 'FACULTY_COORDINATOR';
ALTER TYPE public."FestRole" ADD VALUE IF NOT EXISTS 'CAMPUS_REP';

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Editions, Campuses, Problem Statements, Participants & Team Metadata
-- ---------------------------------------------------------------------------

CREATE TABLE public.hackathon_editions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fest_id uuid NOT NULL REFERENCES public.fests(id) ON DELETE RESTRICT,
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 3 AND 160),
    theme text NOT NULL DEFAULT 'Agentic AI',
    description text NOT NULL DEFAULT '',
    team_min integer NOT NULL DEFAULT 3 CHECK (team_min >= 1),
    team_max integer NOT NULL DEFAULT 4 CHECK (team_max >= team_min),
    reg_opens_at timestamptz,
    reg_closes_at timestamptz,
    r1_opens_at timestamptz,
    r1_closes_at timestamptz,
    r1_eval_opens_at timestamptz,
    r1_eval_closes_at timestamptz,
    r2_confirm_by timestamptz,
    logistics_cutoff_at timestamptz,
    CHECK (reg_opens_at < reg_closes_at),
    CHECK (r1_opens_at < r1_closes_at),
    CHECK (r1_eval_opens_at < r1_eval_closes_at),
    allow_late_r1 boolean NOT NULL DEFAULT false,
    blind_judging_r1 boolean NOT NULL DEFAULT true,
    blind_judging_r2 boolean NOT NULL DEFAULT false,
    appeal_window_minutes integer NOT NULL DEFAULT 120 CHECK (appeal_window_minutes >= 0),
    third_judge_diff_threshold numeric(5,2) NOT NULL DEFAULT 20.00 CHECK (third_judge_diff_threshold > 0),
    status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ACTIVE','ARCHIVED')),
    created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.hackathon_campuses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_id uuid NOT NULL REFERENCES public.hackathon_editions(id) ON DELETE CASCADE,
    event_id uuid NOT NULL UNIQUE REFERENCES public.events(id) ON DELETE RESTRICT,
    code text NOT NULL CHECK (code ~ '^[a-z0-9_-]+$'),
    display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 100),
    email_domains text[] NOT NULL DEFAULT '{}',
    is_outstation boolean NOT NULL DEFAULT true,
    shortlist_target_min integer NOT NULL DEFAULT 10 CHECK (shortlist_target_min >= 1),
    shortlist_target_max integer NOT NULL DEFAULT 15 CHECK (shortlist_target_max >= shortlist_target_min),
    waitlist_limit integer NOT NULL DEFAULT 5 CHECK (waitlist_limit >= 0),
    hackathon_starts_at timestamptz,
    hackathon_ends_at timestamptz,
    current_phase text NOT NULL DEFAULT 'REGISTRATION' CHECK (
        current_phase IN (
            'REGISTRATION','R1_SUBMISSION','R1_EVAL','SHORTLISTED',
            'CHECKIN','OPENING','PS_BRIEFING','HACKING',
            'FINAL_SUBMISSION','DEMOS','JUDGING','COMPLETED'
        )
    ),
    phase_started_at timestamptz,
    phase_ends_at timestamptz,
    phase_paused_at timestamptz,
    phase_paused_remaining_sec integer,
    require_shortlist_for_checkin boolean NOT NULL DEFAULT true,
    ps_locked boolean NOT NULL DEFAULT false,
    lead_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
    faculty_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
    rep_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (edition_id, code)
);
CREATE INDEX hackathon_campuses_edition_idx ON public.hackathon_campuses(edition_id, sort_order);

CREATE TABLE public.hackathon_participants (
    edition_id uuid NOT NULL REFERENCES public.hackathon_editions(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE RESTRICT,
    roll_no text NOT NULL CHECK (char_length(btrim(roll_no)) BETWEEN 2 AND 40),
    phone text NOT NULL DEFAULT '',
    verified_at timestamptz,
    verified_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (edition_id, user_id),
    UNIQUE (campus_id, roll_no)
);
CREATE INDEX hackathon_participants_campus_idx ON public.hackathon_participants(campus_id);

CREATE TABLE public.hackathon_problem_statements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_id uuid NOT NULL REFERENCES public.hackathon_editions(id) ON DELETE CASCADE,
    code text NOT NULL CHECK (char_length(btrim(code)) BETWEEN 2 AND 30),
    domain text NOT NULL CHECK (char_length(btrim(domain)) BETWEEN 2 AND 100),
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 160),
    description text NOT NULL DEFAULT '',
    demo_test text NOT NULL DEFAULT '',
    expected_capabilities text[] NOT NULL DEFAULT '{}',
    api_guidelines text NOT NULL DEFAULT '',
    max_teams_per_campus integer CHECK (max_teams_per_campus IS NULL OR max_teams_per_campus > 0),
    active boolean NOT NULL DEFAULT true,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (edition_id, code)
);
CREATE INDEX hackathon_ps_edition_idx ON public.hackathon_problem_statements(edition_id, sort_order);

CREATE TABLE public.hackathon_team_meta (
    team_id uuid PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
    edition_id uuid NOT NULL REFERENCES public.hackathon_editions(id) ON DELETE CASCADE,
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE RESTRICT,
    problem_statement_id uuid REFERENCES public.hackathon_problem_statements(id) ON DELETE SET NULL,
    ps_selected_at timestamptz,
    ps_locked boolean NOT NULL DEFAULT false,
    track_status text NOT NULL DEFAULT 'FORMING' CHECK (
        track_status IN (
            'FORMING','REGISTERED','R1_SUBMITTED','BYPASSED_DIRECT',
            'SHORTLISTED','WAITLISTED','R2_CONFIRMED','R2_DECLINED',
            'R2_CHECKED_IN','FINAL_SUBMITTED','DISQUALIFIED','WINNER'
        )
    ),
    direct_entry_reason text,
    direct_entry_approved_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    direct_entry_approved_at timestamptz,
    dq_reason text,
    dq_campus_approved_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    dq_central_approved_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    r2_confirmed_at timestamptz,
    r2_confirmed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    demo_slot_order integer,
    demo_starts_at timestamptz,
    demo_ends_at timestamptz,
    demo_room text,
    demo_panel_id uuid,
    id_verified_at timestamptz,
    id_verified_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    api_credit_ref text,
    api_credit_issued_at timestamptz,
    version integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hackathon_team_meta_campus_status_idx ON public.hackathon_team_meta(campus_id, track_status);

-- ---------------------------------------------------------------------------
-- 2. URL-Only Submissions (Round 1 PPT & Round 2 Final Project)
-- ---------------------------------------------------------------------------

CREATE TABLE public.hackathon_submissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    edition_id uuid NOT NULL REFERENCES public.hackathon_editions(id) ON DELETE CASCADE,
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE RESTRICT,
    round text NOT NULL CHECK (round IN ('ROUND_1_PPT','ROUND_2_FINAL')),
    status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','LOCKED','LATE','FLAGGED')),
    version integer NOT NULL DEFAULT 1,
    -- Round 1 proposal fields
    problem_summary text NOT NULL DEFAULT '',
    target_users text NOT NULL DEFAULT '',
    solution_summary text NOT NULL DEFAULT '',
    agentic_approach text NOT NULL DEFAULT '',
    architecture_notes text NOT NULL DEFAULT '',
    tech_stack text[] NOT NULL DEFAULT '{}',
    impact_feasibility text NOT NULL DEFAULT '',
    assumptions text NOT NULL DEFAULT '',
    external_deck_url text CHECK (external_deck_url IS NULL OR external_deck_url = '' OR external_deck_url LIKE 'https://%'),
    -- Round 2 final project fields
    repo_url text CHECK (repo_url IS NULL OR repo_url = '' OR repo_url LIKE 'https://%'),
    commit_sha text,
    demo_url text CHECK (demo_url IS NULL OR demo_url = '' OR demo_url LIKE 'https://%'),
    video_url text CHECK (video_url IS NULL OR video_url = '' OR video_url LIKE 'https://%'),
    final_deck_url text CHECK (final_deck_url IS NULL OR final_deck_url = '' OR final_deck_url LIKE 'https://%'),
    third_party_apis_used text NOT NULL DEFAULT '',
    setup_instructions text NOT NULL DEFAULT '',
    submitted_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    submitted_at timestamptz,
    is_late boolean NOT NULL DEFAULT false,
    late_override_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    late_override_reason text,
    checklist_complete boolean NOT NULL DEFAULT false,
    locked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (team_id, round)
);
CREATE INDEX hackathon_submissions_campus_round_idx ON public.hackathon_submissions(campus_id, round, status);

-- ---------------------------------------------------------------------------
-- 3. Judging, Weighted Rubrics, COI, Multi-Judge Evaluations & Appeals
-- ---------------------------------------------------------------------------

CREATE TABLE public.hackathon_rubrics (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_id uuid NOT NULL REFERENCES public.hackathon_editions(id) ON DELETE CASCADE,
    round text NOT NULL CHECK (round IN ('ROUND_1_PPT','ROUND_2_FINAL')),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 3 AND 140),
    eligibility_rule text NOT NULL DEFAULT '',
    eligibility_short text NOT NULL DEFAULT '',
    max_score integer NOT NULL DEFAULT 5 CHECK (max_score BETWEEN 1 AND 10),
    total_marks integer NOT NULL DEFAULT 100 CHECK (total_marks > 0),
    tie_break_keys text[] NOT NULL DEFAULT '{}',
    locked boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (edition_id, round)
);

CREATE TABLE public.hackathon_rubric_criteria (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rubric_id uuid NOT NULL REFERENCES public.hackathon_rubrics(id) ON DELETE CASCADE,
    code text NOT NULL CHECK (code ~ '^[a-z0-9_]+$'),
    label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 120),
    description text NOT NULL DEFAULT '',
    level_descriptions text[] NOT NULL DEFAULT '{}',
    weight_pct numeric(5,2) NOT NULL CHECK (weight_pct > 0 AND weight_pct <= 100),
    sort_order integer NOT NULL DEFAULT 0,
    UNIQUE (rubric_id, code)
);

CREATE TABLE public.hackathon_judging_panels (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
    room text NOT NULL DEFAULT '',
    starts_at timestamptz,
    ends_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.hackathon_judge_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_id uuid NOT NULL REFERENCES public.hackathon_editions(id) ON DELETE CASCADE,
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE,
    round text NOT NULL CHECK (round IN ('ROUND_1_PPT','ROUND_2_FINAL')),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    panel_id uuid REFERENCES public.hackathon_judging_panels(id) ON DELETE SET NULL,
    is_backup boolean NOT NULL DEFAULT false,
    coi_declared boolean NOT NULL DEFAULT false,
    coi_has_conflict boolean NOT NULL DEFAULT false,
    coi_note text,
    coi_declared_at timestamptz,
    active boolean NOT NULL DEFAULT true,
    assigned_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (campus_id, round, user_id)
);
CREATE INDEX hackathon_judge_assignments_user_idx ON public.hackathon_judge_assignments(user_id, active);

CREATE TABLE public.hackathon_judge_team_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE,
    round text NOT NULL CHECK (round IN ('ROUND_1_PPT','ROUND_2_FINAL')),
    judge_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN ('ASSIGNED','DRAFT','SUBMITTED','LOCKED','CONFLICT')),
    excluded_due_to_coi boolean NOT NULL DEFAULT false,
    coi_reason text,
    is_third_judge boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (round, judge_user_id, team_id)
);
CREATE INDEX hackathon_jta_judge_idx ON public.hackathon_judge_team_assignments(judge_user_id, round, status);
CREATE INDEX hackathon_jta_campus_idx ON public.hackathon_judge_team_assignments(campus_id, round);

CREATE TABLE public.hackathon_evaluations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rubric_id uuid NOT NULL REFERENCES public.hackathon_rubrics(id) ON DELETE RESTRICT,
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE,
    team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    round text NOT NULL CHECK (round IN ('ROUND_1_PPT','ROUND_2_FINAL')),
    judge_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','REOPENED','LOCKED')),
    criterion_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
    weighted_total numeric(6,2),
    eligibility_pass boolean,
    overall_comment text NOT NULL DEFAULT '',
    private_organizer_note text NOT NULL DEFAULT '',
    submitted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (round, team_id, judge_user_id)
);
CREATE INDEX hackathon_evaluations_campus_round_idx ON public.hackathon_evaluations(campus_id, round, status);

-- Dedicated score-change history kept separate from general audit_logs so ops/volunteers cannot see marks.
CREATE TABLE public.hackathon_evaluation_changes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    evaluation_id uuid NOT NULL REFERENCES public.hackathon_evaluations(id) ON DELETE CASCADE,
    field text NOT NULL,
    before_value text,
    after_value text,
    reason text,
    changed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    changed_by_email text,
    changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hackathon_eval_changes_eval_idx ON public.hackathon_evaluation_changes(evaluation_id, changed_at DESC);

CREATE TABLE public.hackathon_appeals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE,
    round text NOT NULL CHECK (round IN ('ROUND_1_PPT','ROUND_2_FINAL')),
    reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 10 AND 1200),
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','REVIEWING','RESOLVED','REJECTED')),
    resolution text,
    submitted_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    resolved_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hackathon_appeals_campus_idx ON public.hackathon_appeals(campus_id, status);

-- ---------------------------------------------------------------------------
-- 4. 12-Hour Hack Day: Twists, Meals & Mentor Queue
-- ---------------------------------------------------------------------------

CREATE TABLE public.hackathon_twists (
    campus_id uuid PRIMARY KEY REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE,
    title text NOT NULL DEFAULT 'Hack Day Twist',
    body text NOT NULL DEFAULT '',
    release_at timestamptz NOT NULL,
    updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.hackathon_meal_slots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE,
    code text NOT NULL CHECK (code ~ '^[a-z0-9_-]+$'),
    label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 80),
    opens_at timestamptz,
    closes_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (campus_id, code)
);

CREATE TABLE public.hackathon_meal_claims (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slot_id uuid NOT NULL REFERENCES public.hackathon_meal_slots(id) ON DELETE CASCADE,
    registration_id uuid NOT NULL REFERENCES public.event_registrations(id) ON DELETE CASCADE,
    claimed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    claimed_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (slot_id, registration_id)
);

CREATE TABLE public.hackathon_mentor_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE,
    team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    requested_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    category text NOT NULL CHECK (category IN ('ARCHITECTURE','API_CLOUD','AGENT_FRAMEWORK','DEBUGGING','PITCH','OTHER')),
    summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 4 AND 400),
    table_location text NOT NULL DEFAULT '',
    priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH')),
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLAIMED','IN_PROGRESS','RESOLVED','CANCELLED')),
    mentor_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
    claimed_at timestamptz,
    resolved_at timestamptz,
    resolution_note text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hackathon_mentor_req_campus_idx ON public.hackathon_mentor_requests(campus_id, status, created_at);

-- ---------------------------------------------------------------------------
-- 5. Winner Logistics, Outstation Rep Reports & Broadcasts
-- ---------------------------------------------------------------------------

CREATE TABLE public.hackathon_winner_logistics (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_id uuid NOT NULL REFERENCES public.hackathon_editions(id) ON DELETE CASCADE,
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE RESTRICT,
    team_id uuid NOT NULL UNIQUE REFERENCES public.teams(id) ON DELETE CASCADE,
    verification_status text NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','DOCS_SUBMITTED','VERIFIED','ISSUE')),
    tekron_pass_status text NOT NULL DEFAULT 'PENDING' CHECK (tekron_pass_status IN ('PENDING','ALLOCATED','ISSUED')),
    accommodation_required boolean NOT NULL DEFAULT true,
    accommodation_status text NOT NULL DEFAULT 'PENDING' CHECK (accommodation_status IN ('N_A','PENDING','CONFIRMED','CANCELLED')),
    accommodation_details text NOT NULL DEFAULT '',
    travel_support_approved boolean NOT NULL DEFAULT false,
    travel_status text NOT NULL DEFAULT 'NOT_INCLUDED' CHECK (travel_status IN ('NOT_INCLUDED','PENDING','BOOKED','CONFIRMED')),
    arrival_at timestamptz,
    departure_at timestamptz,
    arrival_mode text,
    pnr_ref text,
    emergency_contact_name text NOT NULL DEFAULT '',
    emergency_contact_phone text NOT NULL DEFAULT '',
    showcase_opt_in boolean NOT NULL DEFAULT false,
    showcase_slot text,
    verified_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    verified_at timestamptz,
    locked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.hackathon_winner_member_docs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    logistics_id uuid NOT NULL REFERENCES public.hackathon_winner_logistics(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    id_doc_url text CHECK (id_doc_url IS NULL OR id_doc_url = '' OR id_doc_url LIKE 'https://%'),
    verified_full_name text NOT NULL DEFAULT '',
    phone text NOT NULL DEFAULT '',
    roll_no text NOT NULL DEFAULT '',
    tshirt_size text,
    dietary_note text,
    verified boolean NOT NULL DEFAULT false,
    UNIQUE (logistics_id, user_id)
);

CREATE TABLE public.hackathon_rep_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campus_id uuid NOT NULL REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE,
    author_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    report_type text NOT NULL CHECK (report_type IN ('PRE_EVENT_CHECKLIST','LIVE_CHECKIN','DEVIATION_ESCALATION','WINNER_VERIFICATION','POST_EVENT_REPORT')),
    severity text NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO','LOW','MEDIUM','HIGH','CRITICAL')),
    checklist jsonb NOT NULL DEFAULT '{}'::jsonb,
    summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 3 AND 2000),
    resolution text,
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','RESOLVED','SUBMITTED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hackathon_rep_reports_campus_idx ON public.hackathon_rep_reports(campus_id, created_at DESC);

CREATE TABLE public.hackathon_broadcasts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_id uuid NOT NULL REFERENCES public.hackathon_editions(id) ON DELETE CASCADE,
    campus_id uuid REFERENCES public.hackathon_campuses(id) ON DELETE SET NULL,
    audience text NOT NULL CHECK (audience IN (
        'ALL_REGISTERED','NO_PPT_YET','R1_SUBMITTED','SHORTLISTED',
        'R2_CONFIRMED','NOT_FINAL_SUBMITTED','WINNERS','JUDGES','MENTORS','LOCAL_STAFF'
    )),
    subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 3 AND 160),
    body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 3 AND 4000),
    channels text[] NOT NULL DEFAULT ARRAY['IN_APP','EMAIL'],
    recipient_count integer NOT NULL DEFAULT 0,
    sent_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    sent_at timestamptz NOT NULL DEFAULT now(),
    job_id uuid
);
CREATE INDEX hackathon_broadcasts_edition_idx ON public.hackathon_broadcasts(edition_id, sent_at DESC);

-- ---------------------------------------------------------------------------
-- 6. Grants & RLS Policies
-- ---------------------------------------------------------------------------

-- A participant lock follows active registrations in all registration paths,
-- including the Tekron registration functions and soft cancellations.
ALTER TABLE public.hackathon_participants ALTER COLUMN roll_no DROP NOT NULL;
ALTER TABLE public.hackathon_participants ADD COLUMN registration_id uuid UNIQUE
    REFERENCES public.event_registrations(id) ON DELETE CASCADE;
ALTER TABLE public.hackathon_judge_team_assignments ADD COLUMN assignment_id uuid NOT NULL
    REFERENCES public.hackathon_judge_assignments(id) ON DELETE CASCADE;
CREATE INDEX hackathon_assignment_source ON public.hackathon_judge_team_assignments(assignment_id);
ALTER TABLE public.hackathon_evaluations ADD COLUMN revision integer NOT NULL DEFAULT 0;
ALTER TABLE public.hackathon_submissions ADD COLUMN late_allowed_until timestamptz;


CREATE FUNCTION public.hackathon_register() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c public.hackathon_campuses%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.event_id,NEW.user_id,NEW.team_id,NEW.deleted_at,NEW.registration_status)
    IS NOT DISTINCT FROM (OLD.event_id,OLD.user_id,OLD.team_id,OLD.deleted_at,OLD.registration_status) THEN
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND (NEW.deleted_at IS NOT NULL OR NEW.team_id IS NULL
    OR NEW.registration_status NOT IN ('REGISTERED','PENDING_PAYMENT','WAITLISTED')
    OR (OLD.event_id,OLD.user_id) IS DISTINCT FROM (NEW.event_id,NEW.user_id)) THEN
    DELETE FROM public.hackathon_participants WHERE registration_id=OLD.id;
  END IF;
  IF NEW.deleted_at IS NULL AND NEW.team_id IS NOT NULL
     AND NEW.registration_status IN ('REGISTERED','PENDING_PAYMENT','WAITLISTED') THEN
    SELECT * INTO c FROM public.hackathon_campuses WHERE event_id=NEW.event_id;
    IF FOUND THEN
      IF NOT EXISTS (SELECT FROM public.teams WHERE id=NEW.team_id AND event_id=c.event_id AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Team outside campus' USING ERRCODE='23514';
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text,1));
      IF EXISTS (SELECT FROM public.hackathon_judge_assignments WHERE edition_id=c.edition_id AND user_id=NEW.user_id AND active) THEN
        RAISE EXCEPTION 'Judge cannot compete' USING ERRCODE='23505';
      END IF;
      INSERT INTO public.hackathon_participants(edition_id,campus_id,user_id,registration_id)
      VALUES(c.edition_id,c.id,NEW.user_id,NEW.id)
      ON CONFLICT(registration_id) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hackathon_register AFTER INSERT OR UPDATE OF event_id,user_id,team_id,deleted_at,registration_status
ON public.event_registrations FOR EACH ROW EXECUTE FUNCTION public.hackathon_register();

CREATE FUNCTION public.hackathon_link_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' AND (OLD.event_id,OLD.edition_id) IS DISTINCT FROM (NEW.event_id,NEW.edition_id) THEN
    RAISE EXCEPTION 'Campus event cannot be reassigned' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT FROM public.events ev JOIN public.hackathon_editions e ON e.fest_id=ev.fest_id
    WHERE ev.id=NEW.event_id AND ev.deleted_at IS NULL AND e.id=NEW.edition_id) THEN
    RAISE EXCEPTION 'Event outside fest' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' THEN
    INSERT INTO public.hackathon_participants(edition_id,campus_id,user_id,registration_id)
    SELECT NEW.edition_id,NEW.id,user_id,id FROM public.event_registrations
    WHERE event_id=NEW.event_id AND team_id IS NOT NULL AND deleted_at IS NULL
      AND registration_status IN ('REGISTERED','PENDING_PAYMENT','WAITLISTED');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER hackathon_link_event AFTER INSERT OR UPDATE OF event_id,edition_id ON public.hackathon_campuses
FOR EACH ROW EXECUTE FUNCTION public.hackathon_link_event();

CREATE FUNCTION public.hackathon_scope(cid uuid, roles text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.hackathon_campuses c
    JOIN public.hackathon_editions e ON e.id=c.edition_id
    JOIN public.events ev ON ev.id=c.event_id AND ev.fest_id=e.fest_id
    JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.active AND m.user_id=public.current_user_id()
    WHERE c.id=cid AND ev.deleted_at IS NULL AND (m.fest_role::text IN ('SRC','SRC_1YR','SRC_2YR')
      OR (m.department_id=ev.department_id AND m.fest_role::text=ANY(roles))));
$$;

CREATE FUNCTION public.hackathon_roster(tid uuid) RETURNS TABLE(user_id uuid,full_name text,checked_in boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.user_id,u.full_name,EXISTS(SELECT FROM public.check_ins ci WHERE ci.registration_id=r.id)
  FROM public.event_registrations r JOIN public.teams t ON t.id=r.team_id AND t.event_id=r.event_id
  JOIN public.hackathon_campuses c ON c.event_id=t.event_id JOIN public.users u ON u.id=r.user_id
  WHERE t.id=tid AND t.deleted_at IS NULL AND r.deleted_at IS NULL AND r.registration_status='REGISTERED'
    AND (public.is_team_member(tid,public.current_user_id()) OR t.leader_id=public.current_user_id()
      OR public.hackathon_scope(c.id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']))
  ORDER BY r.registered_at,r.id;
$$;

CREATE FUNCTION public.hackathon_public_counts(cid uuid) RETURNS TABLE(teams integer,submitted integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT count(t.id)::int,count(s.id)::int FROM public.hackathon_campuses c
 JOIN public.hackathon_editions e ON e.id=c.edition_id AND e.status='ACTIVE'
 JOIN public.events ev ON ev.id=c.event_id AND ev.deleted_at IS NULL AND ev.fest_visibility='PUBLISHED'
 JOIN public.teams t ON t.event_id=c.event_id AND t.deleted_at IS NULL
 LEFT JOIN public.hackathon_submissions s ON s.team_id=t.id AND s.round='ROUND_1_PPT' AND s.status IN ('SUBMITTED','LOCKED','LATE')
 WHERE c.id=cid;
$$;
CREATE FUNCTION public.hackathon_public_winners(p_slug text)
RETURNS TABLE(code text,display_name text,team_id uuid,team_name text,placement integer,label text,prize_note text,published_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT c.code,c.display_name,t.id,t.name,fre.placement,coalesce(fre.label,''),coalesce(fre.prize_note,''),fr.published_at
 FROM public.hackathon_editions e JOIN public.hackathon_campuses c ON c.edition_id=e.id
 JOIN public.events ev ON ev.id=c.event_id AND ev.deleted_at IS NULL AND ev.fest_visibility='PUBLISHED'
 JOIN public.fest_results fr ON fr.event_id=c.event_id AND fr.kind='FINAL' AND fr.status='PUBLISHED'
 JOIN public.fest_result_entries fre ON fre.result_id=fr.id JOIN public.teams t ON t.id=fre.team_id AND t.event_id=c.event_id
 WHERE e.slug=p_slug AND e.status='ACTIVE' AND t.deleted_at IS NULL ORDER BY c.sort_order,fre.placement NULLS LAST;
$$;

CREATE FUNCTION public.hackathon_ticket(cid uuid,token text) RETURNS TABLE(reg_id uuid,attendee text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT r.id,u.full_name FROM public.event_registrations r JOIN public.users u ON u.id=r.user_id
 JOIN public.hackathon_campuses c ON c.event_id=r.event_id
 WHERE c.id=cid AND r.ticket_token=token AND r.deleted_at IS NULL AND r.registration_status='REGISTERED'
 AND public.hackathon_scope(cid,ARRAY['HEAD','SUBHEAD','VOLUNTEER']);
$$;

CREATE FUNCTION public.hackathon_judge_user(cid uuid,p_email text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.id FROM public.users u WHERE lower(u.email)=p_email AND u.deleted_at IS NULL
 AND public.hackathon_scope(cid,ARRAY['HEAD']);
$$;
CREATE FUNCTION public.hackathon_active_judge(aid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_judge_assignments a
 JOIN public.hackathon_editions e ON e.id=a.edition_id AND e.status='ACTIVE'
 JOIN public.hackathon_campuses c ON c.id=a.campus_id AND c.edition_id=e.id
 JOIN public.events ev ON ev.id=c.event_id AND ev.fest_id=e.fest_id
 JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.user_id=a.user_id AND m.active
 WHERE a.id=aid AND a.active AND m.fest_role::text='JUDGE' AND m.department_id IS NOT DISTINCT FROM ev.department_id
 AND NOT EXISTS(SELECT FROM public.hackathon_participants p WHERE p.edition_id=a.edition_id AND p.user_id=a.user_id));
$$;

CREATE FUNCTION public.hackathon_review_open(cid uuid,rnd text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_campuses c JOIN public.hackathon_editions e ON e.id=c.edition_id
 WHERE c.id=cid AND e.status='ACTIVE' AND
 ((rnd='ROUND_1_PPT' AND c.current_phase='R1_EVAL' AND (e.r1_eval_opens_at IS NULL OR now()>=e.r1_eval_opens_at)
 AND (e.r1_eval_closes_at IS NULL OR now()<e.r1_eval_closes_at))
 OR (rnd='ROUND_2_FINAL' AND c.current_phase IN ('DEMOS','JUDGING')))
 AND NOT EXISTS(SELECT FROM public.fest_results fr WHERE fr.event_id=c.event_id AND fr.status='PUBLISHED'
 AND fr.kind::text=CASE WHEN rnd='ROUND_1_PPT' THEN 'SHORTLIST' ELSE 'FINAL' END));
$$;

CREATE FUNCTION public.hackathon_ed_admin(eid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_editions WHERE id=eid AND public.is_src(fest_id));
$$;

CREATE FUNCTION public.hackathon_judges_team(tid uuid,rnd text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_judge_team_assignments j
 JOIN public.hackathon_judge_assignments a ON a.id=j.assignment_id AND a.user_id=j.judge_user_id AND a.round=j.round
 WHERE j.team_id=tid AND j.round=rnd AND j.judge_user_id=public.current_user_id()
 AND NOT j.excluded_due_to_coi AND a.coi_declared AND NOT a.coi_has_conflict AND public.hackathon_active_judge(a.id)
 AND public.hackathon_review_open(j.campus_id,j.round));
$$;

CREATE FUNCTION public.hackathon_broadcast_users(eid uuid,cid uuid,aud text) RETURNS TABLE(user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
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
 aud='ALL_REGISTERED' OR (aud='NO_PPT_YET' AND (s.id IS NULL OR s.status='DRAFT'))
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

-- Only published results change participant status. Keep the ordinary fest
-- attendance checks on finals and do not require on-site presence for R1.
CREATE FUNCTION public.hackathon_competing(eid uuid,uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_participants p JOIN public.hackathon_campuses c ON c.edition_id=p.edition_id
 WHERE p.edition_id=eid AND p.user_id=uid AND public.hackathon_scope(c.id,ARRAY['HEAD']));
$$;
CREATE FUNCTION public.hackathon_valid_review(aid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_judge_assignments a WHERE a.id=aid
 AND public.hackathon_active_judge(a.id) AND a.coi_declared AND NOT a.coi_has_conflict);
$$;

-- One failed eligibility check excludes the whole team. Do not average just
-- the passing sheets. Use the same rule for ranking and publishing.
CREATE FUNCTION public.hackathon_team_eligible(tid uuid,rnd text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(bool_and(v.eligibility_pass IS TRUE),false)
 FROM public.hackathon_evaluations v JOIN public.hackathon_judge_team_assignments j
 ON j.team_id=v.team_id AND j.round=v.round AND j.judge_user_id=v.judge_user_id
 WHERE v.team_id=tid AND v.round=rnd AND v.status IN ('SUBMITTED','LOCKED')
 AND NOT j.excluded_due_to_coi AND public.hackathon_valid_review(j.assignment_id)
 AND public.hackathon_scope(v.campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']);
$$;

CREATE FUNCTION public.hackathon_ready(cid uuid,rnd text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH decisions AS (
 SELECT s.team_id,count(v.id) AS reviews,count(j.id) AS assigned,
 max(v.weighted_total)-min(v.weighted_total) AS spread,e.third_judge_diff_threshold AS threshold
 FROM public.hackathon_submissions s JOIN public.hackathon_editions e ON e.id=s.edition_id
 LEFT JOIN public.hackathon_judge_team_assignments j ON j.team_id=s.team_id AND j.round=s.round
 AND NOT j.excluded_due_to_coi AND public.hackathon_active_judge(j.assignment_id)
 LEFT JOIN public.hackathon_evaluations v ON v.team_id=s.team_id AND v.round=s.round AND v.judge_user_id=j.judge_user_id
 AND v.status IN ('SUBMITTED','LOCKED') AND v.weighted_total IS NOT NULL AND v.eligibility_pass IS NOT NULL AND public.hackathon_valid_review(j.assignment_id)
 WHERE s.campus_id=cid AND s.round=rnd AND s.status IN ('SUBMITTED','LOCKED','LATE')
 GROUP BY s.team_id,e.third_judge_diff_threshold
 )
 SELECT public.hackathon_scope(cid,ARRAY['HEAD']) AND count(*)>0 AND bool_and(reviews=assigned AND (reviews>=3 OR (reviews=2 AND spread<=threshold))) FROM decisions;
$$;

CREATE FUNCTION public.hackathon_lock_rubric() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 UPDATE public.hackathon_rubrics SET locked=true WHERE id=NEW.rubric_id AND NOT locked;
 RETURN NEW;
END $$;
CREATE TRIGGER hackathon_lock_rubric BEFORE INSERT ON public.hackathon_evaluations
FOR EACH ROW EXECUTE FUNCTION public.hackathon_lock_rubric();

CREATE FUNCTION public.hackathon_result_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c public.hackathon_campuses%ROWTYPE;
BEGIN
 SELECT * INTO c FROM public.hackathon_campuses WHERE event_id=NEW.event_id;
 IF NOT FOUND OR NEW.status=OLD.status THEN RETURN NEW; END IF;
 IF NEW.status='PUBLISHED' THEN
   -- A review may have been reopened and resubmitted after promotion.
   IF EXISTS (SELECT FROM public.hackathon_evaluations v WHERE v.campus_id=c.id
              AND v.round=CASE WHEN NEW.kind='FINAL' THEN 'ROUND_2_FINAL' ELSE 'ROUND_1_PPT' END
              AND v.updated_at>OLD.updated_at AND v.status IN ('SUBMITTED','LOCKED')) THEN
     RAISE EXCEPTION 'Scores changed after promotion' USING ERRCODE='23514';
   END IF;
   IF NOT public.hackathon_ready(c.id,CASE WHEN NEW.kind='FINAL' THEN 'ROUND_2_FINAL' ELSE 'ROUND_1_PPT' END)
   OR EXISTS(SELECT FROM public.fest_result_entries x WHERE x.result_id=NEW.id AND
      (SELECT count(*) FROM public.hackathon_evaluations v JOIN public.hackathon_judge_team_assignments j
       ON j.team_id=v.team_id AND j.round=v.round AND j.judge_user_id=v.judge_user_id
       WHERE v.team_id=x.team_id AND v.campus_id=c.id AND v.status IN ('SUBMITTED','LOCKED')
       AND v.round=CASE WHEN NEW.kind='FINAL' THEN 'ROUND_2_FINAL' ELSE 'ROUND_1_PPT' END
       AND public.hackathon_valid_review(j.assignment_id) AND NOT j.excluded_due_to_coi
       AND public.hackathon_team_eligible(v.team_id,v.round) AND v.weighted_total IS NOT NULL
       AND EXISTS (SELECT FROM public.hackathon_submissions s WHERE s.team_id=v.team_id AND s.round=v.round
         AND s.campus_id=c.id AND s.status IN ('SUBMITTED','LOCKED','LATE')))<2) THEN
     RAISE EXCEPTION 'Incomplete or ineligible hackathon scores' USING ERRCODE='23514';
   END IF;
   IF NOT EXISTS(SELECT FROM public.fest_result_entries WHERE result_id=NEW.id)
   OR EXISTS(SELECT FROM public.fest_result_entries x LEFT JOIN public.teams t ON t.id=x.team_id AND t.event_id=c.event_id AND t.deleted_at IS NULL
     WHERE x.result_id=NEW.id AND (t.id IS NULL OR x.user_id IS NOT NULL))
   OR EXISTS(SELECT FROM public.fest_result_entries WHERE result_id=NEW.id GROUP BY team_id HAVING count(*)>1) THEN
     RAISE EXCEPTION 'Invalid hackathon result entries' USING ERRCODE='23514';
   END IF;
   INSERT INTO public.hackathon_team_meta(team_id,campus_id,edition_id,track_status)
   SELECT x.team_id,c.id,c.edition_id,CASE WHEN NEW.kind='FINAL' THEN 'WINNER' ELSE 'SHORTLISTED' END
   FROM public.fest_result_entries x WHERE x.result_id=NEW.id
   ON CONFLICT(team_id) DO UPDATE SET track_status=excluded.track_status,updated_at=now();
   IF NEW.kind='FINAL' THEN
     INSERT INTO public.hackathon_winner_logistics(edition_id,campus_id,team_id,accommodation_required,accommodation_status)
     SELECT c.edition_id,c.id,x.team_id,c.is_outstation,CASE WHEN c.is_outstation THEN 'PENDING' ELSE 'N_A' END
     FROM public.fest_result_entries x WHERE x.result_id=NEW.id ON CONFLICT(team_id) DO NOTHING;
   END IF;
 ELSIF OLD.status='PUBLISHED' THEN
   UPDATE public.hackathon_team_meta SET track_status=CASE WHEN NEW.kind='FINAL' THEN 'FINAL_SUBMITTED' ELSE 'R1_SUBMITTED' END,
     updated_at=now() WHERE campus_id=c.id AND team_id IN (SELECT team_id FROM public.fest_result_entries WHERE result_id=NEW.id)
     AND ((NEW.kind='FINAL' AND track_status='WINNER') OR (NEW.kind='SHORTLIST' AND track_status IN ('SHORTLISTED','R2_CONFIRMED','R2_DECLINED')));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hackathon_result_change AFTER UPDATE OF status ON public.fest_results
FOR EACH ROW EXECUTE FUNCTION public.hackathon_result_change();

-- Security-definer helpers have fixed search paths and narrowly scoped callers.
DO $$
DECLARE fn regprocedure;
BEGIN
 FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND left(p.proname,10)='hackathon_' LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',fn);
   EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO nst_app',fn);
 END LOOP;
END $$;

ALTER TABLE public.hackathon_editions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hackathon_editions TO nst_app;
CREATE POLICY read_editions ON public.hackathon_editions FOR SELECT TO nst_app USING (status='ACTIVE' OR public.is_fest_member(fest_id));
CREATE POLICY insert_editions ON public.hackathon_editions FOR INSERT TO nst_app WITH CHECK (public.is_src(fest_id));
CREATE POLICY update_editions ON public.hackathon_editions FOR UPDATE TO nst_app USING (public.is_src(fest_id)) WITH CHECK (public.is_src(fest_id));
CREATE POLICY delete_editions ON public.hackathon_editions FOR DELETE TO nst_app USING (public.is_src(fest_id));

ALTER TABLE public.hackathon_campuses ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hackathon_campuses TO nst_app;
CREATE POLICY read_campuses ON public.hackathon_campuses FOR SELECT TO nst_app USING (EXISTS(SELECT FROM public.hackathon_editions e WHERE e.id=edition_id));
CREATE POLICY insert_campuses ON public.hackathon_campuses FOR INSERT TO nst_app WITH CHECK (public.hackathon_ed_admin(edition_id));
CREATE POLICY update_campuses ON public.hackathon_campuses FOR UPDATE TO nst_app USING (public.hackathon_scope(id,ARRAY['HEAD','SUBHEAD'])) WITH CHECK (public.hackathon_scope(id,ARRAY['HEAD','SUBHEAD']));
CREATE POLICY delete_campuses ON public.hackathon_campuses FOR DELETE TO nst_app USING (public.hackathon_ed_admin(edition_id));

ALTER TABLE public.hackathon_problem_statements ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hackathon_problem_statements TO nst_app;
CREATE POLICY read_problem_statements ON public.hackathon_problem_statements FOR SELECT TO nst_app USING (EXISTS(SELECT FROM public.hackathon_editions e WHERE e.id=edition_id));
CREATE POLICY insert_problem_statements ON public.hackathon_problem_statements FOR INSERT TO nst_app WITH CHECK (public.hackathon_ed_admin(edition_id));
CREATE POLICY update_problem_statements ON public.hackathon_problem_statements FOR UPDATE TO nst_app USING (public.hackathon_ed_admin(edition_id)) WITH CHECK (public.hackathon_ed_admin(edition_id));
CREATE POLICY delete_problem_statements ON public.hackathon_problem_statements FOR DELETE TO nst_app USING (public.hackathon_ed_admin(edition_id));

ALTER TABLE public.hackathon_rubrics ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hackathon_rubrics TO nst_app;
CREATE POLICY read_rubrics ON public.hackathon_rubrics FOR SELECT TO nst_app USING (EXISTS(SELECT FROM public.hackathon_editions e WHERE e.id=edition_id));
CREATE POLICY insert_rubrics ON public.hackathon_rubrics FOR INSERT TO nst_app WITH CHECK (public.hackathon_ed_admin(edition_id));
CREATE POLICY update_rubrics ON public.hackathon_rubrics FOR UPDATE TO nst_app USING (public.hackathon_ed_admin(edition_id)) WITH CHECK (public.hackathon_ed_admin(edition_id));
CREATE POLICY delete_rubrics ON public.hackathon_rubrics FOR DELETE TO nst_app USING (public.hackathon_ed_admin(edition_id));

ALTER TABLE public.hackathon_rubric_criteria ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hackathon_rubric_criteria TO nst_app;
CREATE POLICY read_rubric_criteria ON public.hackathon_rubric_criteria FOR SELECT TO nst_app USING (EXISTS(SELECT FROM public.hackathon_rubrics r WHERE r.id=rubric_id));
CREATE POLICY insert_rubric_criteria ON public.hackathon_rubric_criteria FOR INSERT TO nst_app WITH CHECK (EXISTS(SELECT FROM public.hackathon_rubrics r WHERE r.id=rubric_id AND public.hackathon_ed_admin(r.edition_id)));
CREATE POLICY update_rubric_criteria ON public.hackathon_rubric_criteria FOR UPDATE TO nst_app USING (EXISTS(SELECT FROM public.hackathon_rubrics r WHERE r.id=rubric_id AND public.hackathon_ed_admin(r.edition_id))) WITH CHECK (EXISTS(SELECT FROM public.hackathon_rubrics r WHERE r.id=rubric_id AND public.hackathon_ed_admin(r.edition_id)));
CREATE POLICY delete_rubric_criteria ON public.hackathon_rubric_criteria FOR DELETE TO nst_app USING (EXISTS(SELECT FROM public.hackathon_rubrics r WHERE r.id=rubric_id AND public.hackathon_ed_admin(r.edition_id)));

ALTER TABLE public.hackathon_participants ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.hackathon_participants TO nst_app;
CREATE POLICY read_participants ON public.hackathon_participants FOR SELECT TO nst_app USING (user_id=public.current_user_id() OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));

ALTER TABLE public.hackathon_team_meta ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hackathon_team_meta TO nst_app;
CREATE POLICY read_team_meta ON public.hackathon_team_meta FOR SELECT TO nst_app USING (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']::text[]) OR public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','MENTOR']::text[]));
CREATE POLICY insert_team_meta ON public.hackathon_team_meta FOR INSERT TO nst_app WITH CHECK (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));
CREATE POLICY update_team_meta ON public.hackathon_team_meta FOR UPDATE TO nst_app USING (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[])) WITH CHECK (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));

ALTER TABLE public.hackathon_submissions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hackathon_submissions TO nst_app;
CREATE POLICY read_submissions ON public.hackathon_submissions FOR SELECT TO nst_app USING (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']::text[]) OR public.hackathon_judges_team(team_id,round));
CREATE POLICY insert_submissions ON public.hackathon_submissions FOR INSERT TO nst_app WITH CHECK (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));
CREATE POLICY update_submissions ON public.hackathon_submissions FOR UPDATE TO nst_app USING (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[])) WITH CHECK (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));

ALTER TABLE public.hackathon_judging_panels ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hackathon_judging_panels TO nst_app;
CREATE POLICY read_judging_panels ON public.hackathon_judging_panels FOR SELECT TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']::text[]));
CREATE POLICY insert_judging_panels ON public.hackathon_judging_panels FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));
CREATE POLICY update_judging_panels ON public.hackathon_judging_panels FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[])) WITH CHECK (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));
CREATE POLICY delete_judging_panels ON public.hackathon_judging_panels FOR DELETE TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));

ALTER TABLE public.hackathon_judge_assignments ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hackathon_judge_assignments TO nst_app;
CREATE POLICY read_judge_assignments ON public.hackathon_judge_assignments FOR SELECT TO nst_app USING (user_id=public.current_user_id() OR public.hackathon_scope(campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']::text[]));
CREATE POLICY insert_judge_assignments ON public.hackathon_judge_assignments FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));
CREATE POLICY update_judge_assignments ON public.hackathon_judge_assignments FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]) OR user_id=public.current_user_id()) WITH CHECK (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]) OR user_id=public.current_user_id());

ALTER TABLE public.hackathon_judge_team_assignments ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hackathon_judge_team_assignments TO nst_app;
CREATE POLICY read_judge_team_assignments ON public.hackathon_judge_team_assignments FOR SELECT TO nst_app USING (judge_user_id=public.current_user_id() OR public.hackathon_scope(campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']::text[]));
CREATE POLICY insert_judge_team_assignments ON public.hackathon_judge_team_assignments FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));
CREATE POLICY update_judge_team_assignments ON public.hackathon_judge_team_assignments FOR UPDATE TO nst_app USING (judge_user_id=public.current_user_id() OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[])) WITH CHECK (judge_user_id=public.current_user_id() OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));

ALTER TABLE public.hackathon_evaluations ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hackathon_evaluations TO nst_app;
CREATE POLICY read_evaluations ON public.hackathon_evaluations FOR SELECT TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']::text[]) OR (judge_user_id=public.current_user_id() AND public.hackathon_judges_team(team_id,round)));
CREATE POLICY insert_evaluations ON public.hackathon_evaluations FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]) OR (judge_user_id=public.current_user_id() AND public.hackathon_judges_team(team_id,round)));
CREATE POLICY update_evaluations ON public.hackathon_evaluations FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]) OR (judge_user_id=public.current_user_id() AND public.hackathon_judges_team(team_id,round))) WITH CHECK (public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]) OR (judge_user_id=public.current_user_id() AND public.hackathon_judges_team(team_id,round)));

ALTER TABLE public.hackathon_evaluation_changes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.hackathon_evaluation_changes TO nst_app;
CREATE POLICY read_evaluation_changes ON public.hackathon_evaluation_changes FOR SELECT TO nst_app USING (EXISTS(SELECT FROM public.hackathon_evaluations e WHERE e.id=evaluation_id AND public.hackathon_scope(e.campus_id,ARRAY[]::text[])));
CREATE POLICY insert_evaluation_changes ON public.hackathon_evaluation_changes FOR INSERT TO nst_app WITH CHECK (changed_by=public.current_user_id() AND EXISTS(SELECT FROM public.hackathon_evaluations e WHERE e.id=evaluation_id));

ALTER TABLE public.hackathon_appeals ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hackathon_appeals TO nst_app;
CREATE POLICY read_appeals ON public.hackathon_appeals FOR SELECT TO nst_app USING (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']::text[]));
CREATE POLICY insert_appeals ON public.hackathon_appeals FOR INSERT TO nst_app WITH CHECK (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY[]::text[]));
CREATE POLICY update_appeals ON public.hackathon_appeals FOR UPDATE TO nst_app USING (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY[]::text[])) WITH CHECK (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY[]::text[]));

ALTER TABLE public.hackathon_twists ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hackathon_twists TO nst_app;
CREATE POLICY read_twists ON public.hackathon_twists FOR SELECT TO nst_app USING (public.hackathon_scope(campus_id,ARRAY[]::text[]) OR (release_at<=now() AND EXISTS(SELECT FROM public.hackathon_campuses c JOIN public.check_ins ci ON ci.event_id=c.event_id WHERE c.id=campus_id AND ci.user_id=public.current_user_id())));
CREATE POLICY insert_twists ON public.hackathon_twists FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id,ARRAY[]::text[]));
CREATE POLICY update_twists ON public.hackathon_twists FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id,ARRAY[]::text[])) WITH CHECK (public.hackathon_scope(campus_id,ARRAY[]::text[]));
CREATE POLICY delete_twists ON public.hackathon_twists FOR DELETE TO nst_app USING (public.hackathon_scope(campus_id,ARRAY[]::text[]));

ALTER TABLE public.hackathon_meal_slots ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hackathon_meal_slots TO nst_app;
CREATE POLICY read_meal_slots ON public.hackathon_meal_slots FOR SELECT TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','VOLUNTEER']::text[]));
CREATE POLICY insert_meal_slots ON public.hackathon_meal_slots FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','VOLUNTEER']::text[]));
CREATE POLICY update_meal_slots ON public.hackathon_meal_slots FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','VOLUNTEER']::text[])) WITH CHECK (public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','VOLUNTEER']::text[]));
CREATE POLICY delete_meal_slots ON public.hackathon_meal_slots FOR DELETE TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','VOLUNTEER']::text[]));

ALTER TABLE public.hackathon_meal_claims ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.hackathon_meal_claims TO nst_app;
CREATE POLICY read_meal_claims ON public.hackathon_meal_claims FOR SELECT TO nst_app USING (EXISTS(SELECT FROM public.hackathon_meal_slots s WHERE s.id=slot_id));
CREATE POLICY insert_meal_claims ON public.hackathon_meal_claims FOR INSERT TO nst_app WITH CHECK (EXISTS(SELECT FROM public.hackathon_meal_slots s WHERE s.id=slot_id) AND claimed_by=public.current_user_id());

ALTER TABLE public.hackathon_mentor_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hackathon_mentor_requests TO nst_app;
CREATE POLICY read_mentor_requests ON public.hackathon_mentor_requests FOR SELECT TO nst_app USING (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','MENTOR']::text[]));
CREATE POLICY insert_mentor_requests ON public.hackathon_mentor_requests FOR INSERT TO nst_app WITH CHECK (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','MENTOR']::text[]));
CREATE POLICY update_mentor_requests ON public.hackathon_mentor_requests FOR UPDATE TO nst_app USING (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','MENTOR']::text[])) WITH CHECK (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_scope(campus_id,ARRAY['HEAD','SUBHEAD','MENTOR']::text[]));

ALTER TABLE public.hackathon_winner_logistics ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.hackathon_winner_logistics TO nst_app;
CREATE POLICY read_winner_logistics ON public.hackathon_winner_logistics FOR SELECT TO nst_app USING ((public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_ed_admin(edition_id)) AND EXISTS(SELECT FROM public.hackathon_team_meta m WHERE m.team_id=hackathon_winner_logistics.team_id AND m.track_status='WINNER'));
CREATE POLICY update_winner_logistics ON public.hackathon_winner_logistics FOR UPDATE TO nst_app USING (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_ed_admin(edition_id)) WITH CHECK (public.is_team_member(team_id,public.current_user_id()) OR public.hackathon_ed_admin(edition_id));

ALTER TABLE public.hackathon_winner_member_docs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hackathon_winner_member_docs TO nst_app;
CREATE POLICY read_winner_member_docs ON public.hackathon_winner_member_docs FOR SELECT TO nst_app USING (EXISTS(SELECT FROM public.hackathon_winner_logistics l WHERE l.id=logistics_id));
CREATE POLICY insert_winner_member_docs ON public.hackathon_winner_member_docs FOR INSERT TO nst_app WITH CHECK (EXISTS(SELECT FROM public.hackathon_winner_logistics l WHERE l.id=logistics_id));
CREATE POLICY update_winner_member_docs ON public.hackathon_winner_member_docs FOR UPDATE TO nst_app USING (EXISTS(SELECT FROM public.hackathon_winner_logistics l WHERE l.id=logistics_id)) WITH CHECK (EXISTS(SELECT FROM public.hackathon_winner_logistics l WHERE l.id=logistics_id));

ALTER TABLE public.hackathon_rep_reports ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hackathon_rep_reports TO nst_app;
CREATE POLICY read_rep_reports ON public.hackathon_rep_reports FOR SELECT TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']::text[]));
CREATE POLICY insert_rep_reports ON public.hackathon_rep_reports FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id,ARRAY['CAMPUS_REP']::text[]));
CREATE POLICY update_rep_reports ON public.hackathon_rep_reports FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id,ARRAY['CAMPUS_REP']::text[])) WITH CHECK (public.hackathon_scope(campus_id,ARRAY['CAMPUS_REP']::text[]));

ALTER TABLE public.hackathon_broadcasts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.hackathon_broadcasts TO nst_app;
CREATE POLICY read_broadcasts ON public.hackathon_broadcasts FOR SELECT TO nst_app USING (public.hackathon_ed_admin(edition_id) OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));
CREATE POLICY insert_broadcasts ON public.hackathon_broadcasts FOR INSERT TO nst_app WITH CHECK (public.hackathon_ed_admin(edition_id) OR public.hackathon_scope(campus_id,ARRAY['HEAD']::text[]));

COMMIT;
