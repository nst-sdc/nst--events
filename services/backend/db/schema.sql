--
-- PostgreSQL database dump
--

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';

--
-- Name: AssignmentSource; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."AssignmentSource" AS ENUM (
    'INSTITUTIONAL_EMAIL_INFERENCE',
    'ADMIN_OVERRIDE'
);

--
-- Name: AttendanceMethod; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."AttendanceMethod" AS ENUM (
    'QR',
    'MANUAL',
    'SYSTEM'
);

--
-- Name: AttendanceStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."AttendanceStatus" AS ENUM (
    'PRESENT',
    'ABSENT',
    'EXCUSED'
);

--
-- Name: AttendanceType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."AttendanceType" AS ENUM (
    'SINGLE',
    'MULTI_SESSION'
);

--
-- Name: AwardRecipientType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."AwardRecipientType" AS ENUM (
    'INDIVIDUAL',
    'TEAM',
    'EXTERNAL'
);

--
-- Name: AwardType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."AwardType" AS ENUM (
    'RANKED_PLACEMENT',
    'SPECIAL_AWARD',
    'HONORABLE_MENTION',
    'CUSTOM'
);

--
-- Name: CertificateKind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."CertificateKind" AS ENUM (
    'PARTICIPATION',
    'WINNER'
);

--
-- Name: CheckInMethod; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."CheckInMethod" AS ENUM (
    'QR',
    'MANUAL'
);

--
-- Name: ClubRole; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ClubRole" AS ENUM (
    'MEMBER',
    'CORE_MEMBER',
    'CLUB_ADMIN',
    'FACULTY_MENTOR'
);

--
-- Name: ClubStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ClubStatus" AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'DISSOLVED'
);

--
-- Name: CompetitionResult; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."CompetitionResult" AS ENUM (
    'WINNER',
    'RUNNER_UP',
    'SECOND_RUNNER_UP',
    'TOP_10',
    'PARTICIPANT'
);

--
-- Name: ContributorStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ContributorStatus" AS ENUM (
    'PENDING',
    'ACCEPTED',
    'DECLINED'
);

--
-- Name: DirectoryStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."DirectoryStatus" AS ENUM (
    'ACTIVE',
    'REVOKED'
);

--
-- Name: DisputeStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."DisputeStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED'
);

--
-- Name: EventAudience; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."EventAudience" AS ENUM (
    'ALL_STUDENTS',
    'SPECIFIC_BATCHES'
);

--
-- Name: EventState; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."EventState" AS ENUM (
    'DRAFT',
    'PENDING_APPROVAL',
    'PUBLISHED',
    'ARCHIVED',
    'CANCELLED'
);

--
-- Name: EventType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."EventType" AS ENUM (
    'WORKSHOP',
    'SEMINAR',
    'COMPETITION',
    'MEETUP',
    'HACKATHON',
    'OTHER',
    'CULTURAL',
    'SPORTS'
);

--
-- Name: EventVisibility; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."EventVisibility" AS ENUM (
    'PUBLIC',
    'UNLISTED',
    'RESTRICTED'
);

--
-- Name: FestResultKind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."FestResultKind" AS ENUM (
    'SHORTLIST',
    'FINAL'
);

--
-- Name: FestResultStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."FestResultStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'WITHDRAWN'
);

--
-- Name: FestRole; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."FestRole" AS ENUM (
    'SRC',
    'HEAD',
    'SUBHEAD',
    'VOLUNTEER',
    'SRC_2YR',
    'SRC_1YR',
    'JUDGE',
    'MENTOR',
    'FACULTY_COORDINATOR',
    'CAMPUS_REP'
);

--
-- Name: FestStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."FestStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'ARCHIVED'
);

--
-- Name: FieldType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."FieldType" AS ENUM (
    'TEXT',
    'URL',
    'EMAIL',
    'NUMBER',
    'PHONE',
    'SELECT',
    'MULTI_SELECT',
    'RADIO'
);

--
-- Name: FormPurpose; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."FormPurpose" AS ENUM (
    'REGISTRATION',
    'SUBMISSION',
    'FEEDBACK',
    'CUSTOM'
);

--
-- Name: GlobalRole; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."GlobalRole" AS ENUM (
    'STUDENT',
    'FACULTY_ADMIN',
    'PLATFORM_ADMIN',
    'FACULTY_MENTOR',
    'PARTICIPANT'
);

--
-- Name: HandoverStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."HandoverStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED'
);

--
-- Name: JobStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."JobStatus" AS ENUM (
    'PENDING',
    'RUNNING',
    'DONE',
    'FAILED'
);

--
-- Name: ModerationActionType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ModerationActionType" AS ENUM (
    'HIDE',
    'RESTORE',
    'REMOVE',
    'INVALIDATE_LIKES',
    'UPDATE_METADATA'
);

--
-- Name: NotificationJobStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."NotificationJobStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'WAITING_FOR_RECEIPTS',
    'COMPLETED',
    'RETRY_PENDING',
    'FAILED',
    'DEAD_LETTER',
    'ARCHIVED'
);

--
-- Name: ParticipationRole; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ParticipationRole" AS ENUM (
    'ATTENDEE',
    'VOLUNTEER',
    'ORGANIZER',
    'SPEAKER',
    'MENTOR'
);

--
-- Name: PaymentStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."PaymentStatus" AS ENUM (
    'CREATED',
    'PAID',
    'FAILED',
    'MISMATCH',
    'DISPUTED',
    'REFUND_PENDING',
    'REFUNDED'
);

--
-- Name: PointsSource; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."PointsSource" AS ENUM (
    'PARTICIPATION',
    'RESULT',
    'ADJUSTMENT'
);

--
-- Name: ProfileItemType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ProfileItemType" AS ENUM (
    'PROJECT',
    'ACHIEVEMENT',
    'CLUB',
    'LINK'
);

--
-- Name: ProjectLinkType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ProjectLinkType" AS ENUM (
    'DEMO',
    'REPOSITORY',
    'VIDEO',
    'DOCUMENTATION',
    'OTHER'
);

--
-- Name: ProjectStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ProjectStatus" AS ENUM (
    'IDEA',
    'IN_PROGRESS',
    'PROTOTYPE',
    'LIVE',
    'COMPLETED',
    'ARCHIVED'
);

--
-- Name: ProjectType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ProjectType" AS ENUM (
    'PERSONAL',
    'COURSEWORK',
    'HACKATHON',
    'OPEN_SOURCE',
    'RESEARCH',
    'HARDWARE',
    'DESIGN',
    'CASE_STUDY'
);

--
-- Name: ProjectVisibility; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ProjectVisibility" AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'UNPUBLISHED',
    'REMOVED'
);

--
-- Name: RegistrationMode; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."RegistrationMode" AS ENUM (
    'REQUIRED',
    'NOT_REQUIRED'
);

--
-- Name: RegistrationStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."RegistrationStatus" AS ENUM (
    'REGISTERED',
    'WAITLISTED',
    'CANCELLED',
    'PENDING_PAYMENT',
    'EXPIRED'
);

--
-- Name: RegistrationType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."RegistrationType" AS ENUM (
    'INDIVIDUAL',
    'TEAM'
);

--
-- Name: ReportReason; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ReportReason" AS ENUM (
    'PLAGIARISM',
    'SPAM',
    'ABUSIVE',
    'VOTE_MANIPULATION',
    'MALICIOUS_LINKS',
    'IP_PRIVACY',
    'OTHER'
);

--
-- Name: ReportStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ReportStatus" AS ENUM (
    'PENDING',
    'REVIEWED',
    'RESOLVED',
    'DISMISSED'
);

--
-- Name: ResultLifecycleState; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ResultLifecycleState" AS ENUM (
    'NOT_CONFIGURED',
    'DRAFT',
    'PUBLISHED',
    'WITHDRAWN'
);

--
-- Name: ResultNotificationStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ResultNotificationStatus" AS ENUM (
    'PENDING',
    'DELIVERED',
    'FAILED',
    'DEAD_LETTER'
);

--
-- Name: ResultNotificationType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ResultNotificationType" AS ENUM (
    'WINNER_NOTIFICATION',
    'CORRECTION_NOTIFICATION',
    'EVENT_ANNOUNCEMENT'
);

--
-- Name: ResultReportStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ResultReportStatus" AS ENUM (
    'PENDING',
    'REVIEWED',
    'RESOLVED',
    'DISMISSED'
);

--
-- Name: ResultRevisionStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ResultRevisionStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'SUPERSEDED',
    'WITHDRAWN'
);

--
-- Name: SupportTicketStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."SupportTicketStatus" AS ENUM (
    'OPEN',
    'IN_PROGRESS',
    'WAITING_USER',
    'RESOLVED'
);

--
-- Name: TeamStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TeamStatus" AS ENUM (
    'FORMING',
    'REGISTERED',
    'WAITLISTED',
    'CANCELLED'
);

--
-- Name: TekronEventVisibility; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TekronEventVisibility" AS ENUM (
    'HIDDEN',
    'PUBLISHED',
    'ENDED',
    'CANCELLED'
);

--
-- Name: TekronRegState; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TekronRegState" AS ENUM (
    'OPEN',
    'CLOSED',
    'SCHEDULED'
);

--
-- Name: TieRankingType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TieRankingType" AS ENUM (
    'COMPETITION',
    'DENSE'
);

--
-- Name: apply_club_membership_sessions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_club_membership_sessions() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  club_name text;
  notice_id uuid;
  idem text;
BEGIN
  IF public.current_user_id() IS NULL OR row_security_active('public.refresh_tokens'::regclass) THEN
    RAISE EXCEPTION 'Club session invalidation requires actor and full token visibility'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.users SET security_version = security_version + 1
  WHERE id = NEW.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Club member version update failed';
  END IF;

  UPDATE public.refresh_tokens SET revoked_at = clock_timestamp()
  WHERE user_id = NEW.user_id AND revoked_at IS NULL;
  IF EXISTS (SELECT FROM public.refresh_tokens WHERE user_id = NEW.user_id AND revoked_at IS NULL) THEN
    RAISE EXCEPTION 'Club session invalidation incomplete';
  END IF;

  -- Role-change notifications used to switch to the recipient's RLS identity.
  -- Preserve their payload, preference gate and existing idempotency keys.
  IF TG_OP = 'UPDATE' AND NEW.deleted_at IS NULL AND OLD.deleted_at IS NULL THEN
    SELECT name INTO STRICT club_name FROM public.clubs WHERE id = NEW.club_id;
    idem := encode(sha256(convert_to('ROLE_CHANGED' || NEW.user_id::text ||
                  NEW.club_id::text || NEW.role::text, 'UTF8')), 'hex');
    INSERT INTO public.notifications (id, user_id, title, body, type, metadata, idempotency_key)
    VALUES (gen_random_uuid(), NEW.user_id, 'Your role has been updated',
            'You are now a ' || NEW.role::text || ' in ' || club_name || '.', 'ROLE_CHANGED',
            jsonb_build_object(
              'schema_version', 1,
              'routing', jsonb_build_object('target', '/clubs/' || NEW.club_id::text,
                'fallback', '/clubs', 'params', jsonb_build_object('club_id', NEW.club_id)),
              'entity_ids', jsonb_build_object('club_id', NEW.club_id),
              'action_payload', jsonb_build_object('role', NEW.role)), idem)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING id INTO notice_id;

    IF notice_id IS NOT NULL AND NOT EXISTS (
        SELECT FROM public.notification_preferences WHERE user_id = NEW.user_id AND NOT push_enabled
    ) THEN
      INSERT INTO public.notification_jobs (id, payload, idempotency_key)
      VALUES (gen_random_uuid(), jsonb_build_object('notification_id', notice_id, 'user_id', NEW.user_id),
              'job:' || idem)
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    id uuid NOT NULL,
    title text NOT NULL,
    description text,
    start_time timestamp with time zone NOT NULL,
    end_time timestamp with time zone NOT NULL,
    location_name text,
    location_geofence public.geography(Point,4326),
    event_type public."EventType" NOT NULL,
    state public."EventState" DEFAULT 'DRAFT'::public."EventState" NOT NULL,
    visibility public."EventVisibility",
    registration_type public."RegistrationType" DEFAULT 'INDIVIDUAL'::public."RegistrationType" NOT NULL,
    attendance_type public."AttendanceType" DEFAULT 'SINGLE'::public."AttendanceType" NOT NULL,
    is_locked boolean DEFAULT false NOT NULL,
    max_capacity integer,
    registration_count integer DEFAULT 0 NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('english'::regconfig, ((COALESCE(title, ''::text) || ' '::text) || COALESCE(description, ''::text)))) STORED,
    audience public."EventAudience" DEFAULT 'ALL_STUDENTS'::public."EventAudience" NOT NULL,
    registration_start_time timestamp(6) with time zone,
    registration_end_time timestamp(6) with time zone,
    max_participants integer,
    slug text,
    registration_mode public."RegistrationMode" DEFAULT 'REQUIRED'::public."RegistrationMode" NOT NULL,
    fest_id uuid,
    department_id uuid,
    fest_visibility public."TekronEventVisibility",
    is_paid boolean DEFAULT false NOT NULL,
    price_paise bigint DEFAULT 0 NOT NULL,
    currency text DEFAULT 'INR'::text NOT NULL,
    refund_cutoff_at timestamp(6) with time zone,
    waitlist_enabled boolean DEFAULT true NOT NULL,
    registration_state public."TekronRegState" DEFAULT 'OPEN'::public."TekronRegState" NOT NULL,
    team_min integer,
    team_max integer,
    has_results boolean DEFAULT false NOT NULL,
    cert_enabled boolean DEFAULT false NOT NULL,
    points_config jsonb DEFAULT '{}'::jsonb NOT NULL,
    award_participation_points boolean DEFAULT false NOT NULL,
    content jsonb DEFAULT '{}'::jsonb NOT NULL,
    version integer DEFAULT 1 NOT NULL
);

ALTER TABLE ONLY public.events FORCE ROW LEVEL SECURITY;

--
-- Name: approve_event(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.approve_event(p_event_id uuid) RETURNS public.events
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_event events;
  v_caller_id UUID := current_user_id();
  v_is_global_admin BOOLEAN;
  v_is_mentor BOOLEAN;
BEGIN
  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;

  IF NOT FOUND OR v_event.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  IF v_event.state != 'PENDING_APPROVAL' THEN
    RAISE EXCEPTION 'Event must be in PENDING_APPROVAL state' USING ERRCODE = 'U0044';
  END IF;

  IF v_event.visibility IS NULL OR v_event.visibility::text NOT IN ('PUBLIC', 'UNLISTED', 'RESTRICTED') THEN
    RAISE EXCEPTION 'Event visibility must be selected before publication' USING ERRCODE = 'U0046';
  END IF;

  -- For REQUIRED events, valid registration window is required before publication
  IF v_event.registration_mode = 'REQUIRED' THEN
    IF v_event.registration_start_time IS NULL OR v_event.registration_end_time IS NULL OR v_event.registration_start_time >= v_event.registration_end_time THEN
      RAISE EXCEPTION 'Registration window must be configured before publication for registration-required events' USING ERRCODE = 'U0056';
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_caller_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) INTO v_is_global_admin;

  SELECT EXISTS (
    SELECT 1 FROM event_clubs ec
    WHERE ec.event_id = p_event_id
    AND ec.is_primary = true
    AND has_club_role(ec.club_id, v_caller_id, ARRAY['FACULTY_MENTOR'])
  ) INTO v_is_mentor;

  IF NOT v_is_global_admin AND NOT v_is_mentor THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  UPDATE events SET state = 'PUBLISHED' WHERE id = p_event_id AND state = 'PENDING_APPROVAL' RETURNING * INTO v_event;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Race condition: Event state changed during transaction' USING ERRCODE = 'U0045';
  END IF;

  RETURN v_event;
END;
$$;

--
-- Name: archive_event(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.archive_event(p_event_id uuid) RETURNS public.events
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_event events;
  v_caller_id UUID := current_user_id();
  v_is_global_admin BOOLEAN := false;
  v_is_club_admin BOOLEAN := false;
  v_old_state "EventState";
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  -- Lock row exclusively
  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_event.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  -- Role check: PLATFORM_ADMIN, FACULTY_ADMIN or primary club CLUB_ADMIN
  SELECT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_caller_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) INTO v_is_global_admin;

  SELECT EXISTS (
    SELECT 1 FROM event_clubs ec
    WHERE ec.event_id = p_event_id
      AND ec.is_primary = true
      AND has_club_role(ec.club_id, v_caller_id, ARRAY['CLUB_ADMIN'])
  ) INTO v_is_club_admin;

  IF NOT v_is_global_admin AND NOT v_is_club_admin THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  -- Idempotency: if already ARCHIVED, return immediately
  IF v_event.state = 'ARCHIVED' THEN
    RETURN v_event;
  END IF;

  IF v_event.state IN ('DRAFT', 'PENDING_APPROVAL') THEN
    RAISE EXCEPTION 'Only completed or cancelled events can be archived' USING ERRCODE = 'U0043';
  END IF;

  IF v_event.state = 'PUBLISHED' AND now() < v_event.end_time THEN
    RAISE EXCEPTION 'Cannot archive an event before its scheduled end time' USING ERRCODE = 'U0046';
  END IF;

  v_old_state := v_event.state;

  UPDATE events
  SET state = 'ARCHIVED',
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
        'archived_by', v_caller_id,
        'archived_at', now()
      ),
      updated_at = now()
  WHERE id = p_event_id AND (state = 'CANCELLED' OR (state = 'PUBLISHED' AND end_time <= now()))
  RETURNING * INTO v_event;

  IF NOT FOUND THEN
    SELECT * INTO v_event FROM events WHERE id = p_event_id;
    IF v_event.state = 'ARCHIVED' THEN
      RETURN v_event;
    END IF;
    RAISE EXCEPTION 'Race condition: Event state changed during transaction' USING ERRCODE = 'U0045';
  END IF;

  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
  VALUES (
    v_caller_id,
    'EVENT_ARCHIVED',
    'event',
    p_event_id,
    jsonb_build_object('state', v_old_state),
    jsonb_build_object('state', 'ARCHIVED'),
    now()
  );

  RETURN v_event;
END;
$$;

--
-- Name: audit_attendance_records_changes(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.audit_attendance_records_changes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  IF (TG_OP = 'DELETE') THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, previous_state, ip_address, created_at)
    VALUES (public.current_user_id(), 'DELETE', 'attendance_record', OLD.id, row_to_json(OLD)::jsonb, null, now());
    RETURN OLD;
  ELSIF (TG_OP = 'UPDATE') THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, ip_address, created_at)
    VALUES (public.current_user_id(), 'UPDATE', 'attendance_record', NEW.id, row_to_json(OLD)::jsonb, row_to_json(NEW)::jsonb, null, now());
    RETURN NEW;
  ELSIF (TG_OP = 'INSERT') THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address, created_at)
    VALUES (public.current_user_id(), 'INSERT', 'attendance_record', NEW.id, row_to_json(NEW)::jsonb, null, now());
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

--
-- Name: audit_club_membership_changes(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.audit_club_membership_changes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  IF (TG_OP = 'DELETE') THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, previous_state, ip_address, created_at)
    VALUES (public.current_user_id(), 'DELETE', 'club_membership', OLD.id, row_to_json(OLD)::jsonb, null, now());
    RETURN OLD;
  ELSIF (TG_OP = 'UPDATE') THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, ip_address, created_at)
    VALUES (public.current_user_id(), 'UPDATE', 'club_membership', NEW.id, row_to_json(OLD)::jsonb, row_to_json(NEW)::jsonb, null, now());
    RETURN NEW;
  ELSIF (TG_OP = 'INSERT') THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address, created_at)
    VALUES (public.current_user_id(), 'INSERT', 'club_membership', NEW.id, row_to_json(NEW)::jsonb, null, now());
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

--
-- Name: bind_tekron_job(uuid, integer, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bind_tekron_job(job_id uuid, attempt integer, token uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  started timestamptz;
BEGIN
  SELECT j.locked_at INTO started FROM public.jobs j
  WHERE j.id=job_id AND j.attempts=attempt AND j.status='RUNNING'
    AND j.lease_token=token FOR UPDATE;
  IF started IS NULL OR started <= clock_timestamp()-interval '5 minutes' THEN
    RAISE EXCEPTION 'Invalid or expired worker lease' USING ERRCODE='42501';
  END IF;
  PERFORM set_config('app.worker_claim', job_id::text || '/' || attempt::text, true);
  PERFORM set_config('app.worker_token', token::text, true);
END
$$;

--
-- Name: bulk_manual_mark_attendance(uuid, uuid[], text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bulk_manual_mark_attendance(p_session_id uuid, p_user_ids uuid[], p_reason text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_user_id UUID;
  v_processed INT := 0;
  v_rec attendance_records;
  v_deduped_ids UUID[];
BEGIN
  IF p_user_ids IS NULL OR array_length(p_user_ids, 1) = 0 THEN
    RETURN jsonb_build_object('processed', 0);
  END IF;

  -- Enforce 200-item maximum batch size
  IF array_length(p_user_ids, 1) > 200 THEN
    RAISE EXCEPTION 'BATCH_SIZE_EXCEEDED' USING ERRCODE = 'U0004';
  END IF;

  -- Deduplicate user IDs so duplicate submissions do not process twice
  SELECT COALESCE(array_agg(DISTINCT u), ARRAY[]::uuid[]) INTO v_deduped_ids
  FROM unnest(p_user_ids) AS u;

  FOREACH v_user_id IN ARRAY v_deduped_ids
  LOOP
    v_rec := public.manual_mark_attendance(p_session_id, v_user_id, 'PRESENT', p_reason);
    v_processed := v_processed + 1;
  END LOOP;

  RETURN jsonb_build_object('processed', v_processed);
END;
$$;

--
-- Name: campus_my_waitlist_position(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.campus_my_waitlist_position(p_event_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  WITH mine AS (
    SELECT r.id, r.team_id, r.registered_at
    FROM public.event_registrations r
    JOIN public.events e ON e.id = r.event_id
    WHERE r.event_id = p_event_id AND r.user_id = public.current_user_id()
      AND r.registration_status = 'WAITLISTED' AND r.deleted_at IS NULL
      AND e.fest_id IS NULL AND e.deleted_at IS NULL
  )
  SELECT CASE WHEN m.team_id IS NULL THEN (
    SELECT 1 + count(*)::integer FROM public.event_registrations r
    WHERE r.event_id = p_event_id AND r.team_id IS NULL
      AND r.registration_status = 'WAITLISTED' AND r.deleted_at IS NULL
      AND (r.registered_at, r.id) < (m.registered_at, m.id)
  ) ELSE (
    SELECT place FROM (
      SELECT t.id, row_number() OVER (ORDER BY min(r.registered_at), t.id)::integer AS place
      FROM public.teams t JOIN public.event_registrations r ON r.team_id = t.id
      WHERE t.event_id = p_event_id AND t.status = 'WAITLISTED'
        AND t.deleted_at IS NULL AND r.deleted_at IS NULL
      GROUP BY t.id
    ) ranked WHERE ranked.id = m.team_id
  ) END FROM mine m
$$;

--
-- Name: can_checkin(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_checkin(p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  SELECT public.is_src((SELECT fest_id FROM events WHERE id = p_event_id))
    OR EXISTS (
      SELECT 1 FROM event_staff es
      WHERE es.event_id = p_event_id
        AND es.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND es.can_checkin = true
        AND es.active = true AND (es.expires_at IS NULL OR es.expires_at>now())
    );
$$;

--
-- Name: can_manage_staff_incident(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_manage_staff_incident(p_fest_id uuid, p_dept_id uuid, p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT (
    public.is_src(p_fest_id)
    OR EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = p_fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          (fm.fest_role = 'HEAD' AND fm.department_id = p_dept_id)
          OR (fm.fest_role = 'SUBHEAD' AND fm.department_id = p_dept_id)
        )
    )
    OR (
      p_event_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.fest_members fm
        JOIN public.event_staff es ON es.user_id = fm.user_id AND es.event_id = p_event_id AND es.active = true AND (es.expires_at IS NULL OR es.expires_at>now())
        WHERE fm.fest_id = p_fest_id
          AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND fm.active = true
          AND fm.fest_role = 'SUBHEAD'
      )
    )
  );
$$;

--
-- Name: can_manage_staff_shift(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_manage_staff_shift(p_fest_id uuid, p_dept_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT (
    public.is_src(p_fest_id)
    OR EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = p_fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          (fm.fest_role = 'HEAD' AND fm.department_id = p_dept_id)
          OR (fm.fest_role = 'SUBHEAD' AND fm.can_manage_volunteers = true AND fm.department_id = p_dept_id)
        )
    )
  );
$$;

--
-- Name: can_report_staff_incident(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_report_staff_incident(p_fest_id uuid, p_dept_id uuid, p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT (
    public.can_manage_staff_incident(p_fest_id, p_dept_id, p_event_id)
    OR (
      p_event_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.fest_members fm
        JOIN public.event_staff es ON es.user_id = fm.user_id AND es.event_id = p_event_id AND es.active = true AND (es.expires_at IS NULL OR es.expires_at>now())
        WHERE fm.fest_id = p_fest_id
          AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND fm.active = true
          AND fm.fest_role = 'VOLUNTEER'
      )
    )
  );
$$;

--
-- Name: can_see_user_as_organizer(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_see_user_as_organizer(target_user_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.event_clubs ec
    JOIN public.club_memberships cm ON ec.club_id = cm.club_id
    WHERE cm.user_id = public.current_user_id()
    AND cm.role IN ('CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR')
    AND (
        EXISTS (
            SELECT 1 FROM public.event_registrations er
            WHERE er.event_id = ec.event_id
            AND er.user_id = target_user_id
        )
        OR EXISTS (
            SELECT 1 FROM public.attendance_sessions asess
            JOIN public.attendance_records ar ON ar.session_id = asess.id
            WHERE asess.event_id = ec.event_id
            AND ar.user_id = target_user_id
        )
    )
  );
END;
$$;

--
-- Name: can_view_staff_incident(uuid, uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_view_staff_incident(p_fest_id uuid, p_dept_id uuid, p_event_id uuid, p_reported_by uuid, p_assigned_to uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT (
    p_reported_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR p_assigned_to = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR public.can_manage_staff_incident(p_fest_id, p_dept_id, p_event_id)
  );
$$;

--
-- Name: can_view_staff_shift(uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_view_staff_shift(p_fest_id uuid, p_dept_id uuid, p_assigned_to uuid, p_created_by uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT (
    p_assigned_to = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR p_created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR public.can_manage_staff_shift(p_fest_id, p_dept_id)
  );
$$;

--
-- Name: can_view_staff_task(uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_view_staff_task(p_fest_id uuid, p_dept_id uuid, p_assigned_to uuid, p_created_by uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT (
    p_assigned_to = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR p_created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
    OR public.is_src(p_fest_id)
    OR EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = p_fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          (fm.fest_role = 'HEAD' AND fm.department_id = p_dept_id)
          OR (fm.fest_role = 'SUBHEAD' AND fm.can_manage_volunteers = true AND fm.department_id = p_dept_id)
        )
    )
  );
$$;

--
-- Name: can_view_team_event(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_view_team_event(p_event_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT CASE
    WHEN p_event_id IS NULL OR p_user_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = p_event_id
        AND e.deleted_at IS NULL
        AND (
          e.state IN ('PUBLISHED', 'ARCHIVED')
          OR e.created_by = p_user_id
          OR EXISTS (
            SELECT 1
            FROM public.event_clubs ec
            WHERE ec.event_id = e.id
              AND public.has_club_role(ec.club_id, p_user_id, ARRAY['CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR'])
          )
          OR public.current_user_global_role() IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
        )
    )
  END;
$$;

--
-- Name: can_view_team_roster(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_view_team_roster(p_team_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT CASE
    WHEN p_team_id IS NULL OR p_user_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.teams t
      WHERE t.id = p_team_id
        AND t.deleted_at IS NULL
        AND (
          t.leader_id = p_user_id
          OR public.is_team_member(t.id, p_user_id)
          OR EXISTS (
            SELECT 1
            FROM public.events e
            WHERE e.id = t.event_id
              AND e.deleted_at IS NULL
              AND e.created_by = p_user_id
          )
          OR EXISTS (
            SELECT 1
            FROM public.event_clubs ec
            WHERE ec.event_id = t.event_id
              AND public.has_club_role(ec.club_id, p_user_id, ARRAY['CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR'])
          )
          OR public.current_user_global_role() IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
        )
    )
  END;
$$;

--
-- Name: cancel_event(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_event(p_event_id uuid, p_reason text) RETURNS public.events
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_event events;
  v_caller_id UUID := current_user_id();
  v_is_global_admin BOOLEAN := false;
  v_is_club_admin BOOLEAN := false;
  v_old_state "EventState";
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  -- Lock row exclusively
  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_event.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  -- Role check: PLATFORM_ADMIN, FACULTY_ADMIN or primary club CLUB_ADMIN
  SELECT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_caller_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) INTO v_is_global_admin;

  SELECT EXISTS (
    SELECT 1 FROM event_clubs ec
    WHERE ec.event_id = p_event_id
      AND ec.is_primary = true
      AND has_club_role(ec.club_id, v_caller_id, ARRAY['CLUB_ADMIN'])
  ) INTO v_is_club_admin;

  IF NOT v_is_global_admin AND NOT v_is_club_admin THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  -- Idempotency: if already CANCELLED, return immediately
  IF v_event.state = 'CANCELLED' THEN
    RETURN v_event;
  END IF;

  IF v_event.state = 'DRAFT' THEN
    RAISE EXCEPTION 'Draft events cannot be cancelled; delete the draft instead' USING ERRCODE = 'U0043';
  END IF;

  IF v_event.state = 'ARCHIVED' THEN
    RAISE EXCEPTION 'Archived events cannot be cancelled' USING ERRCODE = 'U0044';
  END IF;

  v_old_state := v_event.state;

  UPDATE events
  SET state = 'CANCELLED',
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
        'cancellation_reason', p_reason,
        'cancelled_by', v_caller_id,
        'cancelled_at', now()
      ),
      updated_at = now()
  WHERE id = p_event_id AND state IN ('PUBLISHED', 'PENDING_APPROVAL')
  RETURNING * INTO v_event;

  IF NOT FOUND THEN
    SELECT * INTO v_event FROM events WHERE id = p_event_id;
    IF v_event.state = 'CANCELLED' THEN
      RETURN v_event;
    END IF;
    RAISE EXCEPTION 'Race condition: Event state changed during transaction' USING ERRCODE = 'U0045';
  END IF;

  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
  VALUES (
    v_caller_id,
    'EVENT_CANCELLED',
    'event',
    p_event_id,
    jsonb_build_object('state', v_old_state),
    jsonb_build_object('state', 'CANCELLED', 'cancellation_reason', p_reason),
    now()
  );

  RETURN v_event;
END;
$$;

--
-- Name: cancel_registration(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_registration(p_event_id uuid, p_user_id uuid) RETURNS uuid[]
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_caller_id UUID := current_user_id();
  v_reg event_registrations;
  v_promoted UUID[] := ARRAY[]::UUID[];
  v_new_count INT;
BEGIN
  IF v_caller_id != p_user_id AND NOT EXISTS (
    SELECT 1 FROM users WHERE id = v_caller_id AND global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  PERFORM 1 FROM events WHERE id = p_event_id FOR UPDATE;

  SELECT * INTO v_reg FROM event_registrations
  WHERE event_id = p_event_id AND user_id = p_user_id AND deleted_at IS NULL;

  IF NOT FOUND THEN RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'U0038'; END IF;

  UPDATE event_registrations
  SET deleted_at = now(), registration_status = 'CANCELLED'
  WHERE id = v_reg.id;

  IF v_reg.registration_status = 'REGISTERED' THEN
    UPDATE events SET registration_count = registration_count - 1 WHERE id = p_event_id;
    v_promoted := process_waitlist(p_event_id);
    SELECT registration_count INTO v_new_count FROM events WHERE id = p_event_id;
    PERFORM emit_event_live_update(p_event_id, 'registration_count', jsonb_build_object('count', v_new_count));
  END IF;

  RETURN v_promoted;
END;
$$;

--
-- Name: cancel_team(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_team(p_event_id uuid, p_team_id uuid) RETURNS uuid[]
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_caller_id UUID := current_user_id();
  v_team teams;
  v_event events;
  v_promoted UUID[] := ARRAY[]::UUID[];
BEGIN
  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;
  IF v_event.is_locked = true OR now() >= v_event.end_time + interval '24 hours' THEN
    RAISE EXCEPTION 'Event is locked' USING ERRCODE = 'U0030';
  END IF;

  SELECT * INTO v_team FROM teams WHERE id = p_team_id AND event_id = p_event_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found' USING ERRCODE = 'U0034'; END IF;

  -- Ensure caller is authorized (Leader or Admin)
  IF v_caller_id != v_team.leader_id AND NOT EXISTS (
    SELECT 1 FROM users WHERE id = v_caller_id AND global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  IF v_team.status = 'REGISTERED' THEN
    -- Release 1 team slot
    UPDATE events SET registration_count = GREATEST(0, registration_count - 1) WHERE id = p_event_id;
  END IF;

  UPDATE teams SET status = 'CANCELLED', deleted_at = now() WHERE id = p_team_id;
  UPDATE event_registrations SET deleted_at = now(), registration_status = 'CANCELLED' WHERE team_id = p_team_id AND deleted_at IS NULL;

  IF v_team.status = 'REGISTERED' THEN
    v_promoted := process_waitlist(p_event_id);
  END IF;

  RETURN v_promoted;
END;
$$;

--
-- Name: check_attendance_eligibility(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_attendance_eligibility(p_event_id uuid, p_user_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_reg_status TEXT;
  v_eligibility_scope_snapshot TEXT;
  v_academic_batch_id_snapshot UUID;
  v_event_audience TEXT;
  v_user_batch_id UUID;
  v_batch_match BOOLEAN;
BEGIN
  -- ── ENFORCE: Primary Club Admin cannot participate in their own event ──
  IF EXISTS (
    SELECT 1 FROM event_clubs ec
    JOIN club_memberships cm ON cm.club_id = ec.club_id
    WHERE ec.event_id = p_event_id
      AND ec.is_primary = true
      AND cm.user_id = p_user_id
      AND cm.role = 'CLUB_ADMIN'
      AND cm.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Primary Club Admin cannot participate in their own event' USING ERRCODE = 'U0004';
  END IF;

  -- ── Registration Check ──────────────────────────────────────────
  SELECT registration_status::text, eligibility_scope_snapshot::text, academic_batch_id_snapshot
  INTO v_reg_status, v_eligibility_scope_snapshot, v_academic_batch_id_snapshot
  FROM event_registrations
  WHERE event_id = p_event_id
    AND user_id = p_user_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_REGISTERED' USING ERRCODE = 'U0003';
  END IF;

  IF v_reg_status = 'WAITLISTED' THEN
    RAISE EXCEPTION 'WAITLISTED' USING ERRCODE = 'U0002';
  END IF;

  IF v_reg_status != 'REGISTERED' THEN
    -- Fail closed: CANCELLED or any future unknown status
    RAISE EXCEPTION 'REGISTRATION_NOT_ELIGIBLE' USING ERRCODE = 'U0004';
  END IF;

  -- ── Registration-Time Eligibility Snapshot Check ───────────────────
  IF v_eligibility_scope_snapshot IS NOT NULL THEN
    -- Snapshot exists, meaning eligibility was verified at registration time.
    -- We trust the snapshot entirely. No dynamic recomputation.
    RETURN;
  END IF;

  -- ── Fallback Academic Eligibility Check for Historical Registrations ──────────────────────────────────
  SELECT audience::text INTO v_event_audience
  FROM events
  WHERE id = p_event_id;

  IF v_event_audience = 'ALL_STUDENTS' THEN
    -- No batch restriction applies
    RETURN;
  END IF;

  -- Event audience = SPECIFIC_BATCHES: require matching batch
  SELECT batch_id INTO v_user_batch_id
  FROM user_academic_profiles
  WHERE user_id = p_user_id;

  IF NOT FOUND OR v_user_batch_id IS NULL THEN
    RAISE EXCEPTION 'ACADEMIC_PROFILE_MISSING' USING ERRCODE = 'U0012';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM event_audience_batches
    WHERE event_id = p_event_id
      AND batch_id = v_user_batch_id
  ) INTO v_batch_match;

  IF NOT v_batch_match THEN
    RAISE EXCEPTION 'ACADEMICALLY_INELIGIBLE' USING ERRCODE = 'U0013';
  END IF;

  -- All checks passed
  RETURN;
END;
$$;

--
-- Name: check_event_registration_mode_invariants(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_event_registration_mode_invariants() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  -- 1. Guard REQUIRED -> NOT_REQUIRED transition when active registrations or teams exist
  IF NEW.registration_mode = 'NOT_REQUIRED' AND (OLD.registration_mode = 'REQUIRED' OR OLD.registration_mode IS NULL) THEN
    IF EXISTS (
      SELECT 1 FROM event_registrations
      WHERE event_id = NEW.id AND deleted_at IS NULL
    ) OR EXISTS (
      SELECT 1 FROM teams
      WHERE event_id = NEW.id AND deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Cannot change registration mode to NOT_REQUIRED when registrations or teams exist'
        USING ERRCODE = 'U0059';
    END IF;
  END IF;

  -- 2. Guard PUBLISHED events entering or remaining in REQUIRED mode: must have a valid registration window
  IF NEW.state = 'PUBLISHED' AND NEW.registration_mode = 'REQUIRED' THEN
    IF NEW.registration_start_time IS NULL
       OR NEW.registration_end_time IS NULL
       OR NEW.registration_start_time >= NEW.registration_end_time
       OR NEW.registration_end_time > NEW.end_time THEN
      RAISE EXCEPTION 'Published events in REQUIRED registration mode must have a valid registration window'
        USING ERRCODE = 'U0056';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

--
-- Name: check_event_registration_mode_transition(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_event_registration_mode_transition() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  IF NEW.registration_mode = 'NOT_REQUIRED' AND OLD.registration_mode = 'REQUIRED' THEN
    IF EXISTS (
      SELECT 1 FROM event_registrations
      WHERE event_id = NEW.id AND deleted_at IS NULL
    ) OR EXISTS (
      SELECT 1 FROM teams
      WHERE event_id = NEW.id AND deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Cannot change registration mode to NOT_REQUIRED when registrations or teams exist'
        USING ERRCODE = 'U0059';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

--
-- Name: claim_tekron_jobs(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.claim_tekron_jobs() RETURNS TABLE(id uuid, kind text, payload jsonb, attempts integer, lease_token uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.jobs j SET status='FAILED', locked_at=NULL, lease_token=NULL,
    last_error=coalesce(j.last_error,'worker lease expired on final attempt'), updated_at=now()
  WHERE j.status='RUNNING' AND j.attempts>=5
    AND coalesce(j.locked_at,j.updated_at) <= now()-interval '5 minutes';

  RETURN QUERY
  WITH due AS (
    SELECT q.id FROM public.jobs q
    WHERE q.attempts<5 AND (
      (q.status='PENDING' AND q.run_at<=now()) OR
      (q.status='RUNNING' AND coalesce(q.locked_at,q.updated_at)<=now()-interval '5 minutes'))
    ORDER BY q.run_at, q.id LIMIT 20 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.jobs j SET status='RUNNING', attempts=j.attempts+1,
    lease_token=gen_random_uuid(), locked_at=clock_timestamp(), updated_at=now()
  FROM due WHERE j.id=due.id
  RETURNING j.id,j.kind,j.payload,j.attempts,j.lease_token;
END
$$;

--
-- Name: classify_leaderboard_score_category(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.classify_leaderboard_score_category(p_reason text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    -- 1. ATTENDANCE CATEGORY
    WHEN trim(COALESCE(p_reason, '')) = 'ATTENDANCE'
      OR p_reason ILIKE 'ATTENDANCE:%'
      OR p_reason ILIKE 'ATTENDANCE -%'
      OR p_reason ILIKE 'ATTENDED:%'
      OR trim(COALESCE(p_reason, '')) = 'Attended Tech Symposium'
      THEN 'ATTENDANCE'

    -- 2. COMPETITION CATEGORY
    WHEN trim(COALESCE(p_reason, '')) = 'COMPETITION'
      OR p_reason ILIKE 'COMPETITION:%'
      OR p_reason ILIKE 'COMPETITION -%'
      OR trim(COALESCE(p_reason, '')) = 'RESULT'
      OR p_reason ILIKE 'RESULT:%'
      OR trim(COALESCE(p_reason, '')) = 'AWARD'
      OR p_reason ILIKE 'AWARD:%'
      OR trim(COALESCE(p_reason, '')) = 'PODIUM'
      OR p_reason ILIKE 'PODIUM:%'
      OR trim(COALESCE(p_reason, '')) IN ('1ST_PLACE', '2ND_PLACE', '3RD_PLACE')
      THEN 'COMPETITION'

    -- 3. CONTRIBUTION CATEGORY
    WHEN trim(COALESCE(p_reason, '')) = 'CONTRIBUTION'
      OR p_reason ILIKE 'CONTRIBUTION:%'
      OR p_reason ILIKE 'CONTRIBUTION -%'
      OR trim(COALESCE(p_reason, '')) = 'PROJECT_CONTRIBUTION'
      OR p_reason ILIKE 'PROJECT_CONTRIBUTION:%'
      OR trim(COALESCE(p_reason, '')) = 'OPEN_SOURCE'
      OR p_reason ILIKE 'OPEN_SOURCE:%'
      OR trim(COALESCE(p_reason, '')) = 'VOLUNTEER'
      OR p_reason ILIKE 'VOLUNTEER:%'
      OR trim(COALESCE(p_reason, '')) = 'MENTORSHIP'
      OR p_reason ILIKE 'MENTORSHIP:%'
      THEN 'CONTRIBUTION'

    -- 4. UNKNOWN / OTHER (Unknown reasons must NOT silently become contribution points)
    ELSE 'OTHER'
  END;
$$;

--
-- Name: create_team(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_team(p_event_id uuid, p_name text) RETURNS json
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_caller_id UUID := current_user_id();
  v_team teams;
  v_reg event_registrations;
  v_event events;
  v_normalized_name TEXT := lower(trim(p_name));
  v_min_team_size INT;
  v_initial_status TEXT := 'FORMING';
  v_reg_status TEXT := 'WAITLISTED';
  v_active_participants INT;
BEGIN
  IF v_caller_id IS NULL THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001'; END IF;

  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032'; END IF;

  -- ENFORCE: Primary Club Admin cannot participate in their own event
  IF EXISTS (
    SELECT 1 FROM event_clubs ec
    JOIN club_memberships cm ON cm.club_id = ec.club_id
    WHERE ec.event_id = p_event_id
      AND ec.is_primary = true
      AND cm.user_id = v_caller_id
      AND cm.role = 'CLUB_ADMIN'
      AND cm.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Primary Club Admin cannot participate in their own event' USING ERRCODE = 'U0004';
  END IF;

  IF v_event.state != 'PUBLISHED' THEN RAISE EXCEPTION 'Event not published' USING ERRCODE = 'U0033'; END IF;

  IF v_event.registration_mode = 'NOT_REQUIRED' THEN
    RAISE EXCEPTION 'Registration is not required for this event' USING ERRCODE = 'U0056';
  END IF;

  IF v_event.registration_type != 'TEAM' THEN RAISE EXCEPTION 'Event does not support teams' USING ERRCODE = 'U0035'; END IF;
  IF v_event.is_locked = true OR now() >= v_event.end_time + interval '24 hours' THEN
    RAISE EXCEPTION 'Event is locked' USING ERRCODE = 'U0030';
  END IF;

  -- ENFORCE: Registration window must be configured and open (now >= registration_start_time AND now < registration_end_time)
  IF v_event.registration_start_time IS NULL OR v_event.registration_end_time IS NULL THEN
    RAISE EXCEPTION 'Registration is closed for this event' USING ERRCODE = 'U0056';
  END IF;
  IF now() < v_event.registration_start_time THEN
    RAISE EXCEPTION 'Registration has not opened yet' USING ERRCODE = 'U0056';
  END IF;
  IF now() >= v_event.registration_end_time THEN
    RAISE EXCEPTION 'Registration is closed for this event' USING ERRCODE = 'U0056';
  END IF;

  -- ENFORCE: Registration Eligibility
  IF v_event.audience = 'SPECIFIC_BATCHES' THEN
    IF NOT EXISTS (
      SELECT 1 FROM user_academic_profiles uap
      JOIN event_audience_batches eab ON eab.batch_id = uap.batch_id
      WHERE uap.user_id = v_caller_id AND eab.event_id = p_event_id
    ) THEN
      RAISE EXCEPTION 'ACADEMICALLY_INELIGIBLE' USING ERRCODE = 'U0031';
    END IF;
  END IF;

  -- User cannot already be in an active team for this event
  IF EXISTS (
    SELECT 1 FROM event_registrations
    WHERE event_id = p_event_id AND user_id = v_caller_id AND deleted_at IS NULL AND registration_status != 'CANCELLED'
  ) THEN
    RAISE EXCEPTION 'Already in a team for this event.' USING ERRCODE = 'U0020';
  END IF;

  -- ENFORCE: Team Name Uniqueness
  IF EXISTS (SELECT 1 FROM teams WHERE event_id = p_event_id AND normalized_name = v_normalized_name AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'TEAM_NAME_TAKEN' USING ERRCODE = 'U0055';
  END IF;

  -- Count only active REGISTERED participants (WAITLISTED and CANCELLED do NOT consume participant capacity)
  SELECT count(*) INTO v_active_participants
  FROM event_registrations
  WHERE event_id = p_event_id
    AND deleted_at IS NULL
    AND registration_status = 'REGISTERED';

  v_min_team_size := COALESCE((v_event.metadata->>'minimum_team_size')::INT, 1);

  -- Initial team size with leader is 1
  IF 1 >= v_min_team_size THEN
    -- Minimum satisfied on creation: verify both team capacity and participant capacity
    IF (v_event.max_capacity IS NULL OR v_event.registration_count < v_event.max_capacity)
       AND (v_event.max_participants IS NULL OR v_active_participants < v_event.max_participants) THEN
      v_initial_status := 'REGISTERED';
      v_reg_status := 'REGISTERED';
      UPDATE events SET registration_count = registration_count + 1 WHERE id = p_event_id;
    ELSE
      -- Capacity full (either team slots or participant cap reached) -> waitlist
      v_initial_status := 'WAITLISTED';
      v_reg_status := 'WAITLISTED';
    END IF;
  ELSE
    v_initial_status := 'FORMING';
    v_reg_status := 'WAITLISTED';
  END IF;

  BEGIN
    INSERT INTO teams (id, event_id, name, normalized_name, leader_id, status)
    VALUES (gen_random_uuid(), p_event_id, p_name, v_normalized_name, v_caller_id, v_initial_status::"TeamStatus")
    RETURNING * INTO v_team;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'TEAM_NAME_TAKEN' USING ERRCODE = 'U0055';
  END;

  INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, eligibility_scope_snapshot, academic_batch_id_snapshot)
  VALUES (
    gen_random_uuid(), p_event_id, v_caller_id, v_team.id, v_reg_status::"RegistrationStatus",
    CASE WHEN v_reg_status = 'REGISTERED' THEN v_event.audience ELSE NULL END,
    CASE WHEN v_reg_status = 'REGISTERED' AND v_event.audience = 'SPECIFIC_BATCHES' THEN (SELECT batch_id FROM user_academic_profiles WHERE user_id = v_caller_id) ELSE NULL END
  )
  RETURNING * INTO v_reg;

  RETURN json_build_object('team_id', v_team.id, 'status', v_initial_status, 'registration_id', v_reg.id);
END;
$$;

--
-- Name: current_tekron_email(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_tekron_email() RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT nullif(current_setting('app.tekron_email', true), '');
$$;

--
-- Name: current_user_global_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_user_global_role() RETURNS text
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT global_role::text FROM public.users WHERE id = public.current_user_id();
$$;

--
-- Name: current_user_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_user_id() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid;
$$;

--
-- Name: delete_event(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_event(p_event_id uuid) RETURNS public.events
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_caller_id UUID := current_user_id();
  v_event events;
  v_reg_count INT;
  v_team_count INT;
  v_att_count INT;
  v_result_count INT;
  v_is_global_admin BOOLEAN := false;
  v_is_club_admin BOOLEAN := false;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  -- Exclusively lock the event row
  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_event.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  -- Verify caller has CLUB_ADMIN role on primary club or is PLATFORM_ADMIN / FACULTY_ADMIN
  SELECT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_caller_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) INTO v_is_global_admin;

  SELECT EXISTS (
    SELECT 1 FROM event_clubs ec
    WHERE ec.event_id = p_event_id
      AND ec.is_primary = true
      AND has_club_role(ec.club_id, v_caller_id, ARRAY['CLUB_ADMIN'])
  ) INTO v_is_club_admin;

  IF NOT v_is_global_admin AND NOT v_is_club_admin THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  IF v_event.state != 'DRAFT' THEN
    RAISE EXCEPTION 'Cannot delete a non-draft event. Published or past events must be cancelled or archived instead.' USING ERRCODE = 'U0043';
  END IF;

  -- Verify active dependent records while holding the row lock
  SELECT count(*) INTO v_reg_count FROM event_registrations WHERE event_id = p_event_id AND deleted_at IS NULL;
  SELECT count(*) INTO v_team_count FROM teams WHERE event_id = p_event_id AND deleted_at IS NULL;
  SELECT count(*) INTO v_att_count FROM attendance_sessions WHERE event_id = p_event_id AND deleted_at IS NULL;
  SELECT count(*) INTO v_result_count FROM event_results WHERE event_id = p_event_id;

  IF v_event.registration_count > 0 OR v_reg_count > 0 OR v_team_count > 0 OR v_att_count > 0 OR v_result_count > 0 THEN
    RAISE EXCEPTION 'Cannot delete an event with existing registrations or historical records.' USING ERRCODE = 'U0058';
  END IF;

  UPDATE events SET deleted_at = now() WHERE id = p_event_id RETURNING * INTO v_event;

  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
  VALUES (
    v_caller_id, 'EVENT_DELETE', 'events', p_event_id,
    jsonb_build_object('state', 'DRAFT', 'deleted_at', null),
    jsonb_build_object('state', 'DRAFT', 'deleted_at', v_event.deleted_at),
    now()
  );

  RETURN v_event;
END;
$$;

--
-- Name: emit_event_live_update(uuid, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.emit_event_live_update(p_event_id uuid, p_type text, p_payload jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'event_' || p_event_id || '_live',
    json_build_object('type', p_type, 'payload', p_payload)::text
  );
END;
$$;

--
-- Name: event_has_released_form(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.event_has_released_form(p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.event_forms ef
    WHERE ef.event_id = p_event_id
      AND ef.published_at IS NOT NULL
      AND ef.release_at IS NOT NULL
      AND ef.release_at <= now()
  );
$$;

--
-- Name: find_user_by_institutional_email(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.find_user_by_institutional_email(p_email text) RETURNS TABLE(id uuid, email text, full_name text, avatar_url text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_email IS NULL THEN
    RETURN;
  END IF;

  -- Strictly enforce institutional domains
  IF NOT (LOWER(p_email) LIKE '%@adypu.edu.in' OR LOWER(p_email) LIKE '%@newtonschool.co') THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT u.id, u.email, u.full_name, u.avatar_url
  FROM users u
  WHERE LOWER(u.email) = LOWER(p_email)
    AND u.deleted_at IS NULL;
END;
$$;

--
-- Name: finish_tekron_job(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finish_tekron_job(next_state text, detail text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  IF next_state IS NULL OR next_state NOT IN ('DONE','PENDING','FAILED') THEN
    RAISE EXCEPTION 'Invalid worker transition' USING ERRCODE='22023';
  END IF;
  UPDATE public.jobs j SET
    status=CASE WHEN next_state='PENDING' AND j.attempts>=5 THEN 'FAILED'::public."JobStatus"
                ELSE next_state::public."JobStatus" END,
    run_at=CASE WHEN next_state='PENDING' THEN now()+make_interval(secs=>30*(1 << greatest(j.attempts-1,0)))
                ELSE j.run_at END,
    locked_at=NULL,lease_token=NULL,updated_at=now(),
    last_error=CASE WHEN next_state<>'DONE' THEN detail END
  WHERE j.id=nullif(split_part(current_setting('app.worker_claim',true),'/',1),'')::uuid
    AND j.attempts::text=split_part(current_setting('app.worker_claim',true),'/',2)
    AND j.lease_token::text=current_setting('app.worker_token',true)
    AND j.status='RUNNING' AND j.locked_at>clock_timestamp()-interval '5 minutes';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired worker lease' USING ERRCODE='42501';
  END IF;
END
$$;

--
-- Name: get_active_rate_limit_overrides(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_active_rate_limit_overrides() RETURNS TABLE(id uuid, subject_type text, subject text, mode text, custom_max integer, expires_at timestamp with time zone, reason text, created_by uuid, created_at timestamp with time zone)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT id, subject_type, subject, mode, custom_max, expires_at, reason, created_by, created_at
  FROM rate_limit_overrides
  WHERE expires_at > CURRENT_TIMESTAMP;
$$;

--
-- Name: get_authorized_team_rosters(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_authorized_team_rosters(p_team_ids uuid[]) RETURNS TABLE(team_id uuid, user_id uuid, full_name text, registration_status text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT
    er.team_id,
    er.user_id,
    COALESCE(u.full_name, 'Unknown') AS full_name,
    er.registration_status::text AS registration_status
  FROM public.teams t
  INNER JOIN public.event_registrations er
    ON er.team_id = t.id
    AND er.deleted_at IS NULL
  LEFT JOIN public.users u
    ON u.id = er.user_id
  WHERE public.current_user_id() IS NOT NULL
    AND p_team_ids IS NOT NULL
    AND t.id = ANY(p_team_ids)
    AND t.deleted_at IS NULL
    AND public.can_view_team_roster(t.id, public.current_user_id())
  ORDER BY er.registered_at ASC, er.id ASC;
$$;

--
-- Name: get_event_participant_count(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_event_participant_count(p_event_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT COUNT(*)::int
  FROM event_registrations
  WHERE event_id = p_event_id
    AND deleted_at IS NULL
    AND registration_status = 'REGISTERED';
$$;

--
-- Name: get_events_participant_counts(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_events_participant_counts(p_event_ids uuid[]) RETURNS TABLE(event_id uuid, participant_count integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT event_id, COUNT(*)::int as participant_count
  FROM event_registrations
  WHERE event_id = ANY(p_event_ids)
    AND deleted_at IS NULL
    AND registration_status = 'REGISTERED'
  GROUP BY event_id;
$$;

--
-- Name: get_rate_limit_settings(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_rate_limit_settings() RETURNS TABLE(bucket text, max_total integer, enabled boolean, updated_by uuid, updated_at timestamp with time zone)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT bucket, max_total, enabled, updated_by, updated_at
  FROM rate_limit_settings;
$$;

--
-- Name: get_session_qr_context(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_session_qr_context(p_session_id uuid) RETURNS TABLE(qr_secret text, open_at timestamp with time zone, close_at timestamp with time zone, event_id uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  RETURN QUERY
  SELECT s.qr_secret, s.open_at, s.close_at, s.event_id
  FROM attendance_sessions s
  WHERE s.id = p_session_id AND s.deleted_at IS NULL;
END;
$$;

--
-- Name: get_student_leaderboard_base(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_student_leaderboard_base() RETURNS TABLE(user_id uuid, display_name text, total_points integer, attendance_points integer, contribution_points integer, competition_points integer, last_refreshed_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT
    u.id AS user_id,
    CASE
      WHEN is_student_identity_hidden(u.id) THEN 'Anonymous Student'
      ELSE u.full_name
    END AS display_name,
    COALESCE(SUM(ls.points), 0)::INTEGER AS total_points,
    COALESCE(SUM(CASE WHEN classify_leaderboard_score_category(ls.reason) = 'ATTENDANCE' THEN ls.points ELSE 0 END), 0)::INTEGER AS attendance_points,
    COALESCE(SUM(CASE WHEN classify_leaderboard_score_category(ls.reason) = 'CONTRIBUTION' THEN ls.points ELSE 0 END), 0)::INTEGER AS contribution_points,
    COALESCE(SUM(CASE WHEN classify_leaderboard_score_category(ls.reason) = 'COMPETITION' THEN ls.points ELSE 0 END), 0)::INTEGER AS competition_points,
    now() AS last_refreshed_at
  FROM users u
  LEFT JOIN leaderboard_scores ls ON u.id = ls.user_id
  WHERE u.deleted_at IS NULL
  GROUP BY u.id, u.full_name;
$$;

--
-- Name: get_team_leader_display_names(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_team_leader_display_names(p_team_ids uuid[]) RETURNS TABLE(team_id uuid, leader_name text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT
    t.id AS team_id,
    CASE
      WHEN public.can_view_team_roster(t.id, public.current_user_id())
        OR u.id = public.current_user_id()
        OR public.is_student_profile_public(u.id)
        OR public.is_published_project_participant(u.id)
        OR public.is_published_result_winner(u.id)
      THEN COALESCE(u.full_name, 'Team Leader')
      ELSE 'Team Leader'
    END AS leader_name
  FROM public.teams t
  LEFT JOIN public.users u ON u.id = t.leader_id
  WHERE public.current_user_id() IS NOT NULL
    AND p_team_ids IS NOT NULL
    AND t.id = ANY(p_team_ids)
    AND t.deleted_at IS NULL
    AND (
      t.leader_id = public.current_user_id()
      OR public.is_team_member(t.id, public.current_user_id())
      OR public.can_view_team_event(t.event_id, public.current_user_id())
    );
$$;

--
-- Name: get_team_member_counts(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_team_member_counts(p_team_ids uuid[]) RETURNS TABLE(team_id uuid, member_count integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT
    t.id AS team_id,
    COUNT(er.id)::integer AS member_count
  FROM public.teams t
  LEFT JOIN public.event_registrations er
    ON er.team_id = t.id
    AND er.deleted_at IS NULL
  WHERE public.current_user_id() IS NOT NULL
    AND p_team_ids IS NOT NULL
    AND t.id = ANY(p_team_ids)
    AND t.deleted_at IS NULL
    AND (
      t.leader_id = public.current_user_id()
      OR public.is_team_member(t.id, public.current_user_id())
      OR public.can_view_team_event(t.event_id, public.current_user_id())
    )
  GROUP BY t.id;
$$;

--
-- Name: get_team_member_ids(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_team_member_ids(p_event_id uuid, p_team_id uuid) RETURNS TABLE(user_id uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
    v_caller_id uuid := current_user_id();
BEGIN
    -- Verify the team belongs to the event and the requesting user is a member/leader
    IF NOT EXISTS (
        SELECT 1 FROM public.teams t
        LEFT JOIN public.event_registrations er ON er.team_id = t.id AND er.user_id = v_caller_id AND er.deleted_at IS NULL
        WHERE t.id = p_team_id
          AND t.event_id = p_event_id
          AND t.deleted_at IS NULL
          AND (t.leader_id = v_caller_id OR er.id IS NOT NULL)
    ) THEN
        RETURN;
    END IF;

    -- Return only the user_ids of active team members
    RETURN QUERY
    SELECT er.user_id
    FROM public.event_registrations er
    WHERE er.team_id = p_team_id
      AND er.event_id = p_event_id
      AND er.deleted_at IS NULL;
END;
$$;

--
-- Name: get_team_members(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_team_members(p_team_id uuid) RETURNS uuid[]
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT COALESCE(array_agg(user_id), ARRAY[]::UUID[]) FROM event_registrations WHERE team_id = p_team_id AND deleted_at IS NULL;
$$;

--
-- Name: hackathon_active_judge(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_active_judge(aid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_judge_assignments a
 JOIN public.hackathon_editions e ON e.id=a.edition_id AND e.status='ACTIVE'
 JOIN public.hackathon_campuses c ON c.id=a.campus_id AND c.edition_id=e.id
 JOIN public.events ev ON ev.id=c.event_id AND ev.fest_id=e.fest_id
 JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.user_id=a.user_id AND m.active
 WHERE a.id=aid AND a.active AND m.fest_role::text='JUDGE' AND m.department_id IS NOT DISTINCT FROM ev.department_id
 AND NOT EXISTS(SELECT FROM public.hackathon_participants p WHERE p.edition_id=a.edition_id AND p.user_id=a.user_id));
$$;

--
-- Name: hackathon_award_ready(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_award_ready(tid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_team_meta m JOIN public.hackathon_editions e ON e.id=m.edition_id
 JOIN public.hackathon_campuses c ON c.id=m.campus_id JOIN public.fest_results f ON f.event_id=c.event_id
 WHERE m.team_id=tid AND m.track_status='WINNER' AND e.status='ACTIVE' AND f.kind='FINAL' AND f.status='PUBLISHED'
 AND now()>=f.published_at+make_interval(mins=>e.appeal_window_minutes)
 AND NOT EXISTS(SELECT FROM public.hackathon_appeals a WHERE a.campus_id=c.id AND a.status IN ('OPEN','REVIEWING'))
 AND public.hackathon_scope(c.id,ARRAY['HEAD']));
$$;

--
-- Name: hackathon_broadcast_users(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_broadcast_users(eid uuid, cid uuid, aud text) RETURNS TABLE(user_id uuid)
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

--
-- Name: hackathon_competing(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_competing(eid uuid, uid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_participants p JOIN public.hackathon_campuses c ON c.edition_id=p.edition_id
 WHERE p.edition_id=eid AND p.user_id=uid AND public.hackathon_scope(c.id,ARRAY['HEAD']));
$$;

--
-- Name: hackathon_ed_admin(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_ed_admin(eid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_editions WHERE id=eid AND public.is_src(fest_id));
$$;

--
-- Name: hackathon_entry_allowed(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_entry_allowed(ev uuid, reg uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT NOT EXISTS(SELECT FROM public.hackathon_campuses WHERE event_id=ev)
 OR EXISTS(SELECT FROM public.hackathon_campuses c JOIN public.hackathon_editions e ON e.id=c.edition_id
 JOIN public.event_registrations r ON r.event_id=c.event_id
 JOIN public.teams t ON t.id=r.team_id AND t.event_id=r.event_id AND t.deleted_at IS NULL
 JOIN public.hackathon_team_meta m ON m.team_id=t.id AND m.campus_id=c.id AND m.edition_id=e.id
 WHERE c.event_id=ev AND e.status='ACTIVE' AND r.id=reg AND r.deleted_at IS NULL AND r.registration_status='REGISTERED'
 AND c.current_phase IN ('CHECKIN','OPENING','PS_BRIEFING','HACKING','FINAL_SUBMISSION','DEMOS','JUDGING')
 AND m.track_status IN ('R2_CONFIRMED','R2_CHECKED_IN','FINAL_SUBMITTED','WINNER'));
$$;

--
-- Name: hackathon_guard_checkin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_guard_checkin() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
 IF NOT public.hackathon_entry_allowed(NEW.event_id,NEW.registration_id) THEN
   RAISE EXCEPTION 'Check campus phase, registration and confirmed RSVP' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;

--
-- Name: hackathon_guard_handover(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_guard_handover() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM public.fest_results f JOIN public.hackathon_campuses c ON c.event_id=f.event_id WHERE f.id=NEW.result_id) THEN RETURN NEW; END IF;
 IF NOT NEW.prize_handed_over OR NOT public.hackathon_award_ready(NEW.team_id)
 OR NOT EXISTS(SELECT FROM public.fest_results WHERE id=NEW.result_id AND kind='FINAL' AND status='PUBLISHED') THEN
   RAISE EXCEPTION 'Handover requires settled final awards' USING ERRCODE='23514';
 END IF;
 UPDATE public.hackathon_winner_logistics SET locked_at=now(),updated_at=now()
 WHERE team_id=NEW.team_id AND verification_status='VERIFIED' AND tekron_pass_status='ISSUED'
 AND (NOT accommodation_required OR accommodation_status IN ('CONFIRMED','CANCELLED')) AND locked_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Check winner documents, passes and accommodation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

--
-- Name: hackathon_judge_user(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_judge_user(cid uuid, p_email text) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT u.id FROM public.users u WHERE lower(u.email)=p_email AND u.deleted_at IS NULL
 AND public.hackathon_scope(cid,ARRAY['HEAD']);
$$;

--
-- Name: hackathon_judges_team(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_judges_team(tid uuid, rnd text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_judge_team_assignments j
 JOIN public.hackathon_judge_assignments a ON a.id=j.assignment_id AND a.user_id=j.judge_user_id AND a.round=j.round
 WHERE j.team_id=tid AND j.round=rnd AND j.judge_user_id=public.current_user_id()
 AND NOT j.excluded_due_to_coi AND a.coi_declared AND NOT a.coi_has_conflict AND public.hackathon_active_judge(a.id)
 AND public.hackathon_review_open(j.campus_id,j.round));
$$;

--
-- Name: hackathon_link_event(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_link_event() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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

--
-- Name: hackathon_lock_rubric(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_lock_rubric() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
 UPDATE public.hackathon_rubrics SET locked=true WHERE id=NEW.rubric_id AND NOT locked;
 RETURN NEW;
END $$;

--
-- Name: hackathon_problem_usage(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_problem_usage(cid uuid, pid uuid, tid uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT count(*)::int FROM public.hackathon_team_meta m
 WHERE m.campus_id=cid AND m.problem_statement_id=pid AND m.team_id<>tid
 AND EXISTS(SELECT FROM public.teams t JOIN public.hackathon_campuses c ON c.event_id=t.event_id
   WHERE c.id=cid AND t.id=tid AND public.is_team_member(tid,public.current_user_id()))
$$;

--
-- Name: hackathon_public_counts(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_public_counts(cid uuid) RETURNS TABLE(teams integer, submitted integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT count(t.id)::int,count(s.id)::int FROM public.hackathon_campuses c
 JOIN public.hackathon_editions e ON e.id=c.edition_id AND e.status='ACTIVE'
 JOIN public.events ev ON ev.id=c.event_id AND ev.deleted_at IS NULL AND ev.fest_visibility='PUBLISHED'
 JOIN public.teams t ON t.event_id=c.event_id AND t.deleted_at IS NULL
 LEFT JOIN public.hackathon_submissions s ON s.team_id=t.id AND s.round='ROUND_1_PPT' AND s.status IN ('SUBMITTED','LOCKED','LATE')
 WHERE c.id=cid;
$$;

--
-- Name: hackathon_public_winners(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_public_winners(p_slug text) RETURNS TABLE(code text, display_name text, team_id uuid, team_name text, placement integer, label text, prize_note text, published_at timestamp with time zone)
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

--
-- Name: hackathon_ready(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_ready(cid uuid, rnd text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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

--
-- Name: hackathon_register(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_register() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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
      IF (TG_OP='INSERT' OR OLD.deleted_at IS NOT NULL OR OLD.team_id IS DISTINCT FROM NEW.team_id
          OR OLD.registration_status NOT IN ('REGISTERED','PENDING_PAYMENT','WAITLISTED'))
         AND NOT EXISTS(SELECT FROM public.hackathon_editions e WHERE e.id=c.edition_id AND e.status='ACTIVE'
           AND (e.reg_opens_at IS NULL OR now()>=e.reg_opens_at) AND (e.reg_closes_at IS NULL OR now()<e.reg_closes_at)
           AND c.current_phase IN ('REGISTRATION','R1_SUBMISSION')) THEN
        RAISE EXCEPTION 'Hackathon registration is closed' USING ERRCODE='23514';
      END IF;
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

--
-- Name: hackathon_result_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_result_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE c public.hackathon_campuses%ROWTYPE;
BEGIN
 SELECT * INTO c FROM public.hackathon_campuses WHERE event_id=NEW.event_id;
 IF NOT FOUND OR NEW.status=OLD.status THEN RETURN NEW; END IF;
 IF NOT EXISTS (SELECT FROM public.hackathon_editions WHERE id=c.edition_id AND status='ACTIVE') THEN
   RAISE EXCEPTION 'Edition is not active' USING ERRCODE='23514';
 END IF;
 IF NEW.status='PUBLISHED' THEN
   IF NEW.kind='FINAL' AND (c.current_phase NOT IN ('DEMOS','JUDGING') OR
      (SELECT count(*) FROM public.fest_result_entries WHERE result_id=NEW.id)<>1 OR
      NOT EXISTS(SELECT FROM public.fest_result_entries WHERE result_id=NEW.id AND placement=1)) THEN
     RAISE EXCEPTION 'One first-place winner required per campus' USING ERRCODE='23514';
   END IF;
   IF NEW.kind='SHORTLIST' AND (c.current_phase<>'R1_EVAL' OR
      (SELECT count(*) FROM public.fest_result_entries WHERE result_id=NEW.id)+
      (SELECT count(*) FROM public.hackathon_team_meta WHERE campus_id=c.id AND direct_entry_approved_at IS NOT NULL)>c.shortlist_target_max OR
      EXISTS(SELECT FROM public.fest_result_entries x JOIN public.hackathon_team_meta m ON m.team_id=x.team_id
        WHERE x.result_id=NEW.id AND m.direct_entry_approved_at IS NOT NULL)) THEN
     RAISE EXCEPTION 'Invalid shortlist phase or capacity' USING ERRCODE='23514';
   END IF;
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
   INSERT INTO public.notifications(id,user_id,title,body,type,metadata,idempotency_key)
   SELECT gen_random_uuid(),r.user_id,CASE WHEN NEW.kind='FINAL' THEN 'Campus result published' ELSE 'Round 1 decision' END,
     CASE WHEN NEW.kind='FINAL' THEN 'The campus result is available. Check your team hub for next steps.'
     WHEN m.track_status IN ('SHORTLISTED','BYPASSED_DIRECT') THEN 'Your team has a Round 2 invitation. Confirm attendance in the team hub when RSVP opens.'
     ELSE 'Your team was not selected in this shortlist. Check the hub for any reserve offer.' END,
     'TEKRON_HACKATHON',jsonb_build_object('schema_version',1,'routing',jsonb_build_object('target','/tekron/hackathon/me?edition='||e.slug)),
     'hack-result:'||NEW.id::text||':'||NEW.published_at::text||':'||r.user_id::text
   FROM public.event_registrations r JOIN public.hackathon_editions e ON e.id=c.edition_id
   LEFT JOIN public.hackathon_team_meta m ON m.team_id=r.team_id AND m.campus_id=c.id
   WHERE r.event_id=c.event_id AND r.registration_status='REGISTERED' AND r.deleted_at IS NULL;
 ELSIF OLD.status='PUBLISHED' THEN
   PERFORM 1 FROM public.hackathon_winner_logistics WHERE campus_id=c.id FOR UPDATE;
   IF NEW.kind='FINAL' AND EXISTS(SELECT FROM public.hackathon_winner_logistics WHERE campus_id=c.id AND
     (locked_at IS NOT NULL OR tekron_pass_status='ISSUED' OR accommodation_status='CONFIRMED' OR travel_status IN ('BOOKED','CONFIRMED'))) THEN
      RAISE EXCEPTION 'Cannot withdraw fulfilled awards' USING ERRCODE='23514';
   END IF;
   IF NEW.kind='SHORTLIST' THEN
     IF c.current_phase NOT IN ('R1_EVAL','SHORTLISTED') THEN
       RAISE EXCEPTION 'Admission roster is frozen' USING ERRCODE='23514';
     END IF;
     UPDATE public.hackathon_team_meta SET track_status='R1_SUBMITTED',reserve_until=NULL,r2_confirmed_at=NULL,r2_confirmed_by=NULL,updated_at=now()
       WHERE campus_id=c.id AND direct_entry_approved_at IS NULL AND track_status IN ('SHORTLISTED','R2_CONFIRMED','R2_DECLINED','WAITLISTED');
     UPDATE public.hackathon_campuses SET current_phase='R1_EVAL',phase_started_at=now(),phase_ends_at=NULL WHERE id=c.id;
   ELSIF c.current_phase='COMPLETED' THEN
     UPDATE public.hackathon_campuses SET current_phase='JUDGING',phase_started_at=now(),phase_ends_at=NULL WHERE id=c.id;
   END IF;
   UPDATE public.hackathon_team_meta SET track_status=CASE WHEN NEW.kind='FINAL' THEN 'FINAL_SUBMITTED' ELSE 'R1_SUBMITTED' END,
     updated_at=now() WHERE campus_id=c.id AND team_id IN (SELECT team_id FROM public.fest_result_entries WHERE result_id=NEW.id)
     AND ((NEW.kind='FINAL' AND track_status='WINNER') OR (NEW.kind='SHORTLIST' AND track_status IN ('SHORTLISTED','R2_CONFIRMED','R2_DECLINED')));
 END IF;
 RETURN NEW;
END $$;

--
-- Name: hackathon_review_open(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_review_open(cid uuid, rnd text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_campuses c JOIN public.hackathon_editions e ON e.id=c.edition_id
 WHERE c.id=cid AND e.status='ACTIVE' AND
 ((rnd='ROUND_1_PPT' AND c.current_phase='R1_EVAL' AND (e.r1_eval_opens_at IS NULL OR now()>=e.r1_eval_opens_at)
 AND (e.r1_eval_closes_at IS NULL OR now()<e.r1_eval_closes_at))
 OR (rnd='ROUND_2_FINAL' AND c.current_phase IN ('DEMOS','JUDGING')))
 AND NOT EXISTS(SELECT FROM public.fest_results fr WHERE fr.event_id=c.event_id AND fr.status='PUBLISHED'
 AND fr.kind::text=CASE WHEN rnd='ROUND_1_PPT' THEN 'SHORTLIST' ELSE 'FINAL' END));
$$;

--
-- Name: hackathon_roster(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_roster(tid uuid) RETURNS TABLE(user_id uuid, full_name text, checked_in boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT r.user_id,u.full_name,EXISTS(SELECT FROM public.check_ins ci WHERE ci.registration_id=r.id)
  FROM public.event_registrations r JOIN public.teams t ON t.id=r.team_id AND t.event_id=r.event_id
  JOIN public.hackathon_campuses c ON c.event_id=t.event_id JOIN public.users u ON u.id=r.user_id
  WHERE t.id=tid AND t.deleted_at IS NULL AND r.deleted_at IS NULL AND r.registration_status='REGISTERED'
    AND (public.is_team_member(tid,public.current_user_id()) OR t.leader_id=public.current_user_id()
      OR public.hackathon_scope(c.id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']))
  ORDER BY r.registered_at,r.id;
$$;

--
-- Name: hackathon_scope(uuid, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_scope(cid uuid, roles text[]) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT EXISTS (SELECT FROM public.hackathon_campuses c
    JOIN public.hackathon_editions e ON e.id=c.edition_id
    JOIN public.events ev ON ev.id=c.event_id AND ev.fest_id=e.fest_id
    JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.active AND m.user_id=public.current_user_id()
    WHERE c.id=cid AND ev.deleted_at IS NULL AND (m.fest_role::text IN ('SRC','SRC_1YR','SRC_2YR')
      OR (m.department_id=ev.department_id AND m.fest_role::text=ANY(roles))));
$$;

--
-- Name: hackathon_stage_ready(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_stage_ready(cid uuid, next_stage text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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

--
-- Name: hackathon_team_eligible(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_team_eligible(tid uuid, rnd text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT coalesce(bool_and(v.eligibility_pass IS TRUE),false)
 FROM public.hackathon_evaluations v JOIN public.hackathon_judge_team_assignments j
 ON j.team_id=v.team_id AND j.round=v.round AND j.judge_user_id=v.judge_user_id
 WHERE v.team_id=tid AND v.round=rnd AND v.status IN ('SUBMITTED','LOCKED')
 AND NOT j.excluded_due_to_coi AND public.hackathon_valid_review(j.assignment_id)
 AND public.hackathon_scope(v.campus_id,ARRAY['HEAD','CAMPUS_REP','FACULTY_COORDINATOR']);
$$;

--
-- Name: hackathon_ticket(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_ticket(cid uuid, token text) RETURNS TABLE(reg_id uuid, attendee text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT r.id,u.full_name FROM public.event_registrations r JOIN public.users u ON u.id=r.user_id
 JOIN public.hackathon_campuses c ON c.event_id=r.event_id
 WHERE public.hackathon_entry_allowed(r.event_id,r.id) AND r.checked_in_at IS NOT NULL AND c.id=cid AND r.ticket_token=token AND r.deleted_at IS NULL AND r.registration_status='REGISTERED'
 AND public.hackathon_scope(cid,ARRAY['HEAD','SUBHEAD','VOLUNTEER']);
$$;

--
-- Name: hackathon_valid_review(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hackathon_valid_review(aid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT FROM public.hackathon_judge_assignments a WHERE a.id=aid
 AND public.hackathon_active_judge(a.id) AND a.coi_declared AND NOT a.coi_has_conflict);
$$;

--
-- Name: has_club_role(uuid, uuid, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_club_role(p_club_id uuid, p_user_id uuid, p_roles text[]) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM club_memberships
    WHERE club_id = p_club_id
      AND user_id = p_user_id
      AND role::text = ANY(p_roles)
      AND deleted_at IS NULL
  );
$$;

--
-- Name: increment_project_view_count(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.increment_project_view_count(p_project_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE projects
  SET view_count = view_count + 1
  WHERE id = p_project_id
    AND visibility = 'PUBLISHED'
    AND deleted_at IS NULL;
END;
$$;

--
-- Name: increment_user_security_version(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.increment_user_security_version(p_user_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  UPDATE users SET security_version = security_version + 1 WHERE id = p_user_id;
END;
$$;

--
-- Name: is_active_club_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_active_club_member(p_club_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM club_memberships
    WHERE club_id = p_club_id
      AND user_id = p_user_id
      AND deleted_at IS NULL
  );
$$;

--
-- Name: is_cms_manager(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_cms_manager(p_fest_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.fest_members fm
    WHERE fm.fest_id = p_fest_id
      AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND fm.active = true
      AND fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR', 'HEAD')
  );
$$;

--
-- Name: is_dept_staff(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_dept_staff(p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM events e
    JOIN fest_members fm ON fm.fest_id = e.fest_id
    WHERE e.id = p_event_id
      AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND fm.active = true
      AND (fm.fest_role = 'SRC' OR (fm.fest_role IN ('HEAD', 'SUBHEAD') AND fm.department_id = e.department_id))
  ) OR current_setting('app.global_role', true) = 'PLATFORM_ADMIN';
$$;

--
-- Name: is_event_results_manager(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_event_results_manager(p_event_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    v_user_id uuid;
    v_role "GlobalRole";
BEGIN
    BEGIN
        v_user_id := NULLIF(current_setting('app.user_id', true), '')::uuid;
    EXCEPTION WHEN OTHERS THEN
        RETURN false;
    END;

    IF v_user_id IS NULL THEN
        RETURN false;
    END IF;

    SELECT global_role INTO v_role FROM users WHERE id = v_user_id;
    IF v_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN') THEN
        RETURN true;
    END IF;

    -- Check if user is primary club admin or core member
    RETURN EXISTS (
        SELECT 1 FROM event_clubs ec
        JOIN club_memberships cm ON cm.club_id = ec.club_id
        WHERE ec.event_id = p_event_id
          AND ec.is_primary = true
          AND cm.user_id = v_user_id
          AND cm.deleted_at IS NULL
          AND cm.role IN ('CLUB_ADMIN', 'CORE_MEMBER')
    );
END;
$$;

--
-- Name: is_event_results_publicly_visible(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_event_results_publicly_visible(p_event_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    v_state "EventState";
    v_visibility "EventVisibility";
    v_user_id uuid;
BEGIN
    SELECT state, visibility INTO v_state, v_visibility
    FROM events WHERE id = p_event_id;

    IF v_state NOT IN ('PUBLISHED', 'ARCHIVED') THEN
        RETURN false;
    END IF;

    IF v_visibility IN ('PUBLIC', 'UNLISTED') THEN
        RETURN true;
    END IF;

    IF v_visibility = 'RESTRICTED' THEN
        BEGIN
            v_user_id := NULLIF(current_setting('app.user_id', true), '')::uuid;
        EXCEPTION WHEN OTHERS THEN
            RETURN false;
        END;

        IF v_user_id IS NOT NULL THEN
            RETURN true;
        END IF;
    END IF;

    RETURN false;
END;
$$;

--
-- Name: is_fest_member(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_fest_member(p_fest_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  SELECT current_setting('app.global_role', true) = 'PLATFORM_ADMIN'
    OR EXISTS (
      SELECT 1 FROM fest_members fm
      WHERE fm.fest_id = p_fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
    );
$$;

--
-- Name: is_fest_staff_global_reader(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_fest_staff_global_reader(p_fest_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.fest_members fm
    WHERE (p_fest_id IS NULL OR fm.fest_id = p_fest_id)
      AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND fm.active = true
      AND fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR', 'HEAD', 'SUBHEAD')
  );
$$;

--
-- Name: is_published_project_participant(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_published_project_participant(target_user_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM projects
    WHERE owner_id = target_user_id
      AND visibility = 'PUBLISHED'
      AND deleted_at IS NULL
  )
  OR EXISTS (
    SELECT 1 FROM project_contributors pc
    JOIN projects p ON p.id = pc.project_id
    WHERE pc.user_id = target_user_id
      AND pc.status = 'ACCEPTED'
      AND p.visibility = 'PUBLISHED'
      AND p.deleted_at IS NULL
  )
  OR (
    current_user_id() IS NOT NULL AND EXISTS (
      SELECT 1 FROM project_contributors pc
      JOIN projects p ON p.id = pc.project_id
      WHERE pc.user_id = target_user_id
        AND p.owner_id = current_user_id()
        AND p.deleted_at IS NULL
    )
  );
END;
$$;

--
-- Name: is_published_result_winner(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_published_result_winner(target_user_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.student_achievements
    WHERE user_id = target_user_id
      AND is_active = true
  )
  OR EXISTS (
    SELECT 1 FROM public.award_recipients ar
    JOIN public.event_awards ea ON ea.id = ar.award_id
    JOIN public.event_result_revisions err ON err.id = ea.revision_id
    WHERE ar.user_id = target_user_id
      AND err.status = 'PUBLISHED'
  )
  OR EXISTS (
    SELECT 1 FROM public.award_recipient_members arm
    JOIN public.award_recipients ar ON ar.id = arm.recipient_id
    JOIN public.event_awards ea ON ea.id = ar.award_id
    JOIN public.event_result_revisions err ON err.id = ea.revision_id
    WHERE arm.user_id = target_user_id
      AND err.status = 'PUBLISHED'
  );
END;
$$;

--
-- Name: is_src(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_src(p_fest_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.fest_members fm
    WHERE fm.fest_id = p_fest_id
      AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND fm.active = true
      AND fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR')
  );
$$;

--
-- Name: is_student_identity_hidden(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_student_identity_hidden(p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    (COALESCE((sp.section_visibility->>'identity')::boolean, (sp.section_visibility->>'name')::boolean) IS FALSE),
    false
  )
  FROM student_profiles sp
  WHERE sp.user_id = p_user_id;
$$;

--
-- Name: is_student_profile_public(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_student_profile_public(target_user_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM student_profiles sp
    WHERE sp.user_id = target_user_id
      AND (
        sp.directory_listed = true
        OR coalesce((sp.section_visibility->>'clubs')::boolean, false) IS TRUE
        OR coalesce(coalesce((sp.section_visibility->>'identity')::boolean, (sp.section_visibility->>'name')::boolean), true) IS TRUE
      )
  );
END;
$$;

--
-- Name: is_student_slug_taken(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_student_slug_taken(p_slug text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM student_profiles WHERE slug = p_slug
  ) OR EXISTS (
    SELECT 1 FROM student_slug_history WHERE slug = p_slug
  );
END;
$$;

--
-- Name: is_team_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_team_member(p_team_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT CASE
    WHEN p_team_id IS NULL OR p_user_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.teams t
      WHERE t.id = p_team_id
        AND t.deleted_at IS NULL
        AND (
          t.leader_id = p_user_id
          OR EXISTS (
            SELECT 1
            FROM public.event_registrations er
            WHERE er.team_id = t.id
              AND er.user_id = p_user_id
              AND er.deleted_at IS NULL
          )
        )
    )
  END;
$$;

--
-- Name: is_tekron_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_tekron_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = public.current_user_id()
      AND u.deleted_at IS NULL
      AND (
        u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
        OR EXISTS (
          SELECT 1 FROM public.club_memberships cm
          JOIN public.clubs c ON c.id = cm.club_id
          WHERE cm.user_id = u.id
            AND cm.role = 'CLUB_ADMIN'
            AND cm.deleted_at IS NULL
            AND c.status = 'ACTIVE'
            AND c.deleted_at IS NULL
        )
      )
  );
$$;

--
-- Name: is_tekron_system(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_tekron_system() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT public.current_user_id() IS NULL AND public.current_tekron_email() IS NULL;
$$;

--
-- Name: is_user_available_for_team(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_user_available_for_team(p_event_id uuid, p_team_id uuid, p_target_user_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
    v_caller_id uuid := current_user_id();
    v_max_size int;
    v_current_size int;
    v_is_locked boolean;
    v_end_time timestamptz;
BEGIN
    -- 1. Verify caller is leader/member of the requesting team
    IF NOT EXISTS (
        SELECT 1 FROM public.teams t
        LEFT JOIN public.event_registrations er ON er.team_id = t.id AND er.user_id = v_caller_id AND er.deleted_at IS NULL
        WHERE t.id = p_team_id
          AND t.event_id = p_event_id
          AND t.deleted_at IS NULL
          AND (t.leader_id = v_caller_id OR er.id IS NOT NULL)
    ) THEN
        RETURN FALSE;
    END IF;

    -- 2. Verify Event Lock and Team Maximum Size
    SELECT
        is_locked,
        end_time,
        (metadata->>'maximum_team_size')::int
    INTO v_is_locked, v_end_time, v_max_size
    FROM public.events
    WHERE id = p_event_id AND state = 'PUBLISHED' AND deleted_at IS NULL;

    IF NOT FOUND THEN RETURN FALSE; END IF;
    IF v_is_locked OR now() >= v_end_time + interval '24 hours' THEN RETURN FALSE; END IF;

    IF v_max_size IS NOT NULL THEN
        SELECT count(*) INTO v_current_size
        FROM public.event_registrations
        WHERE team_id = p_team_id AND deleted_at IS NULL;

        IF v_current_size >= v_max_size THEN RETURN FALSE; END IF;
    END IF;

    -- 3. Reject if target is already an active member of ANY team for this event
    IF EXISTS (
        SELECT 1 FROM public.event_registrations
        WHERE event_id = p_event_id
          AND user_id = p_target_user_id
          AND deleted_at IS NULL
    ) THEN
        RETURN FALSE;
    END IF;

    -- 4. Reject if target has an active pending invitation for THIS event
    IF EXISTS (
        SELECT 1 FROM public.team_invitations ti
        JOIN public.teams t ON t.id = ti.team_id
        WHERE ti.invitee_id = p_target_user_id
          AND ti.status = 'PENDING'
          AND ti.expires_at > now()
          AND t.event_id = p_event_id
          AND t.deleted_at IS NULL
    ) THEN
        RETURN FALSE;
    END IF;

    RETURN TRUE;
END;
$$;

--
-- Name: join_team(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.join_team(p_event_id uuid, p_team_id uuid) RETURNS json
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_caller_id UUID := current_user_id();
  v_reg event_registrations;
  v_event events;
  v_team teams;
  v_team_size INT;
  v_team_size_max INT;
  v_team_size_min INT;
  v_active_participants INT;
BEGIN
  IF v_caller_id IS NULL THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001'; END IF;

  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032'; END IF;

  -- ENFORCE: Primary Club Admin cannot participate in their own event
  IF EXISTS (
    SELECT 1 FROM event_clubs ec
    JOIN club_memberships cm ON cm.club_id = ec.club_id
    WHERE ec.event_id = p_event_id
      AND ec.is_primary = true
      AND cm.user_id = v_caller_id
      AND cm.role = 'CLUB_ADMIN'
      AND cm.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Primary Club Admin cannot participate in their own event' USING ERRCODE = 'U0004';
  END IF;

  IF v_event.state != 'PUBLISHED' THEN RAISE EXCEPTION 'Event not published' USING ERRCODE = 'U0033'; END IF;

  -- ENFORCE: Events with NOT_REQUIRED registration cannot accept team joins
  IF v_event.registration_mode = 'NOT_REQUIRED' THEN
    RAISE EXCEPTION 'Registration is not required for this event' USING ERRCODE = 'U0056';
  END IF;

  IF v_event.registration_type != 'TEAM' THEN RAISE EXCEPTION 'Event does not support teams' USING ERRCODE = 'U0035'; END IF;
  IF v_event.is_locked = true OR now() >= v_event.end_time + interval '24 hours' THEN
    RAISE EXCEPTION 'Event is locked' USING ERRCODE = 'U0006';
  END IF;

  -- ENFORCE: Registration window must be configured and open (now >= registration_start_time AND now < registration_end_time)
  IF v_event.registration_start_time IS NULL OR v_event.registration_end_time IS NULL THEN
    RAISE EXCEPTION 'Registration is closed for this event' USING ERRCODE = 'U0056';
  END IF;
  IF now() < v_event.registration_start_time THEN
    RAISE EXCEPTION 'Registration has not opened yet' USING ERRCODE = 'U0056';
  END IF;
  IF now() >= v_event.registration_end_time THEN
    RAISE EXCEPTION 'Registration is closed for this event' USING ERRCODE = 'U0056';
  END IF;

  -- ENFORCE: Registration Eligibility
  IF v_event.audience = 'SPECIFIC_BATCHES' THEN
    IF NOT EXISTS (
      SELECT 1 FROM user_academic_profiles uap
      JOIN event_audience_batches eab ON eab.batch_id = uap.batch_id
      WHERE uap.user_id = v_caller_id AND eab.event_id = p_event_id
    ) THEN
      RAISE EXCEPTION 'ACADEMICALLY_INELIGIBLE' USING ERRCODE = 'U0013';
    END IF;
  END IF;

  SELECT * INTO v_team FROM teams WHERE id = p_team_id AND event_id = p_event_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found' USING ERRCODE = 'U0034'; END IF;
  IF v_team.status = 'CANCELLED' THEN RAISE EXCEPTION 'Team is cancelled' USING ERRCODE = 'U0023'; END IF;

  -- Ensure user not already registered in an active team
  PERFORM 1 FROM event_registrations
  WHERE event_id = p_event_id AND user_id = v_caller_id AND deleted_at IS NULL AND registration_status != 'CANCELLED';
  IF FOUND THEN RAISE EXCEPTION 'Already in a team' USING ERRCODE = 'U0020'; END IF;

  v_team_size_max := (v_event.metadata->>'maximum_team_size')::INT;
  v_team_size_min := COALESCE((v_event.metadata->>'minimum_team_size')::INT, 1);

  SELECT count(*) INTO v_team_size FROM event_registrations WHERE team_id = p_team_id AND deleted_at IS NULL AND registration_status != 'CANCELLED';
  IF v_team_size_max IS NOT NULL AND v_team_size >= v_team_size_max THEN
    RAISE EXCEPTION 'Team is full' USING ERRCODE = 'U0021';
  END IF;

  -- Count only active REGISTERED participants
  SELECT count(*) INTO v_active_participants
  FROM event_registrations
  WHERE event_id = p_event_id
    AND deleted_at IS NULL
    AND registration_status = 'REGISTERED';

  v_team_size := v_team_size + 1;

  IF v_team.status = 'FORMING' THEN
    IF v_team_size >= v_team_size_min THEN
      -- Minimum team size reached, check if team slot AND participant slots are available
      IF (v_event.max_capacity IS NULL OR v_event.registration_count < v_event.max_capacity)
         AND (v_event.max_participants IS NULL OR (v_active_participants + v_team_size) <= v_event.max_participants) THEN
        UPDATE teams SET status = 'REGISTERED' WHERE id = p_team_id;
        UPDATE event_registrations
        SET registration_status = 'REGISTERED',
            eligibility_scope_snapshot = v_event.audience,
            academic_batch_id_snapshot = CASE WHEN v_event.audience = 'SPECIFIC_BATCHES' THEN (SELECT batch_id FROM user_academic_profiles WHERE user_id = event_registrations.user_id) ELSE NULL END
        WHERE team_id = p_team_id AND deleted_at IS NULL;

        UPDATE events SET registration_count = registration_count + 1 WHERE id = p_event_id;

        INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, eligibility_scope_snapshot, academic_batch_id_snapshot)
        VALUES (gen_random_uuid(), p_event_id, v_caller_id, p_team_id, 'REGISTERED', v_event.audience, CASE WHEN v_event.audience = 'SPECIFIC_BATCHES' THEN (SELECT batch_id FROM user_academic_profiles WHERE user_id = v_caller_id) ELSE NULL END) RETURNING * INTO v_reg;
        RETURN json_build_object('registration_id', v_reg.id, 'status', 'REGISTERED');
      ELSE
        -- Capacity full -> transition to WAITLISTED
        UPDATE teams SET status = 'WAITLISTED' WHERE id = p_team_id;
        INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status)
        VALUES (gen_random_uuid(), p_event_id, v_caller_id, p_team_id, 'WAITLISTED') RETURNING * INTO v_reg;
        RETURN json_build_object('registration_id', v_reg.id, 'status', 'WAITLISTED');
      END IF;
    ELSE
      -- Still FORMING below minimum size
      INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status)
      VALUES (gen_random_uuid(), p_event_id, v_caller_id, p_team_id, 'WAITLISTED') RETURNING * INTO v_reg;
      RETURN json_build_object('registration_id', v_reg.id, 'status', 'FORMING');
    END IF;
  ELSIF v_team.status = 'REGISTERED' THEN
    -- Team is already registered: joining member will consume 1 active participant slot
    IF v_event.max_participants IS NOT NULL AND v_active_participants >= v_event.max_participants THEN
      RAISE EXCEPTION 'Event participant capacity is full' USING ERRCODE = 'U0057';
    END IF;

    INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, eligibility_scope_snapshot, academic_batch_id_snapshot)
    VALUES (gen_random_uuid(), p_event_id, v_caller_id, p_team_id, 'REGISTERED', v_event.audience, CASE WHEN v_event.audience = 'SPECIFIC_BATCHES' THEN (SELECT batch_id FROM user_academic_profiles WHERE user_id = v_caller_id) ELSE NULL END) RETURNING * INTO v_reg;
    RETURN json_build_object('registration_id', v_reg.id, 'status', 'REGISTERED');
  ELSE
    -- Team is WAITLISTED: joining member is added to the waitlisted team without consuming registered capacity
    INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status)
    VALUES (gen_random_uuid(), p_event_id, v_caller_id, p_team_id, 'WAITLISTED') RETURNING * INTO v_reg;
    RETURN json_build_object('registration_id', v_reg.id, 'status', 'WAITLISTED');
  END IF;
END;
$$;

--
-- Name: leave_team(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.leave_team(p_event_id uuid, p_team_id uuid, p_user_id uuid) RETURNS uuid[]
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_caller_id UUID := current_user_id();
  v_team teams;
  v_event events;
  v_promoted UUID[] := ARRAY[]::UUID[];
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0024';
  END IF;

  IF v_event.is_locked = true OR now() >= v_event.end_time + interval '24 hours' THEN
    RAISE EXCEPTION 'Event is locked' USING ERRCODE = 'U0030';
  END IF;

  SELECT * INTO v_team FROM teams WHERE id = p_team_id AND event_id = p_event_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found' USING ERRCODE = 'U0034';
  END IF;

  -- Authorization check:
  -- Caller must be:
  --   a) The member themselves departing voluntarily (v_caller_id = p_user_id)
  --   b) The team leader of this specific team (v_caller_id = v_team.leader_id)
  --   c) Platform Admin or Faculty Admin
  IF v_caller_id != p_user_id
     AND v_team.leader_id != v_caller_id
     AND NOT EXISTS (
       SELECT 1 FROM users WHERE id = v_caller_id AND global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
     ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  IF v_team.leader_id = p_user_id THEN
    -- Leader leaving dissolves the entire team
    IF v_team.status = 'REGISTERED' THEN
      UPDATE events SET registration_count = GREATEST(0, registration_count - 1) WHERE id = p_event_id;
    END IF;

    UPDATE teams SET status = 'CANCELLED', deleted_at = now() WHERE id = p_team_id;
    UPDATE event_registrations SET deleted_at = now(), registration_status = 'CANCELLED' WHERE team_id = p_team_id AND deleted_at IS NULL;

    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state)
    VALUES (v_caller_id, 'TEAM_CANCELLED_BY_LEADER', 'TEAM', p_team_id, jsonb_build_object('team_id', p_team_id));

    IF v_team.status = 'REGISTERED' THEN
      v_promoted := process_waitlist(p_event_id);
    END IF;

    RETURN v_promoted;
  END IF;

  UPDATE event_registrations SET deleted_at = now(), registration_status = 'CANCELLED'
  WHERE team_id = p_team_id AND user_id = p_user_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found in team' USING ERRCODE = 'U0039';
  END IF;

  -- Audit log for leader-initiated member removal
  IF v_caller_id != p_user_id THEN
    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state)
    VALUES (v_caller_id, 'TEAM_MEMBER_REMOVED_BY_LEADER', 'TEAM', p_team_id, jsonb_build_object('team_id', p_team_id, 'user_id', p_user_id));
  END IF;

  -- A member leaving or being removed from a registered team does NOT release an event capacity slot,
  -- and does NOT demote a REGISTERED team to WAITLISTED. The team remains REGISTERED.
  RETURN v_promoted;
END;
$$;

--
-- Name: lock_event(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lock_event(p_event_id uuid) RETURNS public.events
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_event events;
  v_caller_id UUID := current_user_id();
BEGIN
  SELECT * INTO v_event FROM events WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM event_clubs ec
    WHERE ec.event_id = p_event_id
    AND ec.is_primary = true
    AND has_club_role(ec.club_id, v_caller_id, ARRAY['CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR'])
  ) AND NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_caller_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  UPDATE events SET is_locked = true WHERE id = p_event_id AND is_locked = false RETURNING * INTO v_event;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Race condition: Event is already locked' USING ERRCODE = 'U0046';
  END IF;

  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
  VALUES (v_caller_id, 'EVENT_LOCKED', 'event', p_event_id, jsonb_build_object('is_locked', false), jsonb_build_object('is_locked', true), now());

  RETURN v_event;
END;
$$;

--
-- Name: lookup_authorized_student(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lookup_authorized_student(p_normalized_email text) RETURNS TABLE(status public."DirectoryStatus")
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  RETURN QUERY
  SELECT a.status FROM authorized_students a WHERE a.normalized_email = p_normalized_email LIMIT 1;
END;
$$;

--
-- Name: lookup_public_student_clubs(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lookup_public_student_clubs(p_user_id uuid) RETURNS TABLE(club_id uuid, club_name text, role text, banner_url text, status text, joined_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT
    cm.club_id,
    c.name AS club_name,
    cm.role::text,
    c.banner_url,
    c.status::text,
    cm.created_at AS joined_at
  FROM club_memberships cm
  JOIN clubs c ON c.id = cm.club_id
  WHERE cm.user_id = p_user_id
    AND cm.deleted_at IS NULL
    AND c.deleted_at IS NULL
    AND c.status = 'ACTIVE'
  ORDER BY cm.created_at ASC;
$$;

--
-- Name: lookup_public_student_profile_by_slug(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lookup_public_student_profile_by_slug(p_slug text) RETURNS TABLE(profile_id uuid, user_id uuid, slug text, headline text, bio text, skills text[], interests text[], external_links jsonb, section_visibility jsonb, directory_listed boolean, settings_version integer, created_at timestamp with time zone, updated_at timestamp with time zone, full_name text, avatar_url text, graduation_year integer, batch_id uuid, program_name text, program_code text, admission_year integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT
    sp.id AS profile_id,
    sp.user_id,
    sp.slug,
    CASE
      WHEN coalesce((sp.section_visibility->>'bio')::boolean, false) IS TRUE THEN sp.headline
      ELSE NULL
    END AS headline,
    CASE
      WHEN coalesce((sp.section_visibility->>'bio')::boolean, false) IS TRUE THEN sp.bio
      ELSE NULL
    END AS bio,
    CASE
      WHEN coalesce((sp.section_visibility->>'skills')::boolean, false) IS TRUE THEN sp.skills
      ELSE ARRAY[]::TEXT[]
    END AS skills,
    CASE
      WHEN coalesce((sp.section_visibility->>'skills')::boolean, false) IS TRUE THEN sp.interests
      ELSE ARRAY[]::TEXT[]
    END AS interests,
    CASE
      WHEN coalesce(coalesce((sp.section_visibility->>'links')::boolean, (sp.section_visibility->>'external_links')::boolean), false) IS TRUE THEN sp.external_links
      ELSE '[]'::jsonb
    END AS external_links,
    sp.section_visibility,
    sp.directory_listed,
    sp.settings_version,
    sp.created_at,
    sp.updated_at,
    CASE
      WHEN coalesce(coalesce((sp.section_visibility->>'identity')::boolean, (sp.section_visibility->>'name')::boolean), true) IS TRUE THEN u.full_name
      ELSE NULL
    END AS full_name,
    CASE
      WHEN (COALESCE((sp.section_visibility->>'avatar')::boolean, true) IS TRUE)
       AND (COALESCE((sp.section_visibility->>'avatar_url')::boolean, true) IS TRUE)
      THEN u.avatar_url
      ELSE NULL
    END AS avatar_url,
    CASE
      WHEN coalesce((sp.section_visibility->>'academic')::boolean, true) IS TRUE THEN b.graduation_year
      ELSE NULL
    END AS graduation_year,
    ap.batch_id,
    CASE
      WHEN coalesce((sp.section_visibility->>'academic')::boolean, true) IS TRUE THEN prog.name
      ELSE NULL
    END AS program_name,
    CASE
      WHEN coalesce((sp.section_visibility->>'academic')::boolean, true) IS TRUE THEN prog.code
      ELSE NULL
    END AS program_code,
    CASE
      WHEN coalesce((sp.section_visibility->>'academic')::boolean, true) IS TRUE THEN b.admission_year
      ELSE NULL
    END AS admission_year
  FROM student_profiles sp
  JOIN users u ON u.id = sp.user_id
  LEFT JOIN user_academic_profiles ap ON ap.user_id = sp.user_id
  LEFT JOIN academic_batches b ON b.id = ap.batch_id
  LEFT JOIN academic_programs prog ON prog.id = b.program_id
  WHERE sp.slug = p_slug
    AND u.deleted_at IS NULL
    AND u.global_role = 'STUDENT';
$$;

--
-- Name: lookup_refresh_token(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lookup_refresh_token(p_token_hash text) RETURNS TABLE(id uuid, user_id uuid, family_id uuid, expires_at timestamp with time zone, revoked_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  owner_id uuid;
BEGIN
  SELECT u.id INTO owner_id
  FROM public.refresh_tokens r JOIN public.users u ON u.id = r.user_id
  WHERE r.token_hash = p_token_hash
  FOR NO KEY UPDATE OF u;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT r.id, r.user_id, r.family_id, r.expires_at, r.revoked_at
  FROM public.refresh_tokens r
  WHERE r.token_hash = p_token_hash AND r.user_id = owner_id
  FOR UPDATE;
END;
$$;

--
-- Name: lookup_student_slug_redirect(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lookup_student_slug_redirect(p_slug text) RETURNS TABLE(canonical_slug text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
BEGIN
  RETURN QUERY
  SELECT sp.slug AS canonical_slug
  FROM student_slug_history ssh
  JOIN student_profiles sp ON sp.user_id = ssh.user_id
  JOIN users u ON u.id = sp.user_id
  WHERE ssh.slug = p_slug
    AND sp.slug <> p_slug
    AND u.deleted_at IS NULL
    AND u.global_role = 'STUDENT'
    -- Only allow redirect if identity is visible and current slug is not an anonymous handle
    AND COALESCE(COALESCE((sp.section_visibility->>'identity')::boolean, (sp.section_visibility->>'name')::boolean), true) IS TRUE
    AND sp.slug !~ '^student-[a-f0-9]{6,12}(-[0-9]+)?$'
  LIMIT 1;
END;
$_$;

--
-- Name: attendance_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    user_id uuid NOT NULL,
    marked_by uuid,
    marked_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    method public."AttendanceMethod" NOT NULL,
    status public."AttendanceStatus" NOT NULL,
    audit_metadata jsonb DEFAULT '{}'::jsonb NOT NULL
);

ALTER TABLE ONLY public.attendance_records FORCE ROW LEVEL SECURITY;

--
-- Name: manual_mark_attendance(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.manual_mark_attendance(p_session_id uuid, p_user_id uuid) RETURNS public.attendance_records
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
  SELECT public.manual_mark_attendance(p_session_id, p_user_id, 'PRESENT', NULL);
$$;

--
-- Name: manual_mark_attendance(uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.manual_mark_attendance(p_session_id uuid, p_user_id uuid, p_status text, p_reason text) RETURNS public.attendance_records
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_admin_id UUID;
  v_event_id UUID;
  v_event_state text;
  v_is_locked boolean;
  v_end_time timestamptz;
  v_is_effective_locked boolean;
  v_target_status "AttendanceStatus";
  v_new_record attendance_records;
  v_existing_record attendance_records;
BEGIN
  v_admin_id := current_user_id();
  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  -- 1. Validate status argument
  IF p_status NOT IN ('PRESENT', 'ABSENT') THEN
    RAISE EXCEPTION 'INVALID_ATTENDANCE_STATUS' USING ERRCODE = 'U0004';
  END IF;
  v_target_status := p_status::"AttendanceStatus";

  -- 2. Authorization check: Platform Admin, Faculty Admin, or Primary Club Admin
  IF NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_admin_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) AND NOT EXISTS (
    SELECT 1 FROM attendance_sessions s
    JOIN event_clubs ec ON ec.event_id = s.event_id
    JOIN club_memberships cm ON ec.club_id = cm.club_id
    WHERE s.id = p_session_id
      AND ec.is_primary = true
      AND cm.user_id = v_admin_id
      AND cm.role = 'CLUB_ADMIN'
      AND cm.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  -- 3. Fetch session and event state
  SELECT e.id, e.state::text, e.is_locked, e.end_time
  INTO v_event_id, v_event_state, v_is_locked, v_end_time
  FROM attendance_sessions s
  JOIN events e ON s.event_id = e.id
  WHERE s.id = p_session_id AND s.deleted_at IS NULL AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0005';
  END IF;

  -- 4. Check event state and lock policies
  IF v_event_state = 'CANCELLED' THEN
    RAISE EXCEPTION 'EVENT_CANCELLED (EVENT_LOCKED)' USING ERRCODE = 'U0006';
  END IF;

  v_is_effective_locked := (
    v_is_locked = true
    OR v_event_state IN ('COMPLETED', 'ARCHIVED')
    OR now() >= v_end_time + interval '24 hours'
  );

  IF v_is_effective_locked THEN
    IF p_reason IS NULL OR trim(p_reason) = '' THEN
      RAISE EXCEPTION 'REASON_REQUIRED_FOR_LOCKED_EVENT' USING ERRCODE = 'U0006';
    END IF;
  ELSIF v_event_state != 'PUBLISHED' THEN
    RAISE EXCEPTION 'EVENT_LOCKED' USING ERRCODE = 'U0006';
  END IF;

  -- 5. Shared eligibility check (must be registered, not waitlisted/cancelled, not primary club admin participating)
  PERFORM check_attendance_eligibility(v_event_id, p_user_id);

  -- 6. Check existing attendance record
  SELECT * INTO v_existing_record
  FROM attendance_records
  WHERE session_id = p_session_id AND user_id = p_user_id;

  IF v_existing_record.id IS NOT NULL THEN
    -- Prevent silently overwriting EXCUSED dispute records
    IF v_existing_record.status = 'EXCUSED' AND v_target_status != 'EXCUSED' THEN
      RAISE EXCEPTION 'EXCUSED_STATUS_PROTECTED' USING ERRCODE = 'U0004';
    END IF;

    -- Idempotent check: if status is already target status, no state change
    IF v_existing_record.status = v_target_status THEN
      PERFORM set_config('app.attendance_is_new', 'false', true);
      RETURN v_existing_record;
    END IF;

    -- Update existing record to new status
    UPDATE attendance_records
    SET status = v_target_status,
        marked_by = v_admin_id,
        marked_at = now(),
        method = 'MANUAL',
        audit_metadata = COALESCE(audit_metadata, '{}'::jsonb) || jsonb_build_object(
          'method', 'MANUAL',
          'previous_status', v_existing_record.status,
          'reason', p_reason
        )
    WHERE id = v_existing_record.id
    RETURNING * INTO v_new_record;

    PERFORM set_config('app.attendance_is_new', 'false', true);

    -- Log update to audit_logs
    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
    VALUES (
      v_admin_id,
      'ATTENDANCE_MANUAL_UPDATE',
      'attendance_records',
      v_new_record.id,
      jsonb_build_object(
        'id', v_existing_record.id,
        'session_id', v_existing_record.session_id,
        'user_id', v_existing_record.user_id,
        'event_id', v_event_id,
        'status', v_existing_record.status,
        'method', v_existing_record.method,
        'marked_by', v_existing_record.marked_by,
        'marked_at', v_existing_record.marked_at
      ),
      jsonb_build_object(
        'id', v_new_record.id,
        'session_id', v_new_record.session_id,
        'user_id', v_new_record.user_id,
        'event_id', v_event_id,
        'status', v_new_record.status,
        'method', v_new_record.method,
        'marked_by', v_new_record.marked_by,
        'marked_at', v_new_record.marked_at,
        'reason', p_reason
      ),
      now()
    );

    RETURN v_new_record;
  ELSE
    -- Insert new record
    INSERT INTO attendance_records (
      id, session_id, user_id, marked_by, marked_at, method, status, audit_metadata
    ) VALUES (
      gen_random_uuid(),
      p_session_id,
      p_user_id,
      v_admin_id,
      now(),
      'MANUAL',
      v_target_status,
      jsonb_build_object('method', 'MANUAL', 'reason', p_reason)
    )
    RETURNING * INTO v_new_record;

    PERFORM set_config('app.attendance_is_new', 'true', true);

    -- Log creation to audit_logs
    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
    VALUES (
      v_admin_id,
      'ATTENDANCE_MANUAL_MARK',
      'attendance_records',
      v_new_record.id,
      NULL,
      jsonb_build_object(
        'id', v_new_record.id,
        'session_id', v_new_record.session_id,
        'user_id', v_new_record.user_id,
        'event_id', v_event_id,
        'status', v_new_record.status,
        'method', v_new_record.method,
        'marked_by', v_new_record.marked_by,
        'marked_at', v_new_record.marked_at,
        'reason', p_reason
      ),
      now()
    );

    RETURN v_new_record;
  END IF;
END;
$$;

--
-- Name: manual_promote_team(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.manual_promote_team(p_team_id uuid) RETURNS json
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_team RECORD;
  v_event RECORD;
  v_member_count INT;
  v_capacity_left INT;
BEGIN
  -- 1. Read team
  SELECT * INTO v_team FROM teams WHERE id = p_team_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found' USING ERRCODE = 'U0034';
  END IF;

  IF v_team.status != 'WAITLISTED' THEN
    RAISE EXCEPTION 'Team is not waitlisted' USING ERRCODE = 'U0050';
  END IF;

  -- 2. Lock event row
  SELECT * INTO v_event FROM events WHERE id = v_team.event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  IF v_event.is_locked OR now() >= v_event.end_time + interval '24 hours' THEN
    RAISE EXCEPTION 'Event is locked' USING ERRCODE = 'U0030';
  END IF;

  -- 3. Check capacity
  SELECT count(*) INTO v_member_count
  FROM event_registrations
  WHERE team_id = p_team_id AND deleted_at IS NULL;

  IF v_event.max_capacity IS NOT NULL THEN
    v_capacity_left := v_event.max_capacity - v_event.registration_count;
    IF v_member_count > v_capacity_left THEN
      RAISE EXCEPTION 'Event capacity is full' USING ERRCODE = 'U0022';
    END IF;
  END IF;

  -- 4. Promote team
  UPDATE teams SET status = 'REGISTERED' WHERE id = p_team_id;

  -- 5. Promote registrations & Snapshot
  UPDATE event_registrations
  SET
    registration_status = 'REGISTERED',
    eligibility_scope_snapshot = v_event.audience,
    academic_batch_id_snapshot = CASE WHEN v_event.audience = 'SPECIFIC_BATCHES' THEN (SELECT batch_id FROM user_academic_profiles WHERE user_id = event_registrations.user_id) ELSE NULL END
  WHERE team_id = p_team_id AND deleted_at IS NULL;

  -- 6. Update event capacity
  UPDATE events
  SET registration_count = registration_count + v_member_count
  WHERE id = v_event.id;

  RETURN json_build_object('success', true, 'promoted_member_count', v_member_count);
END;
$$;

--
-- Name: mark_attendance(uuid, text, double precision, double precision, text, text, double precision, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_attendance(p_session_id uuid, p_totp_token text, p_latitude double precision, p_longitude double precision, p_device_id text, p_device_os text, p_gps_accuracy double precision, p_mock_location_detected boolean, p_app_version text) RETURNS public.attendance_records
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_user_id UUID;
  v_event_id UUID;
  v_session_open_at TIMESTAMPTZ;
  v_session_close_at TIMESTAMPTZ;
  v_geofence_radius FLOAT;
  v_venue_latitude FLOAT;
  v_venue_longitude FLOAT;
  v_event_state text;
  v_is_locked BOOLEAN;
  v_event_end_time TIMESTAMPTZ;
  v_existing_record attendance_records;
  v_collision_detected BOOLEAN := false;
  v_colliding_user_id UUID;
  v_new_record attendance_records;
  v_audit_metadata JSONB;
BEGIN
  v_user_id := current_user_id();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  SELECT
    s.event_id, s.open_at, s.close_at, s.geofence_radius, s.venue_latitude, s.venue_longitude,
    e.state, e.is_locked, e.end_time
  INTO
    v_event_id, v_session_open_at, v_session_close_at, v_geofence_radius, v_venue_latitude, v_venue_longitude,
    v_event_state, v_is_locked, v_event_end_time
  FROM attendance_sessions s
  JOIN events e ON s.event_id = e.id
  WHERE s.id = p_session_id AND s.deleted_at IS NULL AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0005';
  END IF;

  IF now() < v_session_open_at OR now() > v_session_close_at THEN
    RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0005';
  END IF;

  IF v_event_state != 'PUBLISHED' OR v_is_locked OR now() >= v_event_end_time + interval '24 hours' THEN
    RAISE EXCEPTION 'EVENT_LOCKED' USING ERRCODE = 'U0006';
  END IF;

  -- GEOLOCATION INTEGRITY HARDENING --
  IF p_latitude IS NULL OR p_longitude IS NULL THEN
    RAISE EXCEPTION 'LOCATION_UNAVAILABLE' USING ERRCODE = 'U0009';
  END IF;

  IF (p_latitude >= -90 AND p_latitude <= 90 AND p_longitude >= -180 AND p_longitude <= 180) IS NOT TRUE THEN
    RAISE EXCEPTION 'INVALID_LOCATION' USING ERRCODE = 'U0010';
  END IF;

  IF p_gps_accuracy IS NULL OR (p_gps_accuracy >= 0 AND p_gps_accuracy <= 100) IS NOT TRUE THEN
    RAISE EXCEPTION 'LOCATION_UNRELIABLE' USING ERRCODE = 'U0011';
  END IF;

  IF p_mock_location_detected = true THEN
    RAISE EXCEPTION 'MOCK_LOCATION_REJECTED' USING ERRCODE = 'U0008';
  END IF;

  IF v_venue_latitude IS NOT NULL AND v_venue_longitude IS NOT NULL THEN
    IF NOT ST_DWithin(ST_SetSRID(ST_MakePoint(v_venue_longitude, v_venue_latitude), 4326)::geography, ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326)::geography, v_geofence_radius) THEN
      RAISE EXCEPTION 'OUTSIDE_GEOFENCE' USING ERRCODE = 'U0007';
    END IF;
  END IF;

  PERFORM check_attendance_eligibility(v_event_id, v_user_id);

  PERFORM pg_advisory_xact_lock(hashtext(p_session_id::text), hashtext(p_device_id));

  SELECT user_id INTO v_colliding_user_id
  FROM attendance_records
  WHERE session_id = p_session_id
    AND audit_metadata->>'device_id' = p_device_id
    AND user_id != v_user_id
  LIMIT 1;

  IF FOUND THEN
    v_collision_detected := true;

    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address, created_at)
    VALUES (
      v_user_id,
      'ATTENDANCE_DEVICE_COLLISION',
      'attendance_session',
      p_session_id,
      jsonb_build_object(
        'flagged_user_id', v_user_id,
        'colliding_user_id', v_colliding_user_id,
        'device_id', p_device_id
      ),
      NULL,
      now()
    );
  END IF;

  v_audit_metadata := jsonb_build_object(
    'device_id', p_device_id,
    'device_os', p_device_os,
    'gps_accuracy', p_gps_accuracy,
    'mock_location_detected', p_mock_location_detected,
    'app_version', p_app_version
  );

  IF v_collision_detected THEN
    v_audit_metadata := jsonb_set(v_audit_metadata, '{device_collision_detected}', 'true'::jsonb);
  END IF;

  INSERT INTO attendance_records (
    session_id, user_id, marked_by, marked_at, method, status, audit_metadata
  ) VALUES (
    p_session_id, v_user_id, NULL, now(), 'QR', 'PRESENT', v_audit_metadata
  )
  ON CONFLICT (session_id, user_id) DO NOTHING
  RETURNING * INTO v_new_record;

  IF FOUND THEN
    PERFORM set_config('app.attendance_is_new', 'true', true);

    RETURN v_new_record;
  ELSE
    PERFORM set_config('app.attendance_is_new', 'false', true);

    SELECT * INTO v_existing_record
    FROM attendance_records
    WHERE session_id = p_session_id AND user_id = v_user_id;

    RETURN v_existing_record;
  END IF;
END;
$$;

--
-- Name: mark_attendance_v5(uuid, text, double precision, double precision, text, text, double precision, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_attendance_v5(p_session_id uuid, p_totp_token text, p_latitude double precision, p_longitude double precision, p_device_id text, p_device_os text, p_gps_accuracy double precision, p_mock_location_detected boolean, p_app_version text) RETURNS public.attendance_records
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_user_id UUID;
  v_event_id UUID;
  v_session_open_at TIMESTAMPTZ;
  v_session_close_at TIMESTAMPTZ;
  v_geofence_radius FLOAT;
  v_venue_latitude FLOAT;
  v_venue_longitude FLOAT;
  v_event_state text;
  v_is_locked BOOLEAN;
  v_event_end_time TIMESTAMPTZ;
  v_existing_record attendance_records;
  v_collision_detected BOOLEAN := false;
  v_colliding_user_id UUID;
  v_new_record attendance_records;
  v_audit_metadata JSONB;
BEGIN
  v_user_id := current_user_id();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  SELECT
    s.event_id, s.open_at, s.close_at, s.geofence_radius, s.venue_latitude, s.venue_longitude,
    e.state, e.is_locked, e.end_time
  INTO
    v_event_id, v_session_open_at, v_session_close_at, v_geofence_radius, v_venue_latitude, v_venue_longitude,
    v_event_state, v_is_locked, v_event_end_time
  FROM attendance_sessions s
  JOIN events e ON s.event_id = e.id
  WHERE s.id = p_session_id AND s.deleted_at IS NULL AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0005';
  END IF;

  IF now() < v_session_open_at OR now() > v_session_close_at THEN
    RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0005';
  END IF;

  IF v_event_state != 'PUBLISHED' OR v_is_locked OR now() >= v_event_end_time + interval '24 hours' THEN
    RAISE EXCEPTION 'EVENT_LOCKED' USING ERRCODE = 'U0006';
  END IF;

  -- GEOLOCATION INTEGRITY HARDENING --
  IF p_latitude IS NULL OR p_longitude IS NULL THEN
    RAISE EXCEPTION 'LOCATION_UNAVAILABLE' USING ERRCODE = 'U0009';
  END IF;

  IF (p_latitude >= -90 AND p_latitude <= 90 AND p_longitude >= -180 AND p_longitude <= 180) IS NOT TRUE THEN
    RAISE EXCEPTION 'INVALID_LOCATION' USING ERRCODE = 'U0010';
  END IF;

  IF p_gps_accuracy IS NULL OR (p_gps_accuracy >= 0 AND p_gps_accuracy <= 100) IS NOT TRUE THEN
    RAISE EXCEPTION 'LOCATION_UNRELIABLE' USING ERRCODE = 'U0011';
  END IF;

  IF p_mock_location_detected = true THEN
    RAISE EXCEPTION 'MOCK_LOCATION_REJECTED' USING ERRCODE = 'U0008';
  END IF;

  IF v_venue_latitude IS NOT NULL AND v_venue_longitude IS NOT NULL THEN
    IF NOT ST_DWithin(ST_SetSRID(ST_MakePoint(v_venue_longitude, v_venue_latitude), 4326)::geography, ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326)::geography, v_geofence_radius) THEN
      RAISE EXCEPTION 'OUTSIDE_GEOFENCE' USING ERRCODE = 'U0007';
    END IF;
  END IF;

  PERFORM check_attendance_eligibility(v_event_id, v_user_id);

  PERFORM pg_advisory_xact_lock(hashtext(p_session_id::text), hashtext(p_device_id));

  SELECT user_id INTO v_colliding_user_id
  FROM attendance_records
  WHERE session_id = p_session_id
    AND audit_metadata->>'device_id' = p_device_id
    AND user_id != v_user_id
  LIMIT 1;

  IF FOUND THEN
    v_collision_detected := true;

    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address, created_at)
    VALUES (
      v_user_id,
      'ATTENDANCE_DEVICE_COLLISION',
      'attendance_session',
      p_session_id,
      jsonb_build_object(
        'flagged_user_id', v_user_id,
        'colliding_user_id', v_colliding_user_id,
        'device_id', p_device_id
      ),
      NULL,
      now()
    );
  END IF;

  v_audit_metadata := jsonb_build_object(
    'device_id', p_device_id,
    'device_os', p_device_os,
    'gps_accuracy', p_gps_accuracy,
    'mock_location_detected', p_mock_location_detected,
    'app_version', p_app_version
  );

  IF v_collision_detected THEN
    v_audit_metadata := jsonb_set(v_audit_metadata, '{device_collision_detected}', 'true'::jsonb);
  END IF;

  INSERT INTO attendance_records (
    session_id, user_id, marked_by, marked_at, method, status, audit_metadata
  ) VALUES (
    p_session_id, v_user_id, NULL, now(), 'QR', 'PRESENT', v_audit_metadata
  )
  ON CONFLICT (session_id, user_id) DO NOTHING
  RETURNING * INTO v_new_record;

  IF FOUND THEN
    PERFORM set_config('app.attendance_is_new', 'true', true);

    RETURN v_new_record;
  ELSE
    PERFORM set_config('app.attendance_is_new', 'false', true);

    SELECT * INTO v_existing_record
    FROM attendance_records
    WHERE session_id = p_session_id AND user_id = v_user_id;

    RETURN v_existing_record;
  END IF;
END;
$$;

--
-- Name: notify_rate_limit_changed(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_rate_limit_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM pg_notify('rate_limit_changed', '{}');
  RETURN NEW;
END;
$$;

--
-- Name: on_user_student_provision(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.on_user_student_provision() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.global_role = 'STUDENT' AND NEW.deleted_at IS NULL THEN
    PERFORM provision_student_profile(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

--
-- Name: prevent_global_role_escalation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_global_role_escalation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  IF NEW.global_role IS DISTINCT FROM OLD.global_role THEN
    IF session_user = 'nst_app' THEN
      IF current_setting('app.user_id', true) IS NULL OR current_setting('app.user_id', true) = '' THEN
        RAISE EXCEPTION 'Unauthorized: global_role mutation requires app.user_id context';
      END IF;

      IF (SELECT global_role FROM users WHERE id = current_setting('app.user_id', true)::uuid) != 'PLATFORM_ADMIN' THEN
        RAISE EXCEPTION 'Unauthorized: only PLATFORM_ADMIN can mutate global roles.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

--
-- Name: process_waitlist(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.process_waitlist(p_event_id uuid) RETURNS uuid[]
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_promoted_ids UUID[] := ARRAY[]::UUID[];
  v_team RECORD;
  v_individual RECORD;
  v_member_ids UUID[];
  v_capacity_left INT;
  v_event events;
  v_active_participants INT;
  v_team_size INT;
BEGIN
  -- Re-read event capacity to ensure we don't violate bounds
  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_event.deleted_at IS NOT NULL OR v_event.state != 'PUBLISHED' OR v_event.registration_mode = 'NOT_REQUIRED' THEN
    RETURN ARRAY[]::UUID[];
  END IF;

  IF v_event.registration_type = 'INDIVIDUAL' THEN
    LOOP
      -- Calculate capacity left
      IF v_event.max_capacity IS NULL THEN
        v_capacity_left := 999999;
      ELSE
        v_capacity_left := v_event.max_capacity - v_event.registration_count;
      END IF;

      IF v_capacity_left <= 0 THEN
        EXIT;
      END IF;

      -- Find the oldest waitlisted individual
      SELECT er.id, er.user_id
      INTO v_individual
      FROM event_registrations er
      WHERE er.event_id = p_event_id
        AND er.registration_status = 'WAITLISTED'
        AND er.deleted_at IS NULL
        AND er.team_id IS NULL
      ORDER BY er.registered_at ASC, er.id ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED;

      IF NOT FOUND THEN
        EXIT;
      END IF;

      -- Promote the individual
      UPDATE event_registrations
      SET
        registration_status = 'REGISTERED',
        eligibility_scope_snapshot = v_event.audience,
        academic_batch_id_snapshot = CASE WHEN v_event.audience = 'SPECIFIC_BATCHES' THEN (SELECT batch_id FROM user_academic_profiles WHERE user_id = event_registrations.user_id) ELSE NULL END
      WHERE id = v_individual.id;

      v_promoted_ids := array_append(v_promoted_ids, v_individual.user_id);

      -- Update event registration count locally
      v_event.registration_count := v_event.registration_count + 1;
      UPDATE events SET registration_count = v_event.registration_count WHERE id = p_event_id;
    END LOOP;

  ELSIF v_event.registration_type = 'TEAM' THEN
    LOOP
      -- Calculate capacity left (1 team = 1 slot)
      IF v_event.max_capacity IS NULL THEN
        v_capacity_left := 999999;
      ELSE
        v_capacity_left := v_event.max_capacity - v_event.registration_count;
      END IF;

      IF v_capacity_left <= 0 THEN
        EXIT;
      END IF;

      -- Find the oldest waitlisted team
      SELECT t.id
      INTO v_team
      FROM teams t
      WHERE t.event_id = p_event_id
        AND t.status = 'WAITLISTED'
        AND t.deleted_at IS NULL
      ORDER BY (
          SELECT min(er.registered_at) FROM event_registrations er
          WHERE er.team_id = t.id AND er.deleted_at IS NULL
      ) ASC, t.id ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED;

      IF NOT FOUND THEN
        EXIT;
      END IF;

      -- ENFORCE: Check max_participants limit before promoting waitlisted team
      IF v_event.max_participants IS NOT NULL THEN
        SELECT count(*) INTO v_active_participants
        FROM event_registrations
        WHERE event_id = p_event_id
          AND deleted_at IS NULL
          AND registration_status = 'REGISTERED';

        SELECT count(*) INTO v_team_size
        FROM event_registrations
        WHERE team_id = v_team.id AND deleted_at IS NULL;

        IF (v_active_participants + v_team_size) > v_event.max_participants THEN
          -- Promoting this team would exceed the max_participants cap; stop promoting (strict FIFO, head-of-line blocking)
          EXIT;
        END IF;
      END IF;

      -- Promote the team (1 team consumes 1 capacity slot)
      UPDATE teams SET status = 'REGISTERED' WHERE id = v_team.id;

      UPDATE event_registrations
      SET
        registration_status = 'REGISTERED',
        eligibility_scope_snapshot = v_event.audience,
        academic_batch_id_snapshot = CASE WHEN v_event.audience = 'SPECIFIC_BATCHES' THEN (SELECT batch_id FROM user_academic_profiles WHERE user_id = event_registrations.user_id) ELSE NULL END
      WHERE team_id = v_team.id AND deleted_at IS NULL;

      -- Add team members to promoted list
      SELECT array_agg(user_id) INTO v_member_ids
      FROM event_registrations
      WHERE team_id = v_team.id AND deleted_at IS NULL;

      v_promoted_ids := array_cat(v_promoted_ids, v_member_ids);

      -- Update event registration count by +1 team slot
      v_event.registration_count := v_event.registration_count + 1;
      UPDATE events SET registration_count = v_event.registration_count WHERE id = p_event_id;
    END LOOP;
  END IF;

  RETURN v_promoted_ids;
END;
$$;

--
-- Name: provision_student_profile(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.provision_student_profile(p_user_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user users%ROWTYPE;
  v_base_slug TEXT;
  v_slug TEXT;
  v_counter INT;
BEGIN
  SELECT * INTO v_user FROM users WHERE id = p_user_id AND deleted_at IS NULL;
  IF NOT FOUND OR v_user.global_role <> 'STUDENT' THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM student_profiles WHERE user_id = p_user_id) THEN
    RETURN;
  END IF;

  v_base_slug := lower(regexp_replace(coalesce(nullif(trim(v_user.full_name), ''), split_part(v_user.email, '@', 1)), '[^a-zA-Z0-9]+', '-', 'g'));
  v_base_slug := trim(both '-' from v_base_slug);
  IF length(v_base_slug) < 3 THEN
    v_base_slug := 'student-' || substr(replace(v_user.id::text, '-', ''), 1, 8);
  END IF;

  IF v_base_slug IN ('admin', 'api', 'dashboard', 'settings', 'profile', 'students', 'projects', 'events', 'clubs', 'auth', 'login', 'register', 'public', 'my') THEN
    v_base_slug := 'student-' || v_base_slug;
  END IF;

  v_slug := v_base_slug;
  v_counter := 1;

  WHILE EXISTS (SELECT 1 FROM student_profiles WHERE slug = v_slug)
     OR EXISTS (SELECT 1 FROM student_slug_history WHERE slug = v_slug) LOOP
    v_slug := v_base_slug || '-' || v_counter;
    v_counter := v_counter + 1;
  END LOOP;

  INSERT INTO student_profiles (
    user_id,
    slug,
    headline,
    bio,
    skills,
    interests,
    external_links,
    section_visibility,
    directory_listed
  )
  VALUES (
    v_user.id,
    v_slug,
    NULL,
    NULL,
    ARRAY[]::TEXT[],
    ARRAY[]::TEXT[],
    '[]'::jsonb,
    '{"identity":true,"avatar":true,"academic":true,"bio":false,"skills":false,"links":false,"projects":false,"achievements":false,"clubs":false}'::jsonb,
    true
  )
  ON CONFLICT (user_id) DO NOTHING;
END;
$$;

--
-- Name: register_event(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.register_event(p_event_id uuid) RETURNS json
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_user_id UUID := current_user_id();
  v_event events;
  v_reg event_registrations;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001'; END IF;

  -- Lock the event row exclusively
  SELECT * INTO v_event FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_event.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  IF v_event.state != 'PUBLISHED' THEN
    RAISE EXCEPTION 'Event not published' USING ERRCODE = 'U0033';
  END IF;

  IF v_event.registration_mode = 'NOT_REQUIRED' THEN
    RAISE EXCEPTION 'Registration is not required for this event' USING ERRCODE = 'U0056';
  END IF;

  IF v_event.registration_type = 'TEAM' THEN
    RAISE EXCEPTION 'Individual registration is not permitted for team events' USING ERRCODE = 'U0035';
  END IF;

  -- ENFORCE: Cannot register for permanently or temporarily locked events
  IF v_event.is_locked OR now() >= v_event.end_time + interval '24 hours' THEN
    RAISE EXCEPTION 'EVENT_LOCKED' USING ERRCODE = 'U0006';
  END IF;

  -- ENFORCE: Registration window must be configured and open (now >= registration_start_time AND now < registration_end_time)
  IF v_event.registration_start_time IS NULL OR v_event.registration_end_time IS NULL THEN
    RAISE EXCEPTION 'Registration is closed for this event' USING ERRCODE = 'U0056';
  END IF;
  IF now() < v_event.registration_start_time THEN
    RAISE EXCEPTION 'Registration has not opened yet' USING ERRCODE = 'U0056';
  END IF;
  IF now() >= v_event.registration_end_time THEN
    RAISE EXCEPTION 'Registration is closed for this event' USING ERRCODE = 'U0056';
  END IF;

  -- Registration Eligibility
  IF v_event.audience = 'SPECIFIC_BATCHES' THEN
    IF NOT EXISTS (
      SELECT 1 FROM user_academic_profiles uap
      JOIN event_audience_batches eab ON eab.batch_id = uap.batch_id
      WHERE uap.user_id = v_user_id AND eab.event_id = p_event_id
    ) THEN
      RAISE EXCEPTION 'ACADEMICALLY_INELIGIBLE' USING ERRCODE = 'U0031';
    END IF;
  END IF;

  -- Check existing active registration
  IF EXISTS (
    SELECT 1 FROM event_registrations
    WHERE event_id = p_event_id AND user_id = v_user_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'ALREADY_REGISTERED' USING ERRCODE = 'U0034';
  END IF;

  -- Capacity check and atomic insert
  IF v_event.max_capacity IS NOT NULL AND v_event.registration_count >= v_event.max_capacity THEN
    -- Insert into waitlist
    INSERT INTO event_registrations (id, event_id, user_id, registration_status)
    VALUES (gen_random_uuid(), p_event_id, v_user_id, 'WAITLISTED')
    RETURNING * INTO v_reg;

    RETURN json_build_object('registration_id', v_reg.id, 'status', 'WAITLISTED');
  ELSE
    -- Increment registration_count and insert REGISTERED
    UPDATE events SET registration_count = registration_count + 1 WHERE id = p_event_id;

    INSERT INTO event_registrations (id, event_id, user_id, registration_status)
    VALUES (gen_random_uuid(), p_event_id, v_user_id, 'REGISTERED')
    RETURNING * INTO v_reg;

    RETURN json_build_object('registration_id', v_reg.id, 'status', 'REGISTERED');
  END IF;
END;
$$;

--
-- Name: reject_event(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reject_event(p_event_id uuid, p_reason text) RETURNS public.events
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_event events;
  v_caller_id UUID := current_user_id();
  v_is_global_admin BOOLEAN;
  v_is_mentor BOOLEAN;
BEGIN
  SELECT * INTO v_event FROM events WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  IF v_event.state != 'PENDING_APPROVAL' THEN
    RAISE EXCEPTION 'Event must be in PENDING_APPROVAL state' USING ERRCODE = 'U0044';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_caller_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) INTO v_is_global_admin;

  SELECT EXISTS (
    SELECT 1 FROM event_clubs ec
    WHERE ec.event_id = p_event_id
    AND ec.is_primary = true
    AND has_club_role(ec.club_id, v_caller_id, ARRAY['FACULTY_MENTOR'])
  ) INTO v_is_mentor;

  IF NOT v_is_global_admin AND NOT v_is_mentor THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  UPDATE events SET state = 'DRAFT' WHERE id = p_event_id AND state = 'PENDING_APPROVAL' RETURNING * INTO v_event;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Race condition: Event state changed during transaction' USING ERRCODE = 'U0045';
  END IF;

  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
  VALUES (v_caller_id, 'EVENT_REJECTED', 'event', p_event_id, jsonb_build_object('state', 'PENDING_APPROVAL'), jsonb_build_object('state', 'DRAFT', 'rejection_reason', p_reason), now());

  RETURN v_event;
END;
$$;

--
-- Name: require_club_session_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.require_club_session_guard() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  -- Hold the same table lock as a writer until transaction end so DDL
  -- cannot disable the trigger between validation and the membership write.
  LOCK TABLE public.club_memberships IN ROW EXCLUSIVE MODE;
  IF current_setting('session_replication_role') = 'replica' OR NOT EXISTS (
    SELECT FROM pg_trigger t
    JOIN pg_proc f ON f.oid = t.tgfoid
    JOIN pg_roles owner_role ON owner_role.oid = f.proowner
    WHERE t.tgrelid = 'public.club_memberships'::regclass
      AND t.tgname = 'club_membership_sessions' AND t.tgenabled IN ('O','A')
      AND t.tgtype = 21 -- AFTER ROW, INSERT + UPDATE
      AND t.tgattr::smallint[] @> ARRAY(
        SELECT attnum FROM pg_attribute WHERE attrelid=t.tgrelid AND attname IN ('role','deleted_at'))
      AND f.oid = 'public.apply_club_membership_sessions()'::regprocedure
      AND f.prosecdef AND (owner_role.rolsuper OR owner_role.rolbypassrls)
      AND NOT has_function_privilege('public', f.oid, 'EXECUTE')
      AND NOT has_function_privilege('nst_app', f.oid, 'EXECUTE')
      AND NOT has_function_privilege('nst_worker', f.oid, 'EXECUTE')
      AND has_function_privilege('nst_app','public.lookup_refresh_token(text)','EXECUTE')
      AND NOT has_function_privilege('nst_worker','public.lookup_refresh_token(text)','EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Club session guard unavailable' USING ERRCODE = '55000';
  END IF;
END;
$$;

--
-- Name: attendance_disputes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_disputes (
    id uuid NOT NULL,
    attendance_record_id uuid,
    session_id uuid NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    reason text NOT NULL,
    evidence_urls text[],
    status public."DisputeStatus" DEFAULT 'PENDING'::public."DisputeStatus" NOT NULL,
    dispute_window_expires_at timestamp with time zone NOT NULL,
    submitted_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    reviewed_at timestamp with time zone,
    reviewed_by uuid,
    review_notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ONLY public.attendance_disputes FORCE ROW LEVEL SECURITY;

--
-- Name: resolve_attendance_dispute(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.resolve_attendance_dispute(p_dispute_id uuid, p_resolution text, p_review_notes text) RETURNS public.attendance_disputes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_dispute attendance_disputes;
  v_actor_id UUID;
  v_previous_state JSONB;
BEGIN
  v_actor_id := current_user_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  SELECT * INTO v_dispute FROM attendance_disputes WHERE id = p_dispute_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DISPUTE_NOT_FOUND' USING ERRCODE = 'U0051';
  END IF;

  v_previous_state := row_to_json(v_dispute)::jsonb;

  IF v_dispute.status != 'PENDING' THEN
    RAISE EXCEPTION 'DISPUTE_ALREADY_RESOLVED' USING ERRCODE = 'U0052';
  END IF;

  IF p_resolution NOT IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'INVALID_RESOLUTION' USING ERRCODE = 'U0053';
  END IF;

  -- BOLA FIX: Normal student cannot resolve their own dispute
  IF v_actor_id = v_dispute.user_id THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  -- BOLA FIX: Verify actor has administrative rights for this event
  IF NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_actor_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) AND NOT EXISTS (
    SELECT 1 FROM event_clubs ec
    JOIN club_memberships cm ON ec.club_id = cm.club_id
    WHERE ec.event_id = v_dispute.event_id
      AND cm.user_id = v_actor_id
      AND cm.role IN ('CLUB_ADMIN', 'FACULTY_MENTOR')
      AND cm.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  UPDATE attendance_disputes
  SET status = p_resolution::"DisputeStatus",
      reviewed_by = v_actor_id,
      reviewed_at = now(),
      review_notes = p_review_notes
  WHERE id = p_dispute_id
  RETURNING * INTO v_dispute;

  -- Explicit Audit Log for Dispute Entity
  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
  VALUES (
    v_actor_id, 'RESOLVE_DISPUTE', 'attendance_disputes', v_dispute.id, v_previous_state, row_to_json(v_dispute)::jsonb, now()
  );

  IF p_resolution = 'APPROVED' THEN
    INSERT INTO attendance_records (
      session_id, user_id, marked_by, marked_at, method, status, audit_metadata
    ) VALUES (
      v_dispute.session_id, v_dispute.user_id, v_actor_id, now(), 'SYSTEM', 'EXCUSED', '{"dispute_resolved": true}'::jsonb
    )
    ON CONFLICT (session_id, user_id) DO UPDATE
    SET status = 'EXCUSED',
        marked_by = v_actor_id,
        marked_at = now(),
        audit_metadata = attendance_records.audit_metadata || '{"dispute_resolved": true}'::jsonb;
    -- Note: 0 Points awarded by design.
  END IF;

  RETURN v_dispute;
END;
$$;

--
-- Name: review_flagged_attendance(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.review_flagged_attendance(p_attendance_id uuid) RETURNS public.attendance_records
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_record attendance_records;
  v_event_id UUID;
  v_club_admin_authorized BOOLEAN;
  v_global_authorized BOOLEAN;
  v_actor_id UUID;
BEGIN
  v_actor_id := current_user_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- 1. Get Attendance Record
  SELECT *
  INTO v_record
  FROM attendance_records
  WHERE id = p_attendance_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATTENDANCE_NOT_FOUND';
  END IF;

  SELECT event_id INTO v_event_id
  FROM attendance_sessions
  WHERE id = v_record.session_id;

  -- 2. Verify Authorization
  -- Check Global Admin
  SELECT EXISTS (
    SELECT 1 FROM users WHERE id = v_actor_id AND global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) INTO v_global_authorized;

  -- Check Club Role (CLUB_ADMIN, CORE_MEMBER, FACULTY_MENTOR)
  SELECT EXISTS (
    SELECT 1 FROM event_clubs ec
    WHERE ec.event_id = v_event_id
      AND has_club_role(ec.club_id, v_actor_id, ARRAY['CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR'])
  ) INTO v_club_admin_authorized;

  IF NOT v_global_authorized AND NOT v_club_admin_authorized THEN
    RAISE EXCEPTION 'UNAUTHORIZED_REVIEWER';
  END IF;

  -- 3. Verify Flag State
  IF NOT (v_record.audit_metadata ? 'device_collision_detected' AND (v_record.audit_metadata->>'device_collision_detected')::boolean = true) THEN
    RAISE EXCEPTION 'ATTENDANCE_NOT_FLAGGED';
  END IF;

  -- 4. Clear the flag and update
  UPDATE attendance_records
  SET audit_metadata = audit_metadata - 'device_collision_detected'
  WHERE id = p_attendance_id
  RETURNING * INTO v_record;

  -- 5. Audit Log
  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address, created_at)
  VALUES (
    v_actor_id,
    'ATTENDANCE_REVIEWED',
    'attendance_record',
    p_attendance_id,
    jsonb_build_object('reviewed_by', v_actor_id, 'previous_flag', 'device_collision'),
    NULL,
    now()
  );

  RETURN v_record;
END;
$$;

--
-- Name: revoke_refresh_token_by_hash(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.revoke_refresh_token_by_hash(p_token_hash text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  UPDATE refresh_tokens
  SET revoked_at = now()
  WHERE token_hash = p_token_hash AND revoked_at IS NULL;
END;
$$;

--
-- Name: revoke_refresh_token_family(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.revoke_refresh_token_family(p_family_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
  UPDATE refresh_tokens
  SET revoked_at = now()
  WHERE family_id = p_family_id AND revoked_at IS NULL;
END;
$$;

--
-- Name: rotate_student_to_anonymous_slug(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rotate_student_to_anonymous_slug(p_user_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  v_current_slug text;
  v_short text;
  v_base text;
  v_candidate text;
  v_counter int := 1;
BEGIN
  -- Strict caller authorization check:
  -- 1. Anonymous callers (no active session) cannot invoke slug rotation
  IF current_user_id() IS NULL THEN
    RAISE EXCEPTION 'Access denied: anonymous caller cannot rotate student profile' USING ERRCODE = '42501';
  END IF;

  -- 2. Authenticated users can only rotate their own profile unless PLATFORM_ADMIN or FACULTY_ADMIN
  IF current_user_id() <> p_user_id THEN
    IF current_user_global_role() NOT IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN') THEN
      RAISE EXCEPTION 'Access denied: cannot rotate another student profile' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Row lock prevents concurrent race conditions on the same profile
  SELECT slug INTO v_current_slug
  FROM student_profiles
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_current_slug IS NULL THEN
    RETURN NULL;
  END IF;

  -- If already anonymous, return existing without re-rotating
  IF v_current_slug ~ '^student-[a-f0-9]{6,12}(-[0-9]+)?$' THEN
    RETURN v_current_slug;
  END IF;

  -- Record current name-derived slug in history
  INSERT INTO student_slug_history (user_id, slug)
  VALUES (p_user_id, v_current_slug)
  ON CONFLICT (slug) DO NOTHING;

  v_short := substr(replace(p_user_id::text, '-', ''), 1, 8);
  v_base := 'student-' || lower(v_short);
  v_candidate := v_base;

  LOOP
    BEGIN
      -- Check slug history first to avoid colliding with old handles
      IF NOT EXISTS (SELECT 1 FROM student_slug_history WHERE slug = v_candidate) THEN
        UPDATE student_profiles
        SET slug = v_candidate
        WHERE user_id = p_user_id;

        RETURN v_candidate;
      END IF;
    EXCEPTION WHEN unique_violation THEN
      -- If another concurrent transaction claimed v_candidate, catch and retry with counter
      NULL;
    END;

    v_candidate := v_base || '-' || v_counter;
    v_counter := v_counter + 1;
  END LOOP;
END;
$_$;

--
-- Name: submit_attendance_dispute(uuid, text, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.submit_attendance_dispute(p_session_id uuid, p_reason text, p_evidence_urls text[] DEFAULT NULL::text[]) RETURNS public.attendance_disputes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_user_id UUID;
  v_event_id UUID;
  v_event_end_time TIMESTAMPTZ;
  v_event_state text;
  v_dispute_window_expires_at TIMESTAMPTZ;
  v_new_dispute attendance_disputes;
  v_existing_status "AttendanceStatus";
BEGIN
  v_user_id := current_user_id();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  SELECT e.id, e.end_time, e.state
  INTO v_event_id, v_event_end_time, v_event_state
  FROM attendance_sessions s
  JOIN events e ON s.event_id = e.id
  WHERE s.id = p_session_id AND s.deleted_at IS NULL AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0049';
  END IF;

  IF v_event_state != 'PUBLISHED' THEN
    RAISE EXCEPTION 'EVENT_LOCKED' USING ERRCODE = 'U0006';
  END IF;

  -- Check Attendance Eligibility
  PERFORM check_attendance_eligibility(v_event_id, v_user_id);

  -- Prevent disputes if already marked PRESENT or EXCUSED
  SELECT status INTO v_existing_status
  FROM attendance_records
  WHERE session_id = p_session_id AND user_id = v_user_id;

  IF FOUND AND v_existing_status IN ('PRESENT', 'EXCUSED') THEN
    RAISE EXCEPTION 'ATTENDANCE_ALREADY_RECORDED' USING ERRCODE = 'U0054';
  END IF;

  v_dispute_window_expires_at := v_event_end_time + INTERVAL '24 hours';

  IF now() > v_dispute_window_expires_at THEN
    RAISE EXCEPTION 'DISPUTE_WINDOW_EXPIRED' USING ERRCODE = 'U0048';
  END IF;

  INSERT INTO attendance_disputes (
    id, session_id, event_id, user_id, reason, evidence_urls, status, dispute_window_expires_at, created_at
  ) VALUES (
    gen_random_uuid(), p_session_id, v_event_id, v_user_id, p_reason, p_evidence_urls, 'PENDING', v_dispute_window_expires_at, now()
  )
  RETURNING * INTO v_new_dispute;

  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, created_at)
  VALUES (
    v_user_id, 'DISPUTE_SUBMIT', 'attendance_disputes', v_new_dispute.id, row_to_json(v_new_dispute)::jsonb, now()
  );

  RETURN v_new_dispute;
END;
$$;

--
-- Name: submit_event_for_approval(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.submit_event_for_approval(p_event_id uuid) RETURNS public.events
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_event events;
  v_caller_id UUID := current_user_id();
BEGIN
  SELECT * INTO v_event FROM events WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  IF v_event.state != 'DRAFT' THEN
    RAISE EXCEPTION 'Event must be in DRAFT state' USING ERRCODE = 'U0043';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM event_clubs ec
    WHERE ec.event_id = p_event_id
    AND ec.is_primary = true
    AND has_club_role(ec.club_id, v_caller_id, ARRAY['CLUB_ADMIN', 'CORE_MEMBER'])
  ) AND NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_caller_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  UPDATE events SET state = 'PENDING_APPROVAL' WHERE id = p_event_id AND state = 'DRAFT' RETURNING * INTO v_event;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Race condition: Event state changed during transaction' USING ERRCODE = 'U0045';
  END IF;

  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
  VALUES (v_caller_id, 'EVENT_SUBMITTED', 'event', p_event_id, jsonb_build_object('state', 'DRAFT'), jsonb_build_object('state', 'PENDING_APPROVAL'), now());

  RETURN v_event;
END;
$$;

--
-- Name: submit_project_report(uuid, uuid, public."ReportReason", text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.submit_project_report(p_project_id uuid, p_reporter_id uuid, p_reason public."ReportReason", p_details text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  v_report_id uuid;
BEGIN
  IF p_reporter_id IS NULL OR p_reporter_id IS DISTINCT FROM public.current_user_id() THEN
    RAISE EXCEPTION 'Reporter must match current user' USING ERRCODE = '42501';
  END IF;
  -- Verify project exists and is not soft-deleted
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id AND deleted_at IS NULL AND visibility = 'PUBLISHED') THEN
    RAISE EXCEPTION 'Project not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.project_reports (project_id, reporter_id, reason, details, status)
  VALUES (p_project_id, p_reporter_id, p_reason, p_details, 'PENDING')
  RETURNING id INTO v_report_id;

  RETURN v_report_id;
END;
$$;

--
-- Name: sync_offline_attendance(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_offline_attendance(p_payloads jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_actor_id UUID;
  v_event_id UUID;
  v_session_id UUID;
  v_is_locked BOOLEAN;
  v_venue_latitude FLOAT;
  v_venue_longitude FLOAT;
  v_geofence_radius FLOAT;
  v_event_end_time TIMESTAMPTZ;
  v_payload JSONB;
  v_user_id UUID;
  v_scan_timestamp TIMESTAMPTZ;
  v_device_id TEXT;
  v_lat FLOAT;
  v_lng FLOAT;
  v_gps_accuracy FLOAT;
  v_mock_location_detected BOOLEAN;
  v_collision_detected BOOLEAN;
  v_colliding_user_id UUID;
  v_audit_metadata JSONB;
  v_new_record attendance_records;
  v_processed INT := 0;
  v_skipped INT := 0;
  v_errors JSONB := '[]'::jsonb;
  v_signature TEXT;
BEGIN
  v_actor_id := current_user_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  FOR v_payload IN SELECT * FROM jsonb_array_elements(p_payloads) ORDER BY value->>'device_id'
  LOOP
    BEGIN
      v_session_id := (v_payload->>'session_id')::UUID;
      v_user_id := v_actor_id; -- MANDATORY FIX: BIND TO CURRENT USER ONLY
      v_scan_timestamp := (v_payload->>'scan_timestamp')::TIMESTAMPTZ;

      SELECT s.event_id, e.is_locked, s.geofence_radius, s.venue_latitude, s.venue_longitude, e.end_time
      INTO v_event_id, v_is_locked, v_geofence_radius, v_venue_latitude, v_venue_longitude, v_event_end_time
      FROM attendance_sessions s
      JOIN events e ON s.event_id = e.id
      WHERE s.id = v_session_id AND s.deleted_at IS NULL AND e.deleted_at IS NULL;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0005';
      END IF;

      -- MANDATORY FIX: USE v_scan_timestamp INSTEAD OF now()
      IF v_is_locked OR v_scan_timestamp >= v_event_end_time + interval '24 hours' THEN
        RAISE EXCEPTION 'EVENT_LOCKED' USING ERRCODE = 'U0006';
      END IF;

      v_device_id := v_payload->>'device_id';
      v_lat := (v_payload->>'gps_lat')::FLOAT;
      v_lng := (v_payload->>'gps_lng')::FLOAT;
      v_gps_accuracy := (v_payload->>'gps_accuracy')::FLOAT;
      v_mock_location_detected := (v_payload->>'mock_location_detected')::BOOLEAN;
      v_signature := v_payload->>'scanned_token';

      -- GEOLOCATION INTEGRITY HARDENING --
      IF v_lat IS NULL OR v_lng IS NULL THEN
        RAISE EXCEPTION 'LOCATION_UNAVAILABLE' USING ERRCODE = 'U0009';
      END IF;

      IF (v_lat >= -90 AND v_lat <= 90 AND v_lng >= -180 AND v_lng <= 180) IS NOT TRUE THEN
        RAISE EXCEPTION 'INVALID_LOCATION' USING ERRCODE = 'U0010';
      END IF;

      IF v_gps_accuracy IS NULL OR (v_gps_accuracy >= 0 AND v_gps_accuracy <= 100) IS NOT TRUE THEN
        RAISE EXCEPTION 'LOCATION_UNRELIABLE' USING ERRCODE = 'U0011';
      END IF;

      IF v_mock_location_detected = true THEN
        RAISE EXCEPTION 'MOCK_LOCATION_REJECTED' USING ERRCODE = 'U0008';
      END IF;

      BEGIN
        INSERT INTO consumed_qr_signatures (session_id, signature)
        VALUES (v_session_id, v_signature);
      EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'SIGNATURE_ALREADY_CONSUMED' USING ERRCODE = 'U0014';
      END;

      IF v_venue_latitude IS NOT NULL AND v_venue_longitude IS NOT NULL THEN
        IF NOT ST_DWithin(ST_SetSRID(ST_MakePoint(v_venue_longitude, v_venue_latitude), 4326)::geography, ST_SetSRID(ST_MakePoint(v_lng, v_lat), 4326)::geography, v_geofence_radius) THEN
          RAISE EXCEPTION 'OUTSIDE_GEOFENCE' USING ERRCODE = 'U0007';
        END IF;
      END IF;

      PERFORM check_attendance_eligibility(v_event_id, v_user_id);

      PERFORM pg_advisory_xact_lock(hashtext(v_session_id::text), hashtext(v_device_id));

      v_collision_detected := false;
      SELECT user_id INTO v_colliding_user_id
      FROM attendance_records
      WHERE session_id = v_session_id
        AND audit_metadata->>'device_id' = v_device_id
        AND user_id != v_user_id
      LIMIT 1;

      IF FOUND THEN
        v_collision_detected := true;
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address, created_at)
        VALUES (
          v_user_id,
          'ATTENDANCE_DEVICE_COLLISION',
          'attendance_session',
          v_session_id,
          jsonb_build_object(
            'flagged_user_id', v_user_id,
            'colliding_user_id', v_colliding_user_id,
            'device_id', v_device_id,
            'offline_sync', true
          ),
          NULL,
          now()
        );
      END IF;

      v_audit_metadata := jsonb_build_object(
        'device_id', v_device_id,
        'gps_accuracy', v_gps_accuracy,
        'mock_location_detected', v_mock_location_detected,
        'offline_sync', true,
        'offline_seq', (v_payload->>'offline_seq')::INT
      );

      IF v_collision_detected THEN
        v_audit_metadata := jsonb_set(v_audit_metadata, '{device_collision_detected}', 'true'::jsonb);
      END IF;

      INSERT INTO public.attendance_records (
        session_id, user_id, marked_by, marked_at, method, status, audit_metadata
      ) VALUES (
        v_session_id, v_user_id, v_actor_id, v_scan_timestamp, 'QR', 'PRESENT', v_audit_metadata
      )
      ON CONFLICT (session_id, user_id) DO NOTHING
      RETURNING * INTO v_new_record;

      IF FOUND THEN
        v_processed := v_processed + 1;
      ELSE
        v_skipped := v_skipped + 1;
      END IF;

    EXCEPTION WHEN OTHERS THEN
      v_errors := v_errors || jsonb_build_object(
        'user_id', v_actor_id,
        'error_code', SQLSTATE
      );
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'processed', v_processed,
    'skipped', v_skipped,
    'errors', v_errors
  );
END;
$$;

--
-- Name: sync_offline_attendance_v9(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_offline_attendance_v9(p_payloads jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_actor_id UUID;
  v_event_id UUID;
  v_session_id UUID;
  v_event_state text;
  v_is_locked BOOLEAN;
  v_venue_latitude FLOAT;
  v_venue_longitude FLOAT;
  v_geofence_radius FLOAT;
  v_event_end_time TIMESTAMPTZ;
  v_session_open_at TIMESTAMPTZ;
  v_session_close_at TIMESTAMPTZ;
  v_payload JSONB;
  v_user_id UUID;
  v_scan_timestamp TIMESTAMPTZ;
  v_device_id TEXT;
  v_lat FLOAT;
  v_lng FLOAT;
  v_gps_accuracy FLOAT;
  v_mock_location_detected BOOLEAN;
  v_collision_detected BOOLEAN;
  v_colliding_user_id UUID;
  v_audit_metadata JSONB;
  v_new_record attendance_records;
  v_processed INT := 0;
  v_skipped INT := 0;
  v_errors JSONB := '[]'::jsonb;
  v_signature TEXT;
  v_max_gps_buffer FLOAT := 100.0;
  v_batch_index INT;
  v_record_user_id UUID;
BEGIN
  v_actor_id := current_user_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'U0001';
  END IF;

  FOR v_payload IN SELECT * FROM jsonb_array_elements(p_payloads) ORDER BY (value->>'batch_index')::INT NULLS LAST, value->>'device_id'
  LOOP
    BEGIN
      v_session_id := (v_payload->>'session_id')::UUID;
      v_record_user_id := COALESCE((v_payload->>'user_id')::UUID, v_actor_id);
      v_user_id := v_actor_id; -- MANDATORY FIX: BIND TO CURRENT ACTOR ONLY
      v_scan_timestamp := (v_payload->>'scan_timestamp')::TIMESTAMPTZ;
      v_batch_index := (v_payload->>'batch_index')::INT;

      SELECT s.event_id, e.is_locked, s.geofence_radius, s.venue_latitude, s.venue_longitude, e.end_time, s.open_at, s.close_at, e.state
      INTO v_event_id, v_is_locked, v_geofence_radius, v_venue_latitude, v_venue_longitude, v_event_end_time, v_session_open_at, v_session_close_at, v_event_state
      FROM attendance_sessions s
      JOIN events e ON s.event_id = e.id
      WHERE s.id = v_session_id AND s.deleted_at IS NULL AND e.deleted_at IS NULL;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0005';
      END IF;

      -- Attendance only permitted for PUBLISHED events that are unlocked and within 24h of end_time
      IF v_event_state != 'PUBLISHED' OR v_is_locked OR v_scan_timestamp >= v_event_end_time + interval '24 hours' THEN
        RAISE EXCEPTION 'EVENT_LOCKED' USING ERRCODE = 'U0006';
      END IF;

      -- ENFORCE: Authoritative session window (with +-30s TOTP drift tolerance matching verifyQrPayload)
      IF (v_session_open_at IS NOT NULL AND v_scan_timestamp < v_session_open_at - interval '30 seconds')
         OR (v_session_close_at IS NOT NULL AND v_scan_timestamp > v_session_close_at + interval '30 seconds') THEN
        RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'U0005';
      END IF;

      -- ENFORCE: Reject future timestamps (cannot scan in the future relative to server time)
      IF v_scan_timestamp > now() + interval '5 minutes' THEN
        RAISE EXCEPTION 'INVALID_TIMESTAMP' USING ERRCODE = 'U0010';
      END IF;

      v_device_id := v_payload->>'device_id';
      v_lat := (v_payload->>'gps_lat')::FLOAT;
      v_lng := (v_payload->>'gps_lng')::FLOAT;
      v_gps_accuracy := (v_payload->>'gps_accuracy')::FLOAT;
      v_mock_location_detected := (v_payload->>'mock_location_detected')::BOOLEAN;
      v_signature := v_payload->>'scanned_token';

      -- GEOLOCATION INTEGRITY HARDENING --
      IF v_lat IS NULL OR v_lng IS NULL THEN
        RAISE EXCEPTION 'LOCATION_UNAVAILABLE' USING ERRCODE = 'U0009';
      END IF;

      IF (v_lat >= -90 AND v_lat <= 90 AND v_lng >= -180 AND v_lng <= 180) IS NOT TRUE THEN
        RAISE EXCEPTION 'INVALID_LOCATION' USING ERRCODE = 'U0010';
      END IF;

      IF v_gps_accuracy IS NULL OR (v_gps_accuracy >= 0 AND v_gps_accuracy <= 100) IS NOT TRUE THEN
        RAISE EXCEPTION 'LOCATION_UNRELIABLE' USING ERRCODE = 'U0011';
      END IF;

      IF v_mock_location_detected = true THEN
        RAISE EXCEPTION 'MOCK_LOCATION_REJECTED' USING ERRCODE = 'U0008';
      END IF;

      IF v_venue_latitude IS NOT NULL AND v_venue_longitude IS NOT NULL THEN
        IF NOT ST_DWithin(ST_SetSRID(ST_MakePoint(v_venue_longitude, v_venue_latitude), 4326)::geography, ST_SetSRID(ST_MakePoint(v_lng, v_lat), 4326)::geography, v_geofence_radius + LEAST(v_gps_accuracy, v_max_gps_buffer)) THEN
          RAISE EXCEPTION 'OUTSIDE_GEOFENCE' USING ERRCODE = 'U0007';
        END IF;
      END IF;

      PERFORM check_attendance_eligibility(v_event_id, v_user_id);

      PERFORM pg_advisory_xact_lock(hashtext(v_session_id::text), hashtext(v_device_id));

      v_collision_detected := false;
      SELECT user_id INTO v_colliding_user_id
      FROM attendance_records
      WHERE session_id = v_session_id
        AND audit_metadata->>'device_id' = v_device_id
        AND user_id != v_user_id
      LIMIT 1;

      IF FOUND THEN
        v_collision_detected := true;
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address, created_at)
        VALUES (
          v_user_id,
          'ATTENDANCE_DEVICE_COLLISION',
          'attendance_session',
          v_session_id,
          jsonb_build_object(
            'flagged_user_id', v_user_id,
            'colliding_user_id', v_colliding_user_id,
            'device_id', v_device_id,
            'offline_sync', true
          ),
          NULL,
          now()
        );
      END IF;

      v_audit_metadata := jsonb_build_object(
        'device_id', v_device_id,
        'gps_accuracy', v_gps_accuracy,
        'mock_location_detected', v_mock_location_detected,
        'offline_sync', true,
        'offline_seq', (v_payload->>'offline_seq')::INT,
        'batch_index', v_batch_index
      );

      IF v_collision_detected THEN
        v_audit_metadata := jsonb_set(v_audit_metadata, '{device_collision_detected}', 'true'::jsonb);
      END IF;

      INSERT INTO public.attendance_records (
        session_id, user_id, marked_by, marked_at, method, status, audit_metadata
      ) VALUES (
        v_session_id, v_user_id, v_actor_id, v_scan_timestamp, 'QR', 'PRESENT', v_audit_metadata
      )
      ON CONFLICT (session_id, user_id) DO NOTHING
      RETURNING * INTO v_new_record;

      IF FOUND THEN
        v_processed := v_processed + 1;
      ELSE
        v_skipped := v_skipped + 1;
      END IF;

    EXCEPTION WHEN OTHERS THEN
      v_errors := v_errors || jsonb_build_object(
        'user_id', v_record_user_id,
        'session_id', v_session_id,
        'offline_seq', (v_payload->>'offline_seq')::INT,
        'batch_index', (v_payload->>'batch_index')::INT,
        'error_code', SQLSTATE
      );
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'processed', v_processed,
    'skipped', v_skipped,
    'errors', v_errors
  );
END;
$$;

--
-- Name: sync_project_like_count(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_project_like_count() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    UPDATE projects
    SET like_count = (SELECT count(*)::int FROM project_likes WHERE project_id = NEW.project_id)
    WHERE id = NEW.project_id;
    RETURN NEW;
  ELSIF (TG_OP = 'DELETE') THEN
    UPDATE projects
    SET like_count = (SELECT count(*)::int FROM project_likes WHERE project_id = OLD.project_id)
    WHERE id = OLD.project_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

--
-- Name: tekron_apply_final(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_apply_final(rid uuid, reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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

--
-- Name: tekron_assign_gate(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_assign_gate(ev uuid, target uuid, permission boolean) RETURNS TABLE(id uuid, can_checkin boolean, active boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE actor uuid := public.current_user_id();
BEGIN
 IF actor=target OR NOT EXISTS(
    SELECT FROM public.events e JOIN public.fest_members a ON a.fest_id=e.fest_id
    JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.user_id=target
    WHERE e.id=ev AND e.deleted_at IS NULL AND a.user_id=actor AND a.active
      AND (m.active OR permission IS NULL) AND
      (a.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR
       (a.department_id=e.department_id AND m.department_id=e.department_id AND
        ((a.fest_role='HEAD' AND m.fest_role IN ('SUBHEAD','VOLUNTEER')) OR
         (a.fest_role='SUBHEAD' AND a.can_manage_volunteers AND m.fest_role='VOLUNTEER')))))
 THEN RETURN; END IF;
 IF permission IS NULL THEN
   RETURN QUERY UPDATE public.event_staff s SET active=false,can_checkin=false,can_swag=false,updated_at=now()
     WHERE s.event_id=ev AND s.user_id=target AND s.active RETURNING s.id,s.can_checkin,s.active;
 ELSE
   RETURN QUERY INSERT INTO public.event_staff AS s(event_id,user_id,added_by,can_checkin,active)
     VALUES(ev,target,actor,permission,true) ON CONFLICT(event_id,user_id)
     DO UPDATE SET can_checkin=permission,active=true,added_by=actor,updated_at=now()
     RETURNING s.id,s.can_checkin,s.active;
 END IF;
 IF FOUND THEN
   INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
   VALUES(actor,CASE WHEN permission IS NULL THEN 'STAFF_REVOKED' ELSE 'STAFF_ASSIGNED' END,
          'EVENT',ev,jsonb_build_object('userId',target,'canCheckin',permission));
 END IF;
END
$$;

--
-- Name: tekron_assign_static_ticket_token(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_assign_static_ticket_token() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.ticket_token IS NOT NULL AND NEW.ticket_token IS DISTINCT FROM OLD.ticket_token THEN
    RAISE EXCEPTION 'ticket_token is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.registration_status = 'REGISTERED' AND NEW.ticket_token IS NULL THEN
    NEW.ticket_token := encode(public.gen_random_bytes(16), 'hex');
  ELSIF NEW.registration_status <> 'REGISTERED' AND (TG_OP = 'INSERT' OR OLD.ticket_token IS NULL) THEN
    NEW.ticket_token := NULL;
  END IF;
  RETURN NEW;
END;
$$;

--
-- Name: tekron_bind_active_member(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_bind_active_member() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  IF NEW.active AND NEW.user_id IS NULL THEN
    SELECT u.id INTO NEW.user_id FROM public.users u
    WHERE lower(u.email)=lower(NEW.email) AND u.deleted_at IS NULL
    ORDER BY u.id LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

--
-- Name: tekron_check_entry_review(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_check_entry_review() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
 IF EXISTS(SELECT FROM public.tekron_entry_reviews WHERE event_id=NEW.event_id AND participant=NEW.user_id AND status='BLOCKED') THEN
   RAISE EXCEPTION 'Entry restricted' USING ERRCODE='P1002';
 END IF;
 RETURN NEW;
END $$;

--
-- Name: tekron_cleanup_expired_payment_reservations(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_cleanup_expired_payment_reservations(p_ttl_seconds integer DEFAULT 1800, p_batch_size integer DEFAULT 100) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  v_ttl integer := GREATEST(COALESCE(p_ttl_seconds, 1800), 60);
  v_limit integer := LEAST(GREATEST(COALESCE(p_batch_size, 100), 1), 500);
  v_deleted integer := 0;
  rec record;
BEGIN
  FOR rec IN
    SELECT
      res.registration_id,
      res.receipt,
      res.amount_paise,
      res.gateway,
      res.is_test,
      res.created_at,
      r.registration_status::text AS reg_status
    FROM public.payment_order_reservations res
    JOIN public.event_registrations r ON r.id = res.registration_id
    WHERE res.created_at < (clock_timestamp() - make_interval(secs => v_ttl))
      AND (
        r.deleted_at IS NOT NULL
        OR r.registration_status IN ('CANCELLED', 'EXPIRED')
        OR (
          r.registration_status = 'PENDING_PAYMENT'
          AND r.hold_expires_at IS NOT NULL
          AND r.hold_expires_at < clock_timestamp()
        )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.payments p
        WHERE p.registration_id = res.registration_id
          AND (
            p.idempotency_key = res.idempotency_key
            OR p.status IN ('CREATED', 'PAID', 'REFUND_PENDING', 'REFUNDED', 'DISPUTED', 'MISMATCH')
            OR COALESCE(p.refund_error, '') = 'SUBMISSION_UNCERTAIN'
          )
      )
    ORDER BY res.created_at ASC
    LIMIT v_limit
    FOR UPDATE OF res SKIP LOCKED
  LOOP
    INSERT INTO public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      previous_state,
      ip_address
    ) VALUES (
      NULL,
      'RESERVATION_EXPIRED_CLEANUP',
      'TEKRON_PAYMENT_RESERVATION',
      rec.registration_id,
      jsonb_build_object(
        'receipt', rec.receipt,
        'amountPaise', rec.amount_paise,
        'gateway', rec.gateway,
        'isTest', rec.is_test,
        'registrationStatus', rec.reg_status,
        'createdAt', rec.created_at
      ),
      'worker'
    );

    DELETE FROM public.payment_order_reservations
    WHERE registration_id = rec.registration_id
      AND receipt = rec.receipt;

    v_deleted := v_deleted + 1;
  END LOOP;

  RETURN v_deleted;
END;
$$;

--
-- Name: tekron_clock_notice(timestamp with time zone, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_clock_notice(starts timestamp with time zone, ends timestamp with time zone, instant timestamp with time zone) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT CASE
   WHEN instant>=starts-interval '1 hour' AND instant<starts-interval '5 minutes' THEN 'EVENT_REMINDER'
   WHEN instant>=starts AND instant<least(ends,starts+interval '10 minutes') THEN 'EVENT_STARTING'
 END
$$;

--
-- Name: tekron_desk_details(uuid, uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_desk_details(ev uuid, registrations uuid[]) RETURNS TABLE(registration_id uuid, kit_at timestamp with time zone, payment text, certificates bigint, tickets bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT r.id,r.swag_claimed_at,
 (SELECT p.status::text FROM public.payments p WHERE p.registration_id=r.id AND NOT p.is_test AND public.tekron_event_lead(ev) ORDER BY p.created_at DESC,p.id LIMIT 1),
 (SELECT count(*) FROM public.certificates c WHERE c.user_id=r.user_id AND c.event_id=ev AND c.revoked_at IS NULL),
 (SELECT count(*) FROM public.support_tickets s WHERE s.user_id=r.user_id AND s.event_id=ev AND s.status<>'RESOLVED')
 FROM public.event_registrations r WHERE r.event_id=ev AND r.deleted_at IS NULL AND r.id=ANY(registrations)
 AND cardinality(registrations)<=50 AND public.tekron_desk_manager(ev)
$$;

--
-- Name: tekron_desk_manager(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_desk_manager(ev uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS (SELECT FROM public.events e JOIN public.fests f ON f.id=e.fest_id
 JOIN public.fest_members m ON m.fest_id=e.fest_id
 WHERE e.id=ev AND e.deleted_at IS NULL AND f.slug='tekron'
 AND m.active AND m.user_id=public.current_user_id() AND
 (m.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR (m.fest_role='HEAD' AND m.department_id=e.department_id)))
$$;

--
-- Name: tekron_desk_record(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_desk_record(ev uuid, reg uuid, op text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE actor uuid:=public.current_user_id(); attendee public.event_registrations%ROWTYPE;
 event_row public.events%ROWTYPE; category text;
BEGIN
 IF NOT public.tekron_desk_manager(ev) OR op NOT IN ('RESEND','EXIT','MEAL','PROMOTE') THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(ev::text,0));
 SELECT * INTO event_row FROM public.events WHERE id=ev AND deleted_at IS NULL FOR NO KEY UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO attendee FROM public.event_registrations WHERE id=reg AND event_id=ev AND deleted_at IS NULL AND user_id<>actor FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF op='PROMOTE' THEN
  IF attendee.registration_status<>'WAITLISTED' OR attendee.team_id IS NOT NULL OR event_row.is_paid
    OR event_row.registration_type<>'INDIVIDUAL' OR event_row.end_time<=now()
    OR event_row.fest_visibility IS DISTINCT FROM 'PUBLISHED' OR event_row.state<>'PUBLISHED'
    OR public.tekron_event_active_seat_count(ev)>=least(event_row.max_capacity,event_row.max_participants)
    OR reg IS DISTINCT FROM (SELECT r.id FROM public.event_registrations r WHERE r.event_id=ev
     AND r.registration_status='WAITLISTED' AND r.deleted_at IS NULL ORDER BY r.waitlist_position,r.registered_at,r.id LIMIT 1)
  THEN RETURN false; END IF;
  UPDATE public.event_registrations SET registration_status='REGISTERED',waitlist_position=NULL WHERE id=reg;
  UPDATE public.events SET registration_count=(SELECT count(*) FROM public.event_registrations WHERE event_id=ev AND registration_status='REGISTERED' AND deleted_at IS NULL) WHERE id=ev;
  category:='WAITLIST_PROMOTED';
 ELSIF attendee.registration_status<>'REGISTERED' THEN RETURN false;
 ELSIF op='RESEND' THEN category:='BOOKING_CONFIRMED';
 ELSIF EXISTS(SELECT FROM public.tekron_desk_actions WHERE registration_id=reg AND action='EXIT' AND created_at>=attendee.checked_in_at) THEN RETURN false;
 ELSIF attendee.checked_in_at IS NULL OR NOT EXISTS (SELECT FROM public.check_ins WHERE registration_id=reg AND event_id=ev) THEN RETURN false;
 END IF;
 INSERT INTO public.tekron_desk_actions(registration_id,action,actor_id) VALUES(reg,op,actor)
 ON CONFLICT(registration_id,action) DO UPDATE SET created_at=now(),actor_id=excluded.actor_id
 WHERE (excluded.action='RESEND' AND public.tekron_desk_actions.created_at<now()-interval '10 minutes')
    OR (excluded.action='EXIT' AND public.tekron_desk_actions.created_at<attendee.checked_in_at);
 IF NOT FOUND THEN
  IF op='PROMOTE' THEN RAISE EXCEPTION 'Duplicate promotion'; END IF;
  RETURN false;
 END IF;
 IF category IS NOT NULL THEN
  INSERT INTO public.jobs(kind,payload) VALUES('email.send',jsonb_build_object('category',category,'registrationId',reg,'eventId',ev,'idempotencyKey',category||':'||reg||':'||gen_random_uuid()));
 END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
 VALUES(actor,'STAFF_'||op,'EVENT_REGISTRATION',reg,jsonb_build_object('eventId',ev,'festId',event_row.fest_id));
 RETURN true;
END $$;

--
-- Name: tekron_desk_rows(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_desk_rows(ev uuid) RETURNS TABLE(reg uuid, participant text, ticket text, team text, status text, checked timestamp with time zone, gate text, meal boolean, departed boolean, position_no integer, capacity integer, can_promote boolean, review text, reason text, requested_by_me boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT r.id,coalesce(u.full_name,'Participant'),coalesce(r.ticket_code,''),coalesce(t.name,''),
 r.registration_status::text,r.checked_in_at,coalesce(c.device_id,''),a.registration_id IS NOT NULL,
 x.registration_id IS NOT NULL,r.waitlist_position,least(e.max_capacity,e.max_participants),
 NOT e.is_paid AND e.registration_type='INDIVIDUAL' AND r.team_id IS NULL,
 coalesce(v.status,''),coalesce(v.reason,''),coalesce(v.requested_by=public.current_user_id(),false)
 FROM public.event_registrations r JOIN public.events e ON e.id=r.event_id
 JOIN public.users u ON u.id=r.user_id AND u.deleted_at IS NULL
 LEFT JOIN public.tekron_entry_reviews v ON v.event_id=ev AND v.participant=r.user_id
 LEFT JOIN public.teams t ON t.id=r.team_id AND t.event_id=ev
 LEFT JOIN public.check_ins c ON c.registration_id=r.id AND c.event_id=ev
 LEFT JOIN public.tekron_desk_actions a ON a.registration_id=r.id AND a.action='MEAL'
 LEFT JOIN public.tekron_desk_actions x ON x.registration_id=r.id AND x.action='EXIT' AND x.created_at>=r.checked_in_at
 WHERE r.event_id=ev AND r.deleted_at IS NULL AND public.tekron_desk_manager(ev)
 ORDER BY r.waitlist_position NULLS LAST,r.registered_at,r.id
$$;

--
-- Name: tekron_effective_state(public."TekronRegState", public."TekronEventVisibility", timestamp with time zone, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_effective_state(configured public."TekronRegState", visibility public."TekronEventVisibility", opens timestamp with time zone, closes timestamp with time zone, ends timestamp with time zone) RETURNS public."TekronRegState"
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT CASE
    WHEN visibility IS DISTINCT FROM 'PUBLISHED' OR ends <= statement_timestamp()
      OR closes <= statement_timestamp() OR configured='CLOSED' THEN 'CLOSED'::public."TekronRegState"
    WHEN opens > statement_timestamp() THEN 'SCHEDULED'::public."TekronRegState"
    ELSE configured
  END
$$;

--
-- Name: tekron_end_assignments(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_end_assignments() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
 IF OLD.active AND NOT EXISTS(SELECT FROM public.fest_members WHERE user_id=OLD.user_id AND fest_id=OLD.fest_id AND active) THEN
   UPDATE public.event_staff s SET active=false,can_checkin=false,can_swag=false,updated_at=now()
   FROM public.events e WHERE e.id=s.event_id AND e.fest_id=OLD.fest_id AND s.user_id=OLD.user_id AND s.active;
 END IF;
 RETURN NULL;
END $$;

--
-- Name: tekron_event_active_seat_count(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_event_active_seat_count(p_event_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT COUNT(*)::int
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND deleted_at IS NULL
    AND (
      registration_status = 'REGISTERED'
      OR (registration_status = 'PENDING_PAYMENT' AND hold_expires_at > NOW())
    );
$$;

--
-- Name: tekron_event_active_team_count(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_event_active_team_count(p_event_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT COUNT(DISTINCT team_id)::int
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND team_id IS NOT NULL
    AND deleted_at IS NULL
    AND (
      registration_status = 'REGISTERED'
      OR (registration_status = 'PENDING_PAYMENT' AND hold_expires_at > NOW())
    );
$$;

--
-- Name: tekron_event_checked_in_count(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_event_checked_in_count(p_event_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT COUNT(*)::int
  FROM public.event_registrations r
  JOIN public.events e ON e.id = r.event_id
  WHERE r.event_id = p_event_id
    AND r.deleted_at IS NULL
    AND r.checked_in_at IS NOT NULL
    AND (
      public.is_src(e.fest_id)
      OR EXISTS (
        SELECT 1 FROM public.fest_members fm
        WHERE fm.fest_id = e.fest_id
          AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND fm.active = true
          AND fm.fest_role = 'HEAD'
          AND fm.department_id = e.department_id
      )
    );
$$;

--
-- Name: tekron_event_lead(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_event_lead(ev uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS (SELECT FROM public.events e JOIN public.fest_members a ON a.fest_id=e.fest_id
  WHERE e.id=ev AND e.deleted_at IS NULL AND a.user_id=public.current_user_id() AND a.active AND
    (a.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR (a.fest_role='HEAD' AND a.department_id=e.department_id)));
$$;

--
-- Name: tekron_event_max_waitlist_pos(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_event_max_waitlist_pos(p_event_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT COALESCE(MAX(waitlist_position), 0)::int
  FROM public.event_registrations
  WHERE event_id = p_event_id;
$$;

--
-- Name: tekron_event_notify_reg_ids(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_event_notify_reg_ids(p_event_id uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT r.id
  FROM public.event_registrations r
  JOIN public.events e ON e.id = r.event_id
  WHERE r.event_id = p_event_id
    AND r.registration_status = 'REGISTERED'
    AND r.deleted_at IS NULL
    AND e.fest_id IS NOT NULL
    AND e.deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = e.fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR')
          OR (fm.fest_role = 'HEAD' AND fm.department_id = e.department_id)
        )
    );
$$;

--
-- Name: tekron_event_notify_staff_ids(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_event_notify_staff_ids(p_event_id uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT es.user_id
  FROM public.event_staff es
  JOIN public.events e ON e.id = es.event_id
  WHERE es.event_id = p_event_id
    AND es.active = true
    AND e.fest_id IS NOT NULL
    AND e.deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = e.fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR')
          OR (fm.fest_role = 'HEAD' AND fm.department_id = e.department_id)
        )
    );
$$;

--
-- Name: tekron_fest_src_user_ids(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_fest_src_user_ids(p_fest_id uuid) RETURNS TABLE(user_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT DISTINCT fm.user_id
  FROM public.fest_members fm
  WHERE fm.fest_id = p_fest_id
    AND fm.active = true
    AND fm.user_id IS NOT NULL
    AND fm.fest_role IN ('SRC_2YR', 'SRC_1YR', 'SRC');
$$;

--
-- Name: tekron_gate_admit(uuid, uuid, public."CheckInMethod", text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_gate_admit(ev uuid, reg uuid, via public."CheckInMethod", device text, memo text) RETURNS TABLE(id uuid, server_time timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  actor uuid := public.current_user_id();
  participant uuid;
  award boolean;
BEGIN
  IF public.tekron_gate_allowed(ev,'scan') AND NOT public.hackathon_entry_allowed(ev,reg) THEN
    RAISE EXCEPTION 'Hackathon seat not confirmed' USING ERRCODE='P1003';
  END IF;
  SELECT r.user_id,e.award_participation_points INTO participant,award
    FROM public.event_registrations r JOIN public.events e ON r.event_id=e.id
    WHERE r.id=reg AND r.event_id=ev AND r.user_id<>actor AND r.registration_status='REGISTERED'
      AND r.deleted_at IS NULL AND r.checked_in_at IS NULL AND e.state='PUBLISHED'
      AND e.fest_visibility='PUBLISHED' AND clock_timestamp()>=e.start_time-interval '1 hour'
      AND clock_timestamp()<e.end_time AND public.tekron_gate_allowed(ev,'scan')
    FOR UPDATE OF r;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.check_ins AS ci (event_id,user_id,registration_id,method,by_user_id,device_id,note)
    VALUES (ev,participant,reg,via,actor,device,memo)
    ON CONFLICT (event_id,user_id) DO NOTHING RETURNING ci.id,ci.server_time INTO id,server_time;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.event_registrations r SET checked_in_at=server_time WHERE r.id=reg;
  IF award THEN
    INSERT INTO public.points_ledger (event_id,user_id,source,points)
      VALUES (ev,participant,'PARTICIPATION',1) ON CONFLICT (event_id,user_id,source) DO NOTHING;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
    VALUES(actor,'CHECK_IN_CREATED','CHECK_IN',id,jsonb_build_object('registrationId',reg,'method',via));
  RETURN NEXT;
END
$$;

--
-- Name: tekron_gate_allowed(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_gate_allowed(ev uuid, op text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT FROM public.events e JOIN public.users u ON u.id = public.current_user_id()
    LEFT JOIN public.fest_members m ON m.fest_id=e.fest_id AND m.user_id=u.id AND m.active
    LEFT JOIN public.event_staff a ON a.event_id=e.id AND a.user_id=u.id AND a.active AND (a.expires_at IS NULL OR a.expires_at>now())
    WHERE e.id=ev AND e.deleted_at IS NULL AND e.fest_id IS NOT NULL AND u.deleted_at IS NULL
      AND (op <> 'scan' OR u.global_role='PLATFORM_ADMIN' OR
         (a.can_checkin AND m.id IS NOT NULL) OR NOT EXISTS(SELECT FROM public.fests f WHERE f.id=e.fest_id AND f.slug='tekron'))
      AND op IN ('scan','undo','swag') AND (
        u.global_role='PLATFORM_ADMIN' OR m.fest_role IN ('SRC','SRC_1YR','SRC_2YR')
        OR (m.department_id=e.department_id AND (m.fest_role='HEAD' OR
          (m.fest_role='SUBHEAD' AND CASE WHEN op='swag' THEN m.can_swag_dept ELSE m.can_checkin_dept END)))
        OR CASE op WHEN 'swag' THEN a.can_swag WHEN 'undo' THEN a.can_checkin AND m.fest_role='SUBHEAD'
                   ELSE a.can_checkin END
      )
  );
$$;

--
-- Name: tekron_gate_claim(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_gate_claim(ev uuid, reg uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE actor uuid := public.current_user_id();
BEGIN
  UPDATE public.event_registrations r SET swag_claimed_at=clock_timestamp()
    WHERE public.hackathon_entry_allowed(ev,reg) AND r.id=reg AND r.event_id=ev AND r.user_id<>actor AND r.registration_status='REGISTERED'
      AND r.deleted_at IS NULL AND r.swag_claimed_at IS NULL AND r.checked_in_at IS NOT NULL
      AND EXISTS (SELECT FROM public.check_ins ci WHERE ci.registration_id=reg AND ci.event_id=ev AND ci.user_id=r.user_id)
      AND public.tekron_gate_allowed(ev,'swag');
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id)
    VALUES(actor,'SWAG_CLAIMED','EVENT_REGISTRATION',reg);
  RETURN true;
END
$$;

--
-- Name: tekron_gate_search(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_gate_search(ev uuid, pattern text) RETURNS TABLE(id uuid, name text, email text, organisation text, status text, code text, team text, checked_at timestamp with time zone, claimed_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT r.id,u.full_name,u.email,coalesce(o.name,pp.organisation_raw,'Independent'),
         r.registration_status::text,r.ticket_code,t.name,r.checked_in_at,r.swag_claimed_at
  FROM public.event_registrations r JOIN public.users u ON u.id=r.user_id AND u.deleted_at IS NULL
  LEFT JOIN public.participant_profiles pp ON pp.user_id=u.id
  LEFT JOIN public.organisations o ON o.id=pp.organisation_id
  LEFT JOIN public.teams t ON t.id=r.team_id
  WHERE r.event_id=ev AND r.deleted_at IS NULL AND public.tekron_gate_allowed(ev,'scan')
    AND (u.full_name ILIKE pattern OR u.email ILIKE pattern OR r.ticket_code ILIKE pattern OR pp.phone LIKE pattern)
  ORDER BY u.full_name,r.id LIMIT 20;
$$;

--
-- Name: tekron_gate_stats(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_gate_stats(ev uuid) RETURNS TABLE(confirmed bigint, waitlisted bigint, pending bigint, checked bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT count(*) FILTER (WHERE registration_status='REGISTERED'),
         count(*) FILTER (WHERE registration_status='WAITLISTED'),
         count(*) FILTER (WHERE registration_status='PENDING_PAYMENT'),
         count(*) FILTER (WHERE checked_in_at IS NOT NULL)
  FROM public.event_registrations WHERE event_id=ev AND deleted_at IS NULL
    AND public.tekron_gate_allowed(ev,'scan');
$$;

--
-- Name: tekron_gate_ticket(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_gate_ticket(ev uuid, reg uuid) RETURNS TABLE(participant uuid, status text, secret text, full_name text, organisation text, team text, starts timestamp with time zone, ends timestamp with time zone)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT r.user_id,r.registration_status::text,coalesce(r.ticket_secret,''),u.full_name,
         coalesce(o.name,pp.organisation_raw,'Independent'),t.name,e.start_time,e.end_time
  FROM public.event_registrations r JOIN public.events e ON e.id=r.event_id
  JOIN public.users u ON u.id=r.user_id AND u.deleted_at IS NULL
  LEFT JOIN public.participant_profiles pp ON pp.user_id=u.id
  LEFT JOIN public.organisations o ON o.id=pp.organisation_id
  LEFT JOIN public.teams t ON t.id=r.team_id
  WHERE r.id=reg AND r.event_id=ev AND r.deleted_at IS NULL
    AND e.state='PUBLISHED' AND e.fest_visibility='PUBLISHED'
    AND public.tekron_gate_allowed(ev,'scan')
  FOR UPDATE OF r;
$$;

--
-- Name: tekron_gate_ticket_by_token(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_gate_ticket_by_token(ev uuid, tok text) RETURNS TABLE(reg_id uuid, participant uuid, status text, full_name text, photo_url text, organisation text, team text, starts timestamp with time zone, ends timestamp with time zone, checked_in_at timestamp with time zone, wrong_event boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
BEGIN
  IF NOT public.tekron_gate_allowed(ev, 'scan') THEN
    RETURN;
  END IF;
  IF tok IS NULL OR tok !~ '^[a-z0-9]{32,64}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.user_id,
    r.registration_status::text,
    u.full_name,
    COALESCE(NULLIF(pp.photo_url, ''), u.avatar_url) AS photo_url,
    COALESCE(o.name, pp.organisation_raw, 'Independent'),
    t.name,
    e.start_time,
    e.end_time,
    r.checked_in_at,
    false AS wrong_event
  FROM public.event_registrations r
  JOIN public.events e ON e.id = r.event_id
  JOIN public.users u ON u.id = r.user_id AND u.deleted_at IS NULL
  LEFT JOIN public.participant_profiles pp ON pp.user_id = u.id
  LEFT JOIN public.organisations o ON o.id = pp.organisation_id
  LEFT JOIN public.teams t ON t.id = r.team_id
  WHERE r.ticket_token = tok
    AND r.event_id = ev
    AND r.deleted_at IS NULL
    AND e.state = 'PUBLISHED'
    AND e.fest_visibility = 'PUBLISHED'
  FOR UPDATE OF r;

  IF FOUND THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_registrations r
    WHERE r.ticket_token = tok
      AND r.event_id <> ev
      AND r.deleted_at IS NULL
  ) THEN
    RETURN QUERY SELECT
      NULL::uuid,
      NULL::uuid,
      ''::text,
      ''::text,
      NULL::text,
      ''::text,
      NULL::text,
      NULL::timestamp with time zone,
      NULL::timestamp with time zone,
      NULL::timestamp with time zone,
      true;
  END IF;
END;
$_$;

--
-- Name: tekron_gate_undo(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_gate_undo(scan uuid, reason text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  entry public.check_ins%ROWTYPE;
  team uuid;
BEGIN
  SELECT * INTO entry FROM public.check_ins WHERE id=scan AND public.tekron_gate_allowed(event_id,'undo');
  IF NOT FOUND OR reason IS NULL OR length(trim(reason)) NOT BETWEEN 3 AND 500 THEN RETURN 'missing'; END IF;
  SELECT team_id INTO team FROM public.event_registrations WHERE id=entry.registration_id FOR UPDATE;
  IF EXISTS (SELECT FROM public.fest_result_entries fre JOIN public.fest_results fr ON fr.id=fre.result_id
             WHERE fr.event_id=entry.event_id AND fr.status='PUBLISHED'
               AND (fre.user_id=entry.user_id OR fre.team_id=team)) THEN RETURN 'published'; END IF;
  DELETE FROM public.check_ins WHERE id=scan;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  UPDATE public.event_registrations SET checked_in_at=NULL WHERE id=entry.registration_id;
  DELETE FROM public.points_ledger WHERE event_id=entry.event_id AND user_id=entry.user_id AND source='PARTICIPATION';
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
    VALUES(public.current_user_id(),'CHECK_IN_UNDONE','CHECK_IN',scan,
           jsonb_build_object('reason',reason,'registrationId',entry.registration_id,'eventId',entry.event_id));
  RETURN 'undone';
END
$$;

--
-- Name: tekron_get_public_profile(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_get_public_profile(p_token text) RETURNS TABLE(public_token text, full_name text, photo_url text, college text, branch text, academic_year text, bio text, skills text[], interests text[], instagram_url text, linkedin_url text, github_url text, portfolio_url text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
  SELECT
    pp.public_token,
    u.full_name,
    COALESCE(NULLIF(pp.photo_url, ''), u.avatar_url) AS photo_url,
    COALESCE(o.name, NULLIF(pp.organisation_raw, '')) AS college,
    pp.branch,
    pp.academic_year,
    pp.bio,
    pp.skills,
    pp.interests,
    pp.instagram_url,
    pp.linkedin_url,
    pp.github_url,
    pp.portfolio_url
  FROM public.participant_profiles pp
  JOIN public.users u ON u.id = pp.user_id AND u.deleted_at IS NULL
  LEFT JOIN public.organisations o ON o.id = pp.organisation_id
  WHERE pp.public_token = p_token
    AND p_token ~ '^[a-z0-9_-]{22,64}$'
  LIMIT 1
$_$;

--
-- Name: tekron_guard_payment_status_runtime(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_guard_payment_status_runtime() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  IF current_user IN ('nst_app', 'nst_worker') THEN
    IF OLD.status = 'REFUNDED' AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Cannot transition payment status out of REFUNDED'
        USING ERRCODE = '22023';
    END IF;
    IF NEW.amount_paise IS DISTINCT FROM OLD.amount_paise
       OR NEW.registration_id IS DISTINCT FROM OLD.registration_id
       OR NEW.gateway IS DISTINCT FROM OLD.gateway
       OR NEW.gateway_order_id IS DISTINCT FROM OLD.gateway_order_id
       OR NEW.is_test IS DISTINCT FROM OLD.is_test
       OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Immutable payment fields cannot be modified'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

--
-- Name: tekron_handle_leader_cancel(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_handle_leader_cancel(p_team_id uuid, p_leaving_user_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  v_leader_id uuid;
  v_next_leader uuid;
BEGIN
  IF p_team_id IS NULL OR p_leaving_user_id IS NULL OR p_leaving_user_id IS DISTINCT FROM public.current_user_id() THEN
    RETURN 'unchanged';
  END IF;

  SELECT t.leader_id INTO v_leader_id
  FROM public.teams t
  WHERE t.id = p_team_id
    AND t.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND OR v_leader_id IS DISTINCT FROM p_leaving_user_id THEN
    RETURN 'unchanged';
  END IF;

  SELECT r.user_id INTO v_next_leader
  FROM public.event_registrations r
  WHERE r.team_id = p_team_id
    AND r.user_id <> p_leaving_user_id
    AND r.registration_status = 'REGISTERED'
    AND r.deleted_at IS NULL
  ORDER BY r.registered_at ASC, r.id ASC
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.teams
    SET leader_id = v_next_leader
    WHERE id = p_team_id;

    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, new_state)
    VALUES (
      p_leaving_user_id,
      'TEAM_LEADERSHIP_TRANSFERRED',
      'TEAM',
      p_team_id,
      jsonb_build_object('previousLeaderId', p_leaving_user_id, 'newLeaderId', v_next_leader)
    );
    RETURN 'transferred';
  END IF;

  UPDATE public.teams
  SET status = 'CANCELLED', deleted_at = NOW()
  WHERE id = p_team_id;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, new_state)
  VALUES (
    p_leaving_user_id,
    'TEAM_CANCELLED',
    'TEAM',
    p_team_id,
    jsonb_build_object('reason', 'leader_cancelled_no_confirmed_members')
  );
  RETURN 'cancelled';
END;
$$;

--
-- Name: tekron_increment_event_registration_count(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_increment_event_registration_count(p_event_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  UPDATE public.events SET registration_count=registration_count+1
  WHERE id=p_event_id AND fest_id IS NOT NULL AND deleted_at IS NULL
    AND p_event_id::text=public.worker_target('waitlist.promote','eventId')
$$;

--
-- Name: tekron_issue_participation_certificates(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_issue_participation_certificates(p_event_id uuid, p_actor_id uuid, p_ip_address text DEFAULT ''::text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  v_actor_id uuid;
  v_cert_enabled boolean;
  v_end_time timestamptz;
  v_is_hackathon boolean := false;
  v_issued integer := 0;
BEGIN
  v_actor_id := public.current_user_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF p_actor_id IS NOT NULL AND p_actor_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'ACTOR_MISMATCH' USING ERRCODE = '42501';
  END IF;

  IF NOT public.tekron_event_lead(p_event_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT e.cert_enabled, e.end_time
    INTO v_cert_enabled, v_end_time
  FROM public.events e
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EVENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_cert_enabled THEN
    RAISE EXCEPTION 'CERTIFICATES_DISABLED' USING ERRCODE = 'U0060';
  END IF;

  IF clock_timestamp() < v_end_time THEN
    RAISE EXCEPTION 'EVENT_NOT_ENDED' USING ERRCODE = 'U0061';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.hackathon_campuses hc WHERE hc.event_id = p_event_id
  ) INTO v_is_hackathon;

  INSERT INTO public.certificates (id, event_id, user_id, kind, name_snapshot, issued_at)
  SELECT gen_random_uuid(), p_event_id, eligible.user_id, 'PARTICIPATION', eligible.full_name, clock_timestamp()
  FROM public.tekron_pending_participation(p_event_id) eligible
  ON CONFLICT (event_id, user_id, kind) DO NOTHING;

  GET DIAGNOSTICS v_issued = ROW_COUNT;

  IF v_issued > 0 THEN
    INSERT INTO public.audit_logs (
      actor_id,
      action,
      entity_type,
      entity_id,
      new_state,
      ip_address
    ) VALUES (
      v_actor_id,
      'CERTIFICATES_ISSUED',
      'TEKRON_EVENT',
      p_event_id,
      jsonb_build_object(
        'issued', v_issued,
        'kind', 'PARTICIPATION',
        'includesHackathonPpt', v_is_hackathon
      ),
      NULLIF(btrim(p_ip_address), '')
    );
  END IF;

  RETURN v_issued;
END;
$$;

--
-- Name: tekron_lifecycle_transition(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_lifecycle_transition() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE ev uuid; source_id uuid; recipient uuid; category text; stamp timestamptz;
BEGIN
  IF TG_TABLE_NAME='fest_results' THEN
    IF NEW.status<>'PUBLISHED' OR NEW.published_at IS NULL THEN RETURN NEW; END IF;
    IF TG_OP='UPDATE' AND OLD.status='PUBLISHED' AND OLD.published_at=NEW.published_at THEN RETURN NEW; END IF;
    ev:=NEW.event_id; source_id:=NEW.id; stamp:=NEW.published_at; category:='RESULTS_PUBLISHED';
  ELSIF TG_TABLE_NAME='certificates' THEN
    IF NEW.revoked_at IS NOT NULL THEN RETURN NEW; END IF;
    IF TG_OP='UPDATE' AND OLD.revoked_at IS NULL AND OLD.issued_at=NEW.issued_at THEN RETURN NEW; END IF;
    ev:=NEW.event_id; source_id:=NEW.id; stamp:=NEW.issued_at; recipient:=NEW.user_id; category:='CERTIFICATE_ISSUED';
  ELSE
    IF NEW.fest_id IS NULL THEN RETURN NEW; END IF;
    ev:=NEW.id; source_id:=NEW.id; stamp:=clock_timestamp();
    IF NEW.fest_visibility='CANCELLED' AND OLD.fest_visibility IS DISTINCT FROM NEW.fest_visibility THEN
      category:='EVENT_CANCELLED';
    ELSIF NEW.fest_visibility='PUBLISHED' AND OLD.location_name IS DISTINCT FROM NEW.location_name
        AND OLD.start_time=NEW.start_time AND OLD.end_time=NEW.end_time THEN
      category:='SCHEDULE_VENUE_CHANGE';
    ELSE RETURN NEW; END IF;
  END IF;
  INSERT INTO public.jobs(kind,payload,run_at)
    SELECT 'email.send',jsonb_build_object('category',category,'eventId',ev,'registrationId',r.id,
      'sourceId',source_id,'noticeTime',stamp,'idempotencyKey',k.key,'lifecycleKey',k.key,
      'newVenue',coalesce(e.location_name,'')),now()
    FROM public.event_registrations r JOIN public.events e ON e.id=r.event_id
    CROSS JOIN LATERAL (SELECT category||':'||source_id||':'||r.id||':'||extract(epoch FROM stamp) AS key) k
    WHERE r.event_id=ev AND e.fest_id IS NOT NULL AND r.deleted_at IS NULL
      AND (recipient IS NULL OR r.user_id=recipient)
      AND (r.registration_status='REGISTERED' OR (category='EVENT_CANCELLED'
           AND r.registration_status IN ('PENDING_PAYMENT','WAITLISTED')))
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END
$$;

--
-- Name: tekron_lock_result_attendance(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_lock_result_attendance(rid uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  PERFORM r.id
    FROM public.fest_results f
    JOIN public.event_registrations r ON r.event_id=f.event_id
    WHERE f.id=rid AND f.status='PUBLISHED' AND public.tekron_event_lead(f.event_id)
      AND EXISTS (SELECT FROM public.fest_result_entries x WHERE x.result_id=f.id
        AND (x.user_id=r.user_id OR x.team_id=r.team_id))
    ORDER BY r.id FOR UPDATE OF r;
END
$$;

--
-- Name: tekron_lookup_team_by_code(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_lookup_team_by_code(p_event_id uuid, p_join_code text) RETURNS TABLE(team_id uuid, team_name text, leader_name text, member_count integer, team_max integer, leader_confirmed boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT
    t.id,
    t.name,
    u.full_name,
    public.tekron_team_active_member_count(t.id),
    e.team_max,
    public.tekron_team_has_confirmed_reg(t.id)
  FROM public.teams t
  JOIN public.events e ON e.id = t.event_id
  JOIN public.users u ON u.id = t.leader_id AND u.deleted_at IS NULL
  WHERE t.event_id = p_event_id
    AND t.join_code = upper(btrim(p_join_code))
    AND t.deleted_at IS NULL
    AND t.status IN ('FORMING', 'REGISTERED')
    AND e.deleted_at IS NULL
    AND e.fest_visibility = 'PUBLISHED'
  LIMIT 1;
$$;

--
-- Name: tekron_my_team_members(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_my_team_members(p_team_id uuid) RETURNS TABLE(full_name text, is_leader boolean, status text, joined_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT
    u.full_name,
    (t.leader_id = r.user_id) AS is_leader,
    r.registration_status::text AS status,
    r.registered_at AS joined_at
  FROM public.teams t
  JOIN public.event_registrations r
    ON r.team_id = t.id
   AND r.deleted_at IS NULL
   AND r.registration_status IN ('REGISTERED', 'PENDING_PAYMENT')
  JOIN public.users u
    ON u.id = r.user_id
   AND u.deleted_at IS NULL
  WHERE t.id = p_team_id
    AND t.deleted_at IS NULL
    AND (
      t.leader_id = public.current_user_id()
      OR EXISTS (
        SELECT 1
        FROM public.event_registrations mine
        WHERE mine.team_id = t.id
          AND mine.user_id = public.current_user_id()
          AND mine.deleted_at IS NULL
          AND mine.registration_status IN ('REGISTERED', 'PENDING_PAYMENT')
      )
    )
  ORDER BY (t.leader_id = r.user_id) DESC, r.registered_at ASC;
$$;

--
-- Name: tekron_notice_current(uuid, text, uuid, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_notice_current(reg uuid, category text, source_id uuid, stamp timestamp with time zone) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS(
  SELECT FROM public.event_registrations r JOIN public.events e ON e.id=r.event_id
  JOIN public.fests f ON f.id=e.fest_id
  WHERE r.id=reg AND e.deleted_at IS NULL AND f.status='PUBLISHED'
    AND r.deleted_at IS NULL AND (
     (category='EVENT_CANCELLED' AND e.id=source_id AND e.fest_visibility='CANCELLED'
       AND r.registration_status IN ('REGISTERED','PENDING_PAYMENT','WAITLISTED'))
     OR (r.registration_status='REGISTERED' AND e.fest_visibility IN ('PUBLISHED','ENDED') AND
      CASE category
       WHEN 'RESULTS_PUBLISHED' THEN EXISTS(SELECT FROM public.fest_results x WHERE x.id=source_id
         AND x.event_id=e.id AND x.status='PUBLISHED' AND x.published_at=stamp)
       WHEN 'CERTIFICATE_ISSUED' THEN EXISTS(SELECT FROM public.certificates x WHERE x.id=source_id
         AND x.event_id=e.id AND x.user_id=r.user_id AND x.revoked_at IS NULL AND x.issued_at=stamp)
       WHEN 'SCHEDULE_VENUE_CHANGE' THEN e.id=source_id AND e.fest_visibility='PUBLISHED'
       ELSE e.fest_visibility='PUBLISHED' AND e.state='PUBLISHED' AND e.start_time=stamp AND r.checked_in_at IS NULL
         AND category=public.tekron_clock_notice(e.start_time,e.end_time,now())
      END)))
$$;

--
-- Name: tekron_ops_notify(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_ops_notify() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE recipient uuid; heading text; destination text; managers boolean:=false;
BEGIN
 IF NOT EXISTS(SELECT FROM public.fests WHERE id=NEW.fest_id AND slug='tekron') THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='staff_operations' THEN
   destination:='/tekron/staff/operations';
   IF TG_OP='UPDATE' THEN
     IF NEW.state=OLD.state THEN RETURN NEW; END IF;
     recipient:=NEW.author_id;
     heading:='Request updated · '||NEW.state;
   ELSE
     managers:=NEW.kind IN ('HELP','BREAK','APPROVAL','REPLACEMENT');
     IF NOT managers AND NEW.kind NOT IN ('NOTICE','URGENT') THEN RETURN NEW; END IF;
     heading:='Staff · '||NEW.kind;
   END IF;
 ELSE
   IF TG_OP='UPDATE' AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to THEN RETURN NEW; END IF;
   recipient:=NEW.assigned_to;
   destination:=CASE WHEN TG_TABLE_NAME='staff_tasks' THEN '/tekron/staff/tasks' ELSE '/tekron/staff/shifts' END;
   heading:=CASE WHEN TG_TABLE_NAME='staff_tasks' THEN 'Task assigned' ELSE 'Shift assigned' END;
 END IF;
 WITH audience AS (
  SELECT DISTINCT m.user_id FROM public.fest_members m
  WHERE m.active AND m.user_id IS NOT NULL AND m.fest_id=NEW.fest_id
  AND ((recipient IS NOT NULL AND m.user_id=recipient) OR
    (recipient IS NULL AND (m.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR
     ((NEW.department_id IS NULL OR NEW.department_id=m.department_id)
      AND (NOT managers OR (NEW.department_id IS NOT NULL AND m.fest_role IN ('HEAD','SUBHEAD')))))))
 ), inserted AS (
  INSERT INTO public.notifications(id,user_id,title,body,type,metadata,idempotency_key)
  SELECT gen_random_uuid(),user_id,heading,CASE WHEN managers THEN 'Open staff operations to review.' ELSE NEW.title END,'TEKRON_STAFF',
   jsonb_build_object('schema_version',1,'routing',jsonb_build_object('target',destination,'fallback','/tekron/staff')),
   'ops:'||NEW.id||':'||NEW.version||':'||user_id FROM audience
  ON CONFLICT (idempotency_key) DO NOTHING RETURNING id,user_id,idempotency_key
 )
 INSERT INTO public.notification_jobs(id,payload,idempotency_key)
 SELECT gen_random_uuid(),jsonb_build_object('notification_id',i.id,'user_id',i.user_id),'job:'||i.idempotency_key
 FROM inserted i WHERE NOT EXISTS(SELECT FROM public.notification_preferences p WHERE p.user_id=i.user_id AND NOT p.push_enabled)
 ON CONFLICT (idempotency_key) DO NOTHING;
 RETURN NEW;
END $$;

--
-- Name: tekron_ops_scope(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_ops_scope(f uuid, d uuid, manager boolean) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS (SELECT FROM public.fest_members m WHERE m.user_id=public.current_user_id()
 AND m.fest_id=f AND m.active AND (m.fest_role IN ('SRC','SRC_1YR','SRC_2YR')
 OR (NOT manager AND d IS NULL) OR (d=m.department_id AND (NOT manager OR m.fest_role IN ('HEAD','SUBHEAD')))))
$$;

--
-- Name: tekron_participation_preview(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_participation_preview(ev uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT CASE WHEN public.tekron_event_lead(ev) THEN
   (SELECT count(*)::integer FROM public.tekron_pending_participation(ev)) END
$$;

--
-- Name: tekron_payment_report(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_payment_report(event_filter text, status_filter text, term text) RETURNS TABLE(id uuid, registration_id uuid, participant text, email text, event_id uuid, title text, dept uuid, gateway text, order_id text, payment_id text, refund_id text, reason text, refund_error text, amount bigint, is_test boolean, status text, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT p.id,p.registration_id,u.full_name,u.email,e.id,e.title,e.department_id,p.gateway,p.gateway_order_id,
        p.gateway_payment_id,p.gateway_refund_id,p.refund_reason,p.refund_error,p.amount_paise,p.is_test,p.status::text,p.created_at
 FROM public.payments p JOIN public.event_registrations r ON r.id=p.registration_id
 JOIN public.users u ON u.id=r.user_id JOIN public.events e ON e.id=r.event_id
 WHERE public.tekron_event_lead(e.id) AND (event_filter='' OR e.id::text=event_filter)
   AND (status_filter='' OR p.status::text=status_filter)
   AND (term='' OR strpos(lower(u.full_name),term)>0 OR strpos(lower(u.email),term)>0 OR strpos(lower(p.gateway_order_id),term)>0)
 ORDER BY p.created_at DESC,p.id LIMIT 200;
$$;

--
-- Name: tekron_pending_participation(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_pending_participation(p_event_id uuid) RETURNS TABLE(user_id uuid, full_name text)
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT eligible.user_id, eligible.full_name::text FROM (
    SELECT DISTINCT u.id AS user_id, u.full_name
    FROM public.check_ins ci
    JOIN public.event_registrations r
      ON r.id = ci.registration_id
     AND r.registration_status = 'REGISTERED'
     AND r.deleted_at IS NULL
    JOIN public.users u
      ON u.id = ci.user_id
     AND u.deleted_at IS NULL
    WHERE ci.event_id = p_event_id

    UNION

    SELECT DISTINCT u.id AS user_id, u.full_name
    FROM public.hackathon_campuses hc
    JOIN public.hackathon_submissions hs
      ON hs.campus_id = hc.id
     AND hs.round = 'ROUND_1_PPT'
     AND hs.status IN ('SUBMITTED', 'LOCKED', 'LATE')
    JOIN public.event_registrations r
      ON r.event_id = hc.event_id
     AND r.team_id = hs.team_id
     AND r.registration_status = 'REGISTERED'
     AND r.deleted_at IS NULL
    JOIN public.users u
      ON u.id = r.user_id
     AND u.deleted_at IS NULL
    WHERE hc.event_id = p_event_id
 ) eligible
 WHERE NOT EXISTS (SELECT FROM public.certificates cert WHERE cert.event_id=p_event_id
   AND cert.user_id=eligible.user_id AND cert.kind='PARTICIPATION')
$$;

--
-- Name: tekron_prevent_public_token_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_prevent_public_token_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  IF NEW.public_token IS DISTINCT FROM OLD.public_token THEN
    RAISE EXCEPTION 'public_token is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

--
-- Name: tekron_profile_organisation(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_profile_organisation(display_name text, canonical text) RETURNS uuid
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 INSERT INTO public.organisations AS o (name,normalized_name,created_by)
 SELECT btrim(display_name),canonical,u.id FROM public.users u
 WHERE u.id=public.current_user_id() AND u.deleted_at IS NULL
   AND length(btrim(display_name)) BETWEEN 1 AND 120 AND length(btrim(canonical)) BETWEEN 1 AND 120
 ON CONFLICT (normalized_name) DO UPDATE SET use_count=o.use_count+1,updated_at=now()
   WHERE NOT o.hidden AND o.alias_of_id IS NULL
 RETURNING o.id
$$;

--
-- Name: tekron_public_results(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_public_results(rid uuid) RETURNS TABLE(placement integer, label text, full_name text, team_name text, points_awarded integer, prize_note text, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT x.placement,x.label,u.full_name,t.name,x.points_awarded,x.prize_note,x.created_at
 FROM public.fest_result_entries x JOIN public.fest_results r ON r.id=x.result_id
 JOIN public.events e ON e.id=r.event_id JOIN public.fests f ON f.id=e.fest_id
 LEFT JOIN public.users u ON u.id=x.user_id AND u.deleted_at IS NULL
 LEFT JOIN public.teams t ON t.id=x.team_id AND t.event_id=e.id
 WHERE x.result_id=rid AND r.status='PUBLISHED' AND f.status='PUBLISHED'
   AND e.fest_visibility IN ('PUBLISHED','ENDED') AND e.deleted_at IS NULL;
$$;

--
-- Name: tekron_public_scores(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_public_scores(fest uuid) RETURNS TABLE(user_id uuid, full_name text, organisation_name text, is_internal boolean, total_points bigint, events_entered bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT pl.user_id,u.full_name,coalesce(o.name,p.organisation_raw,'Independent'),coalesce(p.is_internal,false),
        sum(pl.points)::bigint,count(DISTINCT pl.event_id)
 FROM public.points_ledger pl JOIN public.users u ON u.id=pl.user_id
 LEFT JOIN public.participant_profiles p ON p.user_id=u.id LEFT JOIN public.organisations o ON o.id=p.organisation_id
 JOIN public.events e ON e.id=pl.event_id JOIN public.fests f ON f.id=e.fest_id
 WHERE e.fest_id=fest AND f.status='PUBLISHED' AND e.fest_visibility IN ('PUBLISHED','ENDED')
   AND e.deleted_at IS NULL AND u.deleted_at IS NULL
 GROUP BY pl.user_id,u.full_name,o.name,p.organisation_raw,p.is_internal;
$$;

--
-- Name: tekron_publish_registration(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_publish_registration() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
 IF NEW.slug='nst-tekron-2027-agentic-ai' AND NEW.status='ACTIVE' AND NEW.reg_opens_at < NEW.reg_closes_at THEN
  UPDATE public.events ev SET registration_start_time=NEW.reg_opens_at,registration_end_time=NEW.reg_closes_at,
    registration_state=CASE
      WHEN OLD.status='ACTIVE' AND (NEW.reg_opens_at IS DISTINCT FROM OLD.reg_opens_at OR NEW.reg_closes_at IS DISTINCT FROM OLD.reg_closes_at)
        THEN CASE WHEN now()>=NEW.reg_closes_at THEN 'CLOSED'::public."TekronRegState"
                  WHEN now()<NEW.reg_opens_at THEN 'SCHEDULED'::public."TekronRegState"
                  ELSE 'OPEN'::public."TekronRegState" END
      WHEN ev.registration_state='SCHEDULED' AND now()>=NEW.reg_opens_at AND now()<NEW.reg_closes_at THEN 'OPEN' WHEN ev.registration_state='OPEN' AND now()<NEW.reg_opens_at THEN 'SCHEDULED' ELSE ev.registration_state END,updated_at=now()
  FROM public.hackathon_campuses c
  WHERE c.edition_id=NEW.id AND c.event_id=ev.id AND ev.fest_id=NEW.fest_id AND ev.deleted_at IS NULL
    AND c.code IN ('ru','rishihood','delhi','pune','blr','bangalore','bengaluru','hyd','hyderabad')
    AND (ev.registration_start_time IS DISTINCT FROM NEW.reg_opens_at OR ev.registration_end_time IS DISTINCT FROM NEW.reg_closes_at OR ev.registration_state='SCHEDULED');
 END IF;
 RETURN NEW;
END $$;

--
-- Name: tekron_queue_clock_notices(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_queue_clock_notices() RETURNS bigint
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 WITH candidates AS (
   SELECT e.id ev,r.id reg,e.start_time at_time,
          public.tekron_clock_notice(e.start_time,e.end_time,now()) category
   FROM public.events e JOIN public.fests f ON f.id=e.fest_id
   JOIN public.event_registrations r ON r.event_id=e.id AND r.registration_status='REGISTERED'
   WHERE e.start_time BETWEEN now()-interval '10 minutes' AND now()+interval '1 hour'
     AND e.deleted_at IS NULL AND f.status='PUBLISHED' AND e.fest_visibility='PUBLISHED'
     AND e.state='PUBLISHED' AND r.deleted_at IS NULL AND r.checked_in_at IS NULL
 ), keyed AS (
   SELECT *,category||':'||reg||':'||extract(epoch FROM at_time) AS key FROM candidates
   WHERE category IS NOT NULL
 ), added AS (
   INSERT INTO public.jobs(kind,payload,run_at)
   SELECT 'email.send',jsonb_build_object('eventId',ev,'registrationId',reg,'category',category,
          'lifecycleKey',key,'idempotencyKey',key,'noticeTime',at_time),now()
   FROM keyed k WHERE NOT EXISTS(SELECT FROM public.jobs j WHERE j.kind='email.send'
       AND j.payload ? 'lifecycleKey' AND j.payload->>'lifecycleKey'=k.key)
   ORDER BY at_time, reg LIMIT 200 ON CONFLICT DO NOTHING RETURNING id
 ) SELECT count(*) FROM added
$$;

--
-- Name: tekron_result_attendees(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_result_attendees(ev uuid) RETURNS TABLE(user_id uuid, team_id uuid, full_name text, email text, team_name text, join_code text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT c.user_id,r.team_id,u.full_name,u.email,t.name,t.join_code FROM public.check_ins c
 JOIN public.event_registrations r ON r.id=c.registration_id AND r.user_id=c.user_id AND r.event_id=c.event_id
 JOIN public.users u ON u.id=c.user_id AND u.deleted_at IS NULL
 LEFT JOIN public.teams t ON t.id=r.team_id AND t.event_id=c.event_id
 WHERE c.event_id=ev AND public.tekron_event_lead(ev) AND r.deleted_at IS NULL AND r.registration_status='REGISTERED';
$$;

--
-- Name: tekron_review_entry(uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_review_entry(ev uuid, reg uuid, decision text, reason_text text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE actor uuid:=public.current_user_id(); target uuid; previous public.tekron_entry_reviews%ROWTYPE;
BEGIN
 IF NOT public.tekron_desk_manager(ev) THEN RETURN false; END IF;
 SELECT r.user_id INTO target FROM public.event_registrations r WHERE r.id=reg AND r.event_id=ev
 AND r.user_id<>actor AND r.deleted_at IS NULL AND r.registration_status='REGISTERED' AND r.checked_in_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO previous FROM public.tekron_entry_reviews WHERE event_id=ev AND participant=target FOR UPDATE;
 IF decision='REQUEST_BLOCK' AND previous.status IS NULL AND char_length(btrim(reason_text)) BETWEEN 5 AND 400 THEN
   INSERT INTO public.tekron_entry_reviews VALUES(ev,target,actor,btrim(reason_text),'PENDING');
 ELSIF decision='APPROVE_BLOCK' AND previous.status='PENDING' AND previous.requested_by<>actor THEN
   UPDATE public.tekron_entry_reviews SET status='BLOCKED' WHERE event_id=ev AND participant=target;
 ELSIF decision='CLEAR_BLOCK' AND previous.status IS NOT NULL THEN
   DELETE FROM public.tekron_entry_reviews WHERE event_id=ev AND participant=target;
 ELSE RETURN false;
 END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,previous_state,new_state)
 VALUES(actor,'STAFF_'||decision,'EVENT_REGISTRATION',reg,jsonb_build_object('status',previous.status),
 jsonb_build_object('eventId',ev,'reason',coalesce(previous.reason,reason_text)));
 RETURN true;
END $$;

--
-- Name: tekron_roster_phone(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_roster_phone(member uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT p.phone FROM public.fest_members m JOIN public.participant_profiles p ON p.user_id=m.user_id
 WHERE m.id=member AND m.phone_visible AND EXISTS(
    SELECT FROM public.fest_members a WHERE a.user_id=public.current_user_id() AND a.active AND a.fest_id=m.fest_id
      AND (a.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR
        (a.fest_role IN ('HEAD','SUBHEAD') AND a.department_id=m.department_id AND m.active
          AND m.fest_role IN ('HEAD','SUBHEAD','VOLUNTEER'))));
$$;

--
-- Name: tekron_schedule_revision(timestamp with time zone, timestamp with time zone, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_schedule_revision(starts timestamp with time zone, ends timestamp with time zone, opens timestamp with time zone, closes timestamp with time zone) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT extract(epoch FROM starts)::text || '/' || extract(epoch FROM ends)::text || '/' ||
        coalesce(extract(epoch FROM opens)::text,'-') || '/' || coalesce(extract(epoch FROM closes)::text,'-')
$$;

--
-- Name: tekron_set_gate_access(uuid, uuid, boolean, boolean, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_set_gate_access(ev uuid, target uuid, scan boolean, kit boolean, until_at timestamp with time zone) RETURNS TABLE(id uuid, can_checkin boolean, active boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE assignment uuid;
BEGIN
 IF scan IS NULL OR until_at<=now() THEN RETURN; END IF;
 SELECT a.id INTO assignment FROM public.tekron_assign_gate(ev,target,scan) a;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY UPDATE public.event_staff s SET can_swag=coalesce(kit,s.can_swag),expires_at=until_at
 WHERE s.id=assignment RETURNING s.id,s.can_checkin,s.active;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,new_state)
 VALUES(public.current_user_id(),'STAFF_GATE_ACCESS','EVENT',ev,
 jsonb_build_object('userId',target,'expiresAt',until_at,'canSwag',kit,'canCheckin',scan));
END $$;

--
-- Name: tekron_staff_event_totals(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_staff_event_totals(ev uuid) RETURNS TABLE(confirmed bigint, pending bigint, waitlisted bigint, checked_in bigint, teams bigint, individuals bigint, paid bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT count(*) FILTER (WHERE registration_status='REGISTERED'),
        count(*) FILTER (WHERE registration_status='PENDING_PAYMENT' AND hold_expires_at>now()),
        count(*) FILTER (WHERE registration_status='WAITLISTED'),
        count(*) FILTER (WHERE checked_in_at IS NOT NULL),
        count(DISTINCT team_id) FILTER (WHERE registration_status IN ('REGISTERED','PENDING_PAYMENT')),
        count(*) FILTER (WHERE team_id IS NULL AND registration_status IN ('REGISTERED','PENDING_PAYMENT')),
        (SELECT count(*) FROM public.payments p JOIN public.event_registrations pr ON pr.id=p.registration_id
         WHERE pr.event_id=ev AND pr.deleted_at IS NULL AND p.status IN ('PAID','REFUND_PENDING'))
 FROM public.event_registrations r
 WHERE r.event_id=ev AND r.deleted_at IS NULL
 HAVING EXISTS (
   SELECT FROM public.events e JOIN public.users u ON u.id=public.current_user_id() AND u.deleted_at IS NULL
   WHERE e.id=ev AND e.deleted_at IS NULL AND (u.global_role='PLATFORM_ADMIN' OR EXISTS (
     SELECT FROM public.fest_members fm WHERE fm.user_id=u.id AND fm.fest_id=e.fest_id AND fm.active
     AND (fm.fest_role IN ('SRC','SRC_1YR','SRC_2YR') OR
          (fm.fest_role IN ('HEAD','SUBHEAD') AND fm.department_id=e.department_id))
   ))
 )
$$;

--
-- Name: tekron_staff_transactions(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_staff_transactions(event_filter text, status_filter text, term text) RETURNS TABLE(id uuid, registration_id uuid, participant text, email text, event_id uuid, title text, dept uuid, gateway text, order_id text, payment_id text, refund_id text, reason text, refund_error text, amount bigint, is_test boolean, status text, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT p.id,p.registration_id,u.full_name,u.email,e.id,e.title,e.department_id,p.gateway,p.gateway_order_id,
        p.gateway_payment_id,p.gateway_refund_id,p.refund_reason,p.refund_error,p.amount_paise,p.is_test,p.status::text,p.created_at
 FROM public.payments p JOIN public.event_registrations r ON r.id=p.registration_id
 JOIN public.users u ON u.id=r.user_id JOIN public.events e ON e.id=r.event_id
 JOIN public.fests f ON f.id=e.fest_id AND f.slug='tekron'
 WHERE public.tekron_event_lead(e.id) AND (event_filter='' OR e.id::text=event_filter)
   AND (status_filter='' OR p.status::text=status_filter)
   AND (term='' OR strpos(lower(u.full_name),term)>0 OR strpos(lower(u.email),term)>0 OR strpos(lower(p.gateway_order_id),term)>0 OR strpos(lower(p.gateway_payment_id),term)>0 OR strpos(lower(p.gateway_refund_id),term)>0 OR p.id::text=term)
;
$$;

--
-- Name: tekron_sync_registration_count(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_sync_registration_count(reg uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE ev uuid;
BEGIN
  SELECT e.id INTO ev FROM public.events e
    JOIN public.event_registrations r ON r.event_id=e.id
    WHERE r.id=reg AND e.fest_id IS NOT NULL AND e.deleted_at IS NULL
      AND (r.user_id=public.current_user_id() OR current_setting('app.global_role',true)='PLATFORM_ADMIN')
    FOR NO KEY UPDATE OF e;
  IF NOT FOUND THEN RAISE EXCEPTION 'Registration unavailable' USING ERRCODE='42501'; END IF;
  UPDATE public.events SET registration_count=(
    SELECT count(*) FROM public.event_registrations
      WHERE event_id=ev AND registration_status='REGISTERED' AND deleted_at IS NULL
  ) WHERE id=ev;
END
$$;

--
-- Name: tekron_sync_team_status(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_sync_team_status(p_team_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  v_status text;
  v_deleted_at timestamptz;
  v_team_min integer;
  v_member_count integer;
  v_next_status text;
BEGIN
  SELECT t.status::text, t.deleted_at, e.team_min
    INTO v_status, v_deleted_at, v_team_min
  FROM public.teams t
  JOIN public.events e ON e.id = t.event_id
  WHERE t.id = p_team_id
  FOR UPDATE OF t;

  IF NOT FOUND OR v_deleted_at IS NOT NULL OR v_status NOT IN ('FORMING', 'REGISTERED') THEN
    RETURN COALESCE(v_status, '');
  END IF;

  SELECT COUNT(*)::int
    INTO v_member_count
  FROM public.event_registrations r
  WHERE r.team_id = p_team_id
    AND r.deleted_at IS NULL
    AND r.registration_status = 'REGISTERED';

  IF v_member_count >= COALESCE(v_team_min, 1) THEN
    v_next_status := 'REGISTERED';
  ELSE
    v_next_status := 'FORMING';
  END IF;

  IF v_status IS DISTINCT FROM v_next_status THEN
    UPDATE public.teams
       SET status = v_next_status::public."TeamStatus"
     WHERE id = p_team_id;
  END IF;

  RETURN v_next_status;
END;
$$;

--
-- Name: tekron_task_ready(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_task_ready(task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT EXISTS (
  SELECT FROM public.staff_tasks t LEFT JOIN public.staff_tasks p ON p.id=t.depends_on
   WHERE t.id=task_id AND public.can_view_staff_task(t.fest_id,t.department_id,t.assigned_to,t.created_by)
   AND (t.depends_on IS NULL OR (p.fest_id=t.fest_id AND p.status='COMPLETED'))
 )
$$;

--
-- Name: tekron_team_active_member_count(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_team_active_member_count(p_team_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT COUNT(*)::int
  FROM public.event_registrations
  WHERE team_id = p_team_id
    AND deleted_at IS NULL
    AND registration_status = 'REGISTERED';
$$;

--
-- Name: tekron_team_code_is_inactive(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_team_code_is_inactive(p_event_id uuid, p_join_code text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teams t
    JOIN public.events e ON e.id = t.event_id
    WHERE t.event_id = p_event_id
      AND t.join_code = upper(btrim(p_join_code))
      AND e.deleted_at IS NULL
      AND e.fest_visibility = 'PUBLISHED'
      AND (t.deleted_at IS NOT NULL OR t.status NOT IN ('FORMING', 'REGISTERED'))
  );
$$;

--
-- Name: tekron_team_has_confirmed_reg(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_team_has_confirmed_reg(p_team_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.event_registrations
    WHERE team_id = p_team_id
      AND deleted_at IS NULL
      AND registration_status = 'REGISTERED'
  );
$$;

--
-- Name: tekron_update_event_timings(uuid, timestamp with time zone, timestamp with time zone, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_update_event_timings(p_event_id uuid, p_start_time timestamp with time zone, p_end_time timestamp with time zone, p_reg_start timestamp with time zone, p_reg_end timestamp with time zone) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  UPDATE public.events
  SET start_time = p_start_time,
      end_time = p_end_time,
      registration_start_time = p_reg_start,
      registration_end_time = p_reg_end,
      updated_at = NOW()
  WHERE id = p_event_id
    AND fest_id IS NOT NULL
    AND deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.fest_members fm
      WHERE fm.fest_id = public.events.fest_id
        AND fm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND fm.active = true
        AND (
          fm.fest_role IN ('SRC', 'SRC_1YR', 'SRC_2YR')
          OR (fm.fest_role = 'HEAD' AND fm.department_id = public.events.department_id)
        )
    );
$$;

--
-- Name: tekron_valid_profile_tags(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_valid_profile_tags(tags text[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT tags IS NOT NULL
    AND cardinality(tags) <= 15
    AND array_position(tags, NULL) IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM unnest(tags) AS tag
      WHERE char_length(btrim(tag)) = 0 OR char_length(tag) > 40
    );
$$;

--
-- Name: tekron_verify_certificate(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tekron_verify_certificate(p_cert_id uuid) RETURNS TABLE(id uuid, name_snapshot text, event_title text, event_start_time timestamp with time zone, kind public."CertificateKind", placement_label text, issued_at timestamp with time zone, revoked_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT
    c.id,
    c.name_snapshot,
    e.title AS event_title,
    e.start_time AS event_start_time,
    c.kind,
    c.placement_label,
    c.issued_at,
    c.revoked_at
  FROM public.certificates c
  JOIN public.events e ON e.id = c.event_id
  WHERE c.id = p_cert_id
  LIMIT 1;
$$;

--
-- Name: transfer_leadership(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.transfer_leadership(p_event_id uuid, p_team_id uuid, p_new_leader_id uuid) RETURNS json
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_caller_id UUID := current_user_id();
  v_team teams;
  v_event events;
BEGIN
  IF v_caller_id IS NULL THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001'; END IF;
  -- Express middleware handles caller role validation (Leader or Admin)

  SELECT * INTO v_event FROM events WHERE id = p_event_id;
  IF v_event.is_locked = true OR now() >= v_event.end_time + interval '24 hours' THEN
    RAISE EXCEPTION 'Event is locked' USING ERRCODE = 'U0030';
  END IF;

  SELECT * INTO v_team FROM teams WHERE id = p_team_id AND event_id = p_event_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found' USING ERRCODE = 'U0034'; END IF;

  -- Verify new leader is a member
  PERFORM 1 FROM event_registrations
  WHERE team_id = p_team_id AND user_id = p_new_leader_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'New leader must be an active member' USING ERRCODE = 'U0041'; END IF;

  UPDATE teams SET leader_id = p_new_leader_id WHERE id = p_team_id RETURNING * INTO v_team;

  RETURN row_to_json(v_team);
END;
$$;

--
-- Name: unlock_event(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.unlock_event(p_event_id uuid) RETURNS public.events
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_event events;
  v_caller_id UUID := current_user_id();
BEGIN
  SELECT * INTO v_event FROM events WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'U0032';
  END IF;

  IF v_event.end_time IS NOT NULL AND now() >= (v_event.end_time + interval '24 hours') THEN
    RAISE EXCEPTION 'EVENT_LOCKED' USING ERRCODE = 'U0006';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM event_clubs ec
    WHERE ec.event_id = p_event_id
    AND ec.is_primary = true
    AND has_club_role(ec.club_id, v_caller_id, ARRAY['CLUB_ADMIN', 'CORE_MEMBER', 'FACULTY_MENTOR'])
  ) AND NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = v_caller_id AND u.global_role IN ('PLATFORM_ADMIN', 'FACULTY_ADMIN')
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = 'U0001';
  END IF;

  UPDATE events SET is_locked = false WHERE id = p_event_id AND is_locked = true RETURNING * INTO v_event;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Race condition: Event is already unlocked' USING ERRCODE = 'U0047';
  END IF;

  INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, created_at)
  VALUES (v_caller_id, 'EVENT_UNLOCKED', 'event', p_event_id, jsonb_build_object('is_locked', true), jsonb_build_object('is_locked', false), now());

  RETURN v_event;
END;
$$;

--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid NOT NULL,
    google_sub text NOT NULL,
    email text NOT NULL,
    full_name text NOT NULL,
    avatar_url text,
    global_role public."GlobalRole" DEFAULT 'STUDENT'::public."GlobalRole" NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    security_version integer DEFAULT 1 NOT NULL
);

ALTER TABLE ONLY public.users FORCE ROW LEVEL SECURITY;

--
-- Name: upsert_oauth_user(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.upsert_oauth_user(p_google_sub text, p_email text, p_full_name text) RETURNS SETOF public.users
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
  v_role "GlobalRole" := 'PARTICIPANT'::"GlobalRole";
  v_user users%ROWTYPE;
BEGIN
  IF lower(p_email) LIKE '%@adypu.edu.in' THEN
    v_role := 'STUDENT'::"GlobalRole";
  ELSIF lower(p_email) LIKE '%@newtonschool.co' THEN
    v_role := 'FACULTY_MENTOR'::"GlobalRole";
  END IF;

  SELECT * INTO v_user FROM users WHERE email = p_email AND deleted_at IS NULL;

  IF FOUND THEN
    IF v_user.google_sub IS DISTINCT FROM p_google_sub THEN
      IF v_user.google_sub LIKE 'provisioned:%'
         OR v_user.google_sub LIKE 'pending-oauth-%'
         OR v_user.google_sub LIKE 'unverified%'
         OR v_user.google_sub IS NULL THEN
        UPDATE users
        SET google_sub = p_google_sub,
            full_name = COALESCE(NULLIF(btrim(v_user.full_name), ''), p_full_name),
            updated_at = NOW()
        WHERE id = v_user.id
        RETURNING * INTO v_user;
      ELSE
        RAISE EXCEPTION 'ACCOUNT_LINK_CONFLICT: Email is already linked to another Google identity'
          USING ERRCODE = 'U0001';
      END IF;
    ELSIF btrim(COALESCE(v_user.full_name, '')) = '' AND btrim(COALESCE(p_full_name, '')) <> '' THEN
      UPDATE users
      SET full_name = p_full_name, updated_at = NOW()
      WHERE id = v_user.id
      RETURNING * INTO v_user;
    END IF;
    RETURN NEXT v_user;
    RETURN;
  END IF;

  RETURN QUERY
  INSERT INTO users (id, google_sub, email, full_name, global_role)
  VALUES (gen_random_uuid(), p_google_sub, p_email, p_full_name, v_role)
  ON CONFLICT (google_sub) DO UPDATE
  SET
    email = EXCLUDED.email,
    full_name = COALESCE(NULLIF(btrim(users.full_name), ''), EXCLUDED.full_name),
    updated_at = NOW()
  WHERE users.deleted_at IS NULL
  RETURNING *;
END;
$$;

--
-- Name: validate_section_visibility(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_section_visibility(val jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $$
DECLARE
  k text;
  allowed text[] := ARRAY['identity', 'name', 'avatar', 'avatar_url', 'academic', 'bio', 'skills', 'links', 'external_links', 'projects', 'achievements', 'clubs'];
BEGIN
  IF jsonb_typeof(val) <> 'object' THEN
    RETURN false;
  END IF;
  FOR k IN SELECT jsonb_object_keys(val) LOOP
    IF NOT (k = ANY(allowed)) THEN
      RETURN false;
    END IF;
    IF jsonb_typeof(val -> k) <> 'boolean' THEN
      RETURN false;
    END IF;
  END LOOP;
  RETURN true;
END;
$$;

--
-- Name: worker_email_recipient(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.worker_email_recipient() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT r.user_id FROM public.event_registrations r
 WHERE r.id = public.worker_target('email.send','registrationId')::uuid
$$;

--
-- Name: worker_target(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.worker_target(job_kind text, field_name text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
  SELECT j.payload->>field_name FROM public.jobs j
  WHERE j.id=CASE WHEN current_setting('app.worker_claim',true) ~ '^[0-9a-f-]{36}/[0-9]+$'
                  THEN split_part(current_setting('app.worker_claim',true),'/',1)::uuid END
    AND j.attempts::text=split_part(current_setting('app.worker_claim',true),'/',2)
    AND j.lease_token::text=current_setting('app.worker_token',true)
    AND j.locked_at>statement_timestamp()-interval '5 minutes'
    AND j.status='RUNNING' AND j.kind=job_kind
$_$;

--
-- Name: academic_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academic_batches (
    id uuid NOT NULL,
    program_id uuid NOT NULL,
    admission_year integer NOT NULL,
    graduation_year integer NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone
);

--
-- Name: academic_programs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academic_programs (
    id uuid NOT NULL,
    name text NOT NULL,
    code text NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone
);

--
-- Name: announcements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.announcements (
    id uuid NOT NULL,
    club_id uuid,
    title text NOT NULL,
    content text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ONLY public.announcements FORCE ROW LEVEL SECURITY;

--
-- Name: app_configs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_configs (
    key text NOT NULL,
    value jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: attendance_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    user_id uuid NOT NULL,
    attempted_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    is_success boolean NOT NULL,
    failure_reason text,
    latitude double precision,
    longitude double precision,
    distance_meters double precision,
    gps_accuracy double precision,
    device_id text,
    device_os text,
    app_version text,
    is_offline_sync boolean DEFAULT false NOT NULL
);

ALTER TABLE ONLY public.attendance_attempts FORCE ROW LEVEL SECURITY;

--
-- Name: attendance_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_sessions (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    title text NOT NULL,
    start_time timestamp with time zone NOT NULL,
    end_time timestamp with time zone NOT NULL,
    open_at timestamp with time zone NOT NULL,
    close_at timestamp with time zone NOT NULL,
    geofence_radius double precision DEFAULT 50 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    qr_secret text NOT NULL,
    created_by uuid NOT NULL,
    venue_latitude double precision,
    venue_longitude double precision,
    location_accuracy double precision,
    CONSTRAINT attendance_sessions_open_close_check CHECK ((open_at < close_at)),
    CONSTRAINT attendance_sessions_time_check CHECK ((start_time < end_time))
);

ALTER TABLE ONLY public.attendance_sessions FORCE ROW LEVEL SECURITY;

--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id bigint NOT NULL,
    actor_id uuid,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    previous_state jsonb,
    new_state jsonb,
    ip_address text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ONLY public.audit_logs FORCE ROW LEVEL SECURITY;

--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;

--
-- Name: auth_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    event_type text NOT NULL,
    platform text NOT NULL,
    app_version text,
    user_agent_family text,
    device_class text,
    ip_hash text NOT NULL,
    raw_ip text,
    network_class text NOT NULL,
    failure_reason text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT auth_events_event_type_check CHECK ((event_type = ANY (ARRAY['LOGIN_SUCCESS'::text, 'LOGIN_FAILED'::text, 'REFRESH_FAILED'::text, 'REUSE_DETECTED'::text, 'LOGOUT'::text, 'SESSION_REVOKED'::text]))),
    CONSTRAINT auth_events_network_class_check CHECK ((network_class = ANY (ARRAY['campus'::text, 'off_campus'::text, 'unknown'::text]))),
    CONSTRAINT auth_events_platform_check CHECK ((platform = ANY (ARRAY['web'::text, 'mobile'::text])))
);

ALTER TABLE ONLY public.auth_events FORCE ROW LEVEL SECURITY;

--
-- Name: authorized_students; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.authorized_students (
    id uuid NOT NULL,
    normalized_email text NOT NULL,
    status public."DirectoryStatus" DEFAULT 'ACTIVE'::public."DirectoryStatus" NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone,
    created_by uuid,
    updated_by uuid
);

ALTER TABLE ONLY public.authorized_students FORCE ROW LEVEL SECURITY;

--
-- Name: award_project_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.award_project_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    award_id uuid NOT NULL,
    project_id uuid,
    external_project_url text,
    project_title_snapshot text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT check_award_project_link_target CHECK (((project_id IS NOT NULL) OR (external_project_url IS NOT NULL)))
);

--
-- Name: award_recipient_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.award_recipient_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    recipient_id uuid NOT NULL,
    user_id uuid,
    registration_id uuid,
    display_name_snapshot text NOT NULL,
    avatar_url_snapshot text,
    roll_number_snapshot text,
    team_role_snapshot text,
    is_authorized_exception boolean DEFAULT false NOT NULL,
    exception_reason text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: award_recipients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.award_recipients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    award_id uuid NOT NULL,
    recipient_type public."AwardRecipientType" NOT NULL,
    user_id uuid,
    registration_id uuid,
    team_id uuid,
    external_name text,
    external_details text,
    is_authorized_exception boolean DEFAULT false NOT NULL,
    exception_reason text,
    exception_authorized_by uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT check_recipient_type_consistency CHECK ((((recipient_type = 'INDIVIDUAL'::public."AwardRecipientType") AND (user_id IS NOT NULL) AND (registration_id IS NOT NULL) AND (team_id IS NULL) AND (external_name IS NULL)) OR ((recipient_type = 'TEAM'::public."AwardRecipientType") AND (team_id IS NOT NULL) AND (user_id IS NULL) AND (registration_id IS NULL) AND (external_name IS NULL)) OR ((recipient_type = 'EXTERNAL'::public."AwardRecipientType") AND (external_name IS NOT NULL) AND (user_id IS NULL) AND (registration_id IS NULL) AND (team_id IS NULL))))
);

--
-- Name: certificates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.certificates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    kind public."CertificateKind" NOT NULL,
    placement_label text,
    name_snapshot text NOT NULL,
    issued_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revoked_at timestamp(6) with time zone,
    revoked_by uuid,
    revoke_reason text
);

--
-- Name: check_ins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.check_ins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    registration_id uuid NOT NULL,
    method public."CheckInMethod" NOT NULL,
    by_user_id uuid NOT NULL,
    device_id text,
    client_time timestamp(6) with time zone,
    server_time timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    note text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: club_memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.club_memberships (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    club_id uuid NOT NULL,
    role public."ClubRole" NOT NULL,
    joined_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    title text,
    branch text
);

ALTER TABLE ONLY public.club_memberships FORCE ROW LEVEL SECURITY;

--
-- Name: clubs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clubs (
    id uuid NOT NULL,
    name text NOT NULL,
    description text,
    banner_url text,
    status public."ClubStatus" DEFAULT 'ACTIVE'::public."ClubStatus" NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone
);

ALTER TABLE ONLY public.clubs FORCE ROW LEVEL SECURITY;

--
-- Name: consumed_sse_tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consumed_sse_tickets (
    jti uuid NOT NULL,
    user_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: departments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.departments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: email_deliveries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_deliveries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    idempotency_key text NOT NULL,
    category text NOT NULL,
    recipient_email text NOT NULL,
    subject text NOT NULL,
    event_id uuid,
    registration_id uuid,
    payment_id uuid,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    provider_message_id text,
    last_error text,
    sent_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: event_audience_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_audience_batches (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: event_awards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_awards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    revision_id uuid NOT NULL,
    title text NOT NULL,
    award_type public."AwardType" DEFAULT 'RANKED_PLACEMENT'::public."AwardType" NOT NULL,
    placement integer,
    description text,
    prize_details text,
    display_order integer DEFAULT 0 NOT NULL,
    is_tied boolean DEFAULT false NOT NULL,
    tie_ranking_type public."TieRankingType",
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone,
    CONSTRAINT event_awards_placement_positive_check CHECK (((placement IS NULL) OR (placement > 0)))
);

--
-- Name: event_clubs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_clubs (
    event_id uuid NOT NULL,
    club_id uuid NOT NULL,
    is_primary boolean DEFAULT false NOT NULL
);

ALTER TABLE ONLY public.event_clubs FORCE ROW LEVEL SECURITY;

--
-- Name: event_feedback; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_feedback (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    rating integer NOT NULL,
    comment text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT event_feedback_rating_check CHECK (((rating >= 1) AND (rating <= 5)))
);

--
-- Name: event_form_fields; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_form_fields (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    field_definition_id uuid NOT NULL,
    is_required boolean DEFAULT true NOT NULL,
    "order" integer NOT NULL,
    form_id uuid
);

--
-- Name: event_forms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_forms (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    purpose public."FormPurpose" NOT NULL,
    title text NOT NULL,
    release_at timestamp(6) with time zone,
    close_at timestamp(6) with time zone,
    notified_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    published_at timestamp(6) with time zone DEFAULT NULL::timestamp with time zone
);

--
-- Name: event_registration_responses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_registration_responses (
    id uuid NOT NULL,
    event_registration_id uuid NOT NULL,
    field_definition_id uuid NOT NULL,
    value text NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    form_id uuid
);

--
-- Name: event_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_registrations (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    team_id uuid,
    registration_status public."RegistrationStatus" DEFAULT 'REGISTERED'::public."RegistrationStatus" NOT NULL,
    participation_role public."ParticipationRole" DEFAULT 'ATTENDEE'::public."ParticipationRole" NOT NULL,
    registered_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at timestamp with time zone,
    eligibility_scope_snapshot public."EventAudience",
    academic_batch_id_snapshot uuid,
    price_quoted_paise bigint DEFAULT 0 NOT NULL,
    waitlist_position integer,
    hold_expires_at timestamp(6) with time zone,
    ticket_code text,
    ticket_secret text,
    checked_in_at timestamp(6) with time zone,
    swag_claimed_at timestamp(6) with time zone,
    ticket_token text,
    CONSTRAINT event_registrations_price_nonneg_chk CHECK ((price_quoted_paise >= 0)),
    CONSTRAINT event_registrations_ticket_token_chk CHECK (((ticket_token IS NULL) OR (ticket_token ~ '^[a-z0-9]{32,64}$'::text))),
    CONSTRAINT event_registrations_waitlist_pos_chk CHECK (((waitlist_position IS NULL) OR (waitlist_position >= 1)))
);

ALTER TABLE ONLY public.event_registrations FORCE ROW LEVEL SECURITY;

--
-- Name: event_result_revisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_result_revisions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    result_set_id uuid NOT NULL,
    revision_number integer NOT NULL,
    status public."ResultRevisionStatus" DEFAULT 'DRAFT'::public."ResultRevisionStatus" NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_by uuid NOT NULL,
    published_at timestamp(6) with time zone,
    published_by uuid,
    correction_reason text,
    withdrawn_at timestamp(6) with time zone,
    withdrawn_by uuid,
    withdrawal_reason text,
    restored_at timestamp(6) with time zone,
    restored_by uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone
);

--
-- Name: event_result_sets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_result_sets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    status public."ResultLifecycleState" DEFAULT 'NOT_CONFIGURED'::public."ResultLifecycleState" NOT NULL,
    current_draft_revision_id uuid,
    active_published_revision_id uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone
);

--
-- Name: event_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_results (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    result_type public."CompetitionResult" NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: event_slug_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_slug_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    slug text NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: event_staff; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_staff (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    added_by uuid NOT NULL,
    can_checkin boolean DEFAULT false NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    can_swag boolean DEFAULT false NOT NULL,
    expires_at timestamp with time zone
);

--
-- Name: faq_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.faq_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    visible boolean DEFAULT true NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: fest_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fest_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    email text NOT NULL,
    user_id uuid,
    fest_role public."FestRole" NOT NULL,
    department_id uuid,
    phone_visible boolean DEFAULT true NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    can_manage_volunteers boolean DEFAULT false NOT NULL,
    can_checkin_dept boolean DEFAULT false NOT NULL,
    can_swag_dept boolean DEFAULT false NOT NULL
);

--
-- Name: fest_result_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fest_result_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    result_id uuid NOT NULL,
    placement integer,
    label text,
    user_id uuid,
    team_id uuid,
    points_awarded integer DEFAULT 0 NOT NULL,
    prize_note text,
    prize_handed_over boolean DEFAULT false NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    handover_at timestamp(6) with time zone,
    handover_by uuid,
    handover_note text
);

--
-- Name: fest_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fest_results (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    kind public."FestResultKind" NOT NULL,
    status public."FestResultStatus" DEFAULT 'DRAFT'::public."FestResultStatus" NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    published_by uuid,
    published_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: fests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    starts_at timestamp(6) with time zone NOT NULL,
    ends_at timestamp(6) with time zone NOT NULL,
    venue text NOT NULL,
    status public."FestStatus" DEFAULT 'DRAFT'::public."FestStatus" NOT NULL,
    theme jsonb DEFAULT '{}'::jsonb NOT NULL,
    about text,
    contact_email text,
    contact_phone text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: field_definitions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.field_definitions (
    id uuid NOT NULL,
    key text NOT NULL,
    label text NOT NULL,
    field_type public."FieldType" NOT NULL,
    options jsonb,
    is_reusable boolean DEFAULT true NOT NULL,
    created_by_club_id uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: hackathon_appeals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_appeals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    campus_id uuid NOT NULL,
    round text NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'OPEN'::text NOT NULL,
    resolution text,
    submitted_by uuid,
    resolved_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hackathon_appeals_reason_check CHECK (((char_length(btrim(reason)) >= 10) AND (char_length(btrim(reason)) <= 1200))),
    CONSTRAINT hackathon_appeals_round_check CHECK ((round = ANY (ARRAY['ROUND_1_PPT'::text, 'ROUND_2_FINAL'::text]))),
    CONSTRAINT hackathon_appeals_status_check CHECK ((status = ANY (ARRAY['OPEN'::text, 'REVIEWING'::text, 'RESOLVED'::text, 'REJECTED'::text])))
);

--
-- Name: hackathon_broadcasts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_broadcasts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    edition_id uuid NOT NULL,
    campus_id uuid,
    audience text NOT NULL,
    subject text NOT NULL,
    body text NOT NULL,
    channels text[] DEFAULT ARRAY['IN_APP'::text, 'EMAIL'::text] NOT NULL,
    recipient_count integer DEFAULT 0 NOT NULL,
    sent_by uuid,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    job_id uuid,
    CONSTRAINT hackathon_broadcasts_audience_check CHECK ((audience = ANY (ARRAY['ALL_REGISTERED'::text, 'NO_PPT_YET'::text, 'R1_SUBMITTED'::text, 'SHORTLISTED'::text, 'R2_CONFIRMED'::text, 'NOT_FINAL_SUBMITTED'::text, 'WINNERS'::text, 'JUDGES'::text, 'MENTORS'::text, 'LOCAL_STAFF'::text]))),
    CONSTRAINT hackathon_broadcasts_body_check CHECK (((char_length(btrim(body)) >= 3) AND (char_length(btrim(body)) <= 4000))),
    CONSTRAINT hackathon_broadcasts_subject_check CHECK (((char_length(btrim(subject)) >= 3) AND (char_length(btrim(subject)) <= 160)))
);

--
-- Name: hackathon_campuses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_campuses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    edition_id uuid NOT NULL,
    event_id uuid NOT NULL,
    code text NOT NULL,
    display_name text NOT NULL,
    email_domains text[] DEFAULT '{}'::text[] NOT NULL,
    is_outstation boolean DEFAULT true NOT NULL,
    shortlist_target_min integer DEFAULT 10 NOT NULL,
    shortlist_target_max integer DEFAULT 15 NOT NULL,
    waitlist_limit integer DEFAULT 5 NOT NULL,
    hackathon_starts_at timestamp with time zone,
    hackathon_ends_at timestamp with time zone,
    current_phase text DEFAULT 'REGISTRATION'::text NOT NULL,
    phase_started_at timestamp with time zone,
    phase_ends_at timestamp with time zone,
    phase_paused_at timestamp with time zone,
    phase_paused_remaining_sec integer,
    require_shortlist_for_checkin boolean DEFAULT true NOT NULL,
    ps_locked boolean DEFAULT false NOT NULL,
    lead_user_id uuid,
    faculty_user_id uuid,
    rep_user_id uuid,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    no_award_reason text,
    CONSTRAINT hackathon_campuses_check CHECK ((shortlist_target_max >= shortlist_target_min)),
    CONSTRAINT hackathon_campuses_code_check CHECK ((code ~ '^[a-z0-9_-]+$'::text)),
    CONSTRAINT hackathon_campuses_current_phase_check CHECK ((current_phase = ANY (ARRAY['REGISTRATION'::text, 'R1_SUBMISSION'::text, 'R1_EVAL'::text, 'SHORTLISTED'::text, 'CHECKIN'::text, 'OPENING'::text, 'PS_BRIEFING'::text, 'HACKING'::text, 'FINAL_SUBMISSION'::text, 'DEMOS'::text, 'JUDGING'::text, 'COMPLETED'::text]))),
    CONSTRAINT hackathon_campuses_display_name_check CHECK (((char_length(btrim(display_name)) >= 2) AND (char_length(btrim(display_name)) <= 100))),
    CONSTRAINT hackathon_campuses_shortlist_target_min_check CHECK ((shortlist_target_min >= 1)),
    CONSTRAINT hackathon_campuses_waitlist_limit_check CHECK ((waitlist_limit >= 0))
);

--
-- Name: hackathon_editions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_editions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    theme text DEFAULT 'Agentic AI'::text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    team_min integer DEFAULT 3 NOT NULL,
    team_max integer DEFAULT 4 NOT NULL,
    reg_opens_at timestamp with time zone,
    reg_closes_at timestamp with time zone,
    r1_opens_at timestamp with time zone,
    r1_closes_at timestamp with time zone,
    r1_eval_opens_at timestamp with time zone,
    r1_eval_closes_at timestamp with time zone,
    r2_confirm_by timestamp with time zone,
    logistics_cutoff_at timestamp with time zone,
    allow_late_r1 boolean DEFAULT false NOT NULL,
    blind_judging_r1 boolean DEFAULT true NOT NULL,
    blind_judging_r2 boolean DEFAULT false NOT NULL,
    appeal_window_minutes integer DEFAULT 120 NOT NULL,
    third_judge_diff_threshold numeric(5,2) DEFAULT 20.00 NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    auto_advance boolean DEFAULT true NOT NULL,
    CONSTRAINT hackathon_editions_appeal_window_minutes_check CHECK ((appeal_window_minutes >= 0)),
    CONSTRAINT hackathon_editions_check CHECK ((team_max >= team_min)),
    CONSTRAINT hackathon_editions_check1 CHECK ((reg_opens_at < reg_closes_at)),
    CONSTRAINT hackathon_editions_check2 CHECK ((r1_opens_at < r1_closes_at)),
    CONSTRAINT hackathon_editions_check3 CHECK ((r1_eval_opens_at < r1_eval_closes_at)),
    CONSTRAINT hackathon_editions_name_check CHECK (((char_length(btrim(name)) >= 3) AND (char_length(btrim(name)) <= 160))),
    CONSTRAINT hackathon_editions_slug_check CHECK ((slug ~ '^[a-z0-9-]+$'::text)),
    CONSTRAINT hackathon_editions_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'ACTIVE'::text, 'ARCHIVED'::text]))),
    CONSTRAINT hackathon_editions_team_min_check CHECK ((team_min >= 1)),
    CONSTRAINT hackathon_editions_third_judge_diff_threshold_check CHECK ((third_judge_diff_threshold > (0)::numeric))
);

--
-- Name: hackathon_evaluation_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_evaluation_changes (
    id bigint NOT NULL,
    evaluation_id uuid NOT NULL,
    field text NOT NULL,
    before_value text,
    after_value text,
    reason text,
    changed_by uuid,
    changed_by_email text,
    changed_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: hackathon_evaluation_changes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_evaluation_changes ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.hackathon_evaluation_changes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: hackathon_evaluations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_evaluations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    rubric_id uuid NOT NULL,
    campus_id uuid NOT NULL,
    team_id uuid NOT NULL,
    round text NOT NULL,
    judge_user_id uuid NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    criterion_scores jsonb DEFAULT '{}'::jsonb NOT NULL,
    weighted_total numeric(6,2),
    eligibility_pass boolean,
    overall_comment text DEFAULT ''::text NOT NULL,
    private_organizer_note text DEFAULT ''::text NOT NULL,
    submitted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    revision integer DEFAULT 0 NOT NULL,
    CONSTRAINT hackathon_evaluations_round_check CHECK ((round = ANY (ARRAY['ROUND_1_PPT'::text, 'ROUND_2_FINAL'::text]))),
    CONSTRAINT hackathon_evaluations_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'SUBMITTED'::text, 'REOPENED'::text, 'LOCKED'::text])))
);

--
-- Name: hackathon_judge_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_judge_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    edition_id uuid NOT NULL,
    campus_id uuid NOT NULL,
    round text NOT NULL,
    user_id uuid NOT NULL,
    panel_id uuid,
    is_backup boolean DEFAULT false NOT NULL,
    coi_declared boolean DEFAULT false NOT NULL,
    coi_has_conflict boolean DEFAULT false NOT NULL,
    coi_note text,
    coi_declared_at timestamp with time zone,
    active boolean DEFAULT true NOT NULL,
    assigned_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hackathon_judge_assignments_round_check CHECK ((round = ANY (ARRAY['ROUND_1_PPT'::text, 'ROUND_2_FINAL'::text])))
);

--
-- Name: hackathon_judge_team_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_judge_team_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campus_id uuid NOT NULL,
    round text NOT NULL,
    judge_user_id uuid NOT NULL,
    team_id uuid NOT NULL,
    status text DEFAULT 'ASSIGNED'::text NOT NULL,
    excluded_due_to_coi boolean DEFAULT false NOT NULL,
    coi_reason text,
    is_third_judge boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    assignment_id uuid NOT NULL,
    CONSTRAINT hackathon_judge_team_assignments_round_check CHECK ((round = ANY (ARRAY['ROUND_1_PPT'::text, 'ROUND_2_FINAL'::text]))),
    CONSTRAINT hackathon_judge_team_assignments_status_check CHECK ((status = ANY (ARRAY['ASSIGNED'::text, 'DRAFT'::text, 'SUBMITTED'::text, 'LOCKED'::text, 'CONFLICT'::text])))
);

--
-- Name: hackathon_judging_panels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_judging_panels (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campus_id uuid NOT NULL,
    name text NOT NULL,
    room text DEFAULT ''::text NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hackathon_judging_panels_name_check CHECK (((char_length(btrim(name)) >= 2) AND (char_length(btrim(name)) <= 80)))
);

--
-- Name: hackathon_meal_claims; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_meal_claims (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slot_id uuid NOT NULL,
    registration_id uuid NOT NULL,
    claimed_by uuid,
    claimed_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: hackathon_meal_slots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_meal_slots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campus_id uuid NOT NULL,
    code text NOT NULL,
    label text NOT NULL,
    opens_at timestamp with time zone,
    closes_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hackathon_meal_slots_code_check CHECK ((code ~ '^[a-z0-9_-]+$'::text)),
    CONSTRAINT hackathon_meal_slots_label_check CHECK (((char_length(btrim(label)) >= 2) AND (char_length(btrim(label)) <= 80)))
);

--
-- Name: hackathon_mentor_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_mentor_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campus_id uuid NOT NULL,
    team_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    category text NOT NULL,
    summary text NOT NULL,
    table_location text DEFAULT ''::text NOT NULL,
    priority text DEFAULT 'NORMAL'::text NOT NULL,
    status text DEFAULT 'OPEN'::text NOT NULL,
    mentor_user_id uuid,
    claimed_at timestamp with time zone,
    resolved_at timestamp with time zone,
    resolution_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hackathon_mentor_requests_category_check CHECK ((category = ANY (ARRAY['ARCHITECTURE'::text, 'API_CLOUD'::text, 'AGENT_FRAMEWORK'::text, 'DEBUGGING'::text, 'PITCH'::text, 'OTHER'::text]))),
    CONSTRAINT hackathon_mentor_requests_priority_check CHECK ((priority = ANY (ARRAY['LOW'::text, 'NORMAL'::text, 'HIGH'::text]))),
    CONSTRAINT hackathon_mentor_requests_status_check CHECK ((status = ANY (ARRAY['OPEN'::text, 'CLAIMED'::text, 'IN_PROGRESS'::text, 'RESOLVED'::text, 'CANCELLED'::text]))),
    CONSTRAINT hackathon_mentor_requests_summary_check CHECK (((char_length(btrim(summary)) >= 4) AND (char_length(btrim(summary)) <= 400)))
);

--
-- Name: hackathon_participants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_participants (
    edition_id uuid NOT NULL,
    user_id uuid NOT NULL,
    campus_id uuid NOT NULL,
    roll_no text,
    phone text DEFAULT ''::text NOT NULL,
    verified_at timestamp with time zone,
    verified_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    registration_id uuid,
    CONSTRAINT hackathon_participants_roll_no_check CHECK (((char_length(btrim(roll_no)) >= 2) AND (char_length(btrim(roll_no)) <= 40)))
);

--
-- Name: hackathon_problem_statements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_problem_statements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    edition_id uuid NOT NULL,
    code text NOT NULL,
    domain text NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    demo_test text DEFAULT ''::text NOT NULL,
    expected_capabilities text[] DEFAULT '{}'::text[] NOT NULL,
    api_guidelines text DEFAULT ''::text NOT NULL,
    max_teams_per_campus integer,
    active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hackathon_problem_statements_code_check CHECK (((char_length(btrim(code)) >= 2) AND (char_length(btrim(code)) <= 30))),
    CONSTRAINT hackathon_problem_statements_domain_check CHECK (((char_length(btrim(domain)) >= 2) AND (char_length(btrim(domain)) <= 100))),
    CONSTRAINT hackathon_problem_statements_max_teams_per_campus_check CHECK (((max_teams_per_campus IS NULL) OR (max_teams_per_campus > 0))),
    CONSTRAINT hackathon_problem_statements_title_check CHECK (((char_length(btrim(title)) >= 3) AND (char_length(btrim(title)) <= 160)))
);

--
-- Name: hackathon_rep_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_rep_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campus_id uuid NOT NULL,
    author_user_id uuid NOT NULL,
    report_type text NOT NULL,
    severity text DEFAULT 'INFO'::text NOT NULL,
    checklist jsonb DEFAULT '{}'::jsonb NOT NULL,
    summary text NOT NULL,
    resolution text,
    status text DEFAULT 'OPEN'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hackathon_rep_reports_report_type_check CHECK ((report_type = ANY (ARRAY['PRE_EVENT_CHECKLIST'::text, 'LIVE_CHECKIN'::text, 'DEVIATION_ESCALATION'::text, 'WINNER_VERIFICATION'::text, 'POST_EVENT_REPORT'::text]))),
    CONSTRAINT hackathon_rep_reports_severity_check CHECK ((severity = ANY (ARRAY['INFO'::text, 'LOW'::text, 'MEDIUM'::text, 'HIGH'::text, 'CRITICAL'::text]))),
    CONSTRAINT hackathon_rep_reports_status_check CHECK ((status = ANY (ARRAY['OPEN'::text, 'ACKNOWLEDGED'::text, 'RESOLVED'::text, 'SUBMITTED'::text]))),
    CONSTRAINT hackathon_rep_reports_summary_check CHECK (((char_length(btrim(summary)) >= 3) AND (char_length(btrim(summary)) <= 2000)))
);

--
-- Name: hackathon_rubric_criteria; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_rubric_criteria (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    rubric_id uuid NOT NULL,
    code text NOT NULL,
    label text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    level_descriptions text[] DEFAULT '{}'::text[] NOT NULL,
    weight_pct numeric(5,2) NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    CONSTRAINT hackathon_rubric_criteria_code_check CHECK ((code ~ '^[a-z0-9_]+$'::text)),
    CONSTRAINT hackathon_rubric_criteria_label_check CHECK (((char_length(btrim(label)) >= 2) AND (char_length(btrim(label)) <= 120))),
    CONSTRAINT hackathon_rubric_criteria_weight_pct_check CHECK (((weight_pct > (0)::numeric) AND (weight_pct <= (100)::numeric)))
);

--
-- Name: hackathon_rubrics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_rubrics (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    edition_id uuid NOT NULL,
    round text NOT NULL,
    name text NOT NULL,
    eligibility_rule text DEFAULT ''::text NOT NULL,
    eligibility_short text DEFAULT ''::text NOT NULL,
    max_score integer DEFAULT 5 NOT NULL,
    total_marks integer DEFAULT 100 NOT NULL,
    tie_break_keys text[] DEFAULT '{}'::text[] NOT NULL,
    locked boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hackathon_rubrics_max_score_check CHECK (((max_score >= 1) AND (max_score <= 10))),
    CONSTRAINT hackathon_rubrics_name_check CHECK (((char_length(btrim(name)) >= 3) AND (char_length(btrim(name)) <= 140))),
    CONSTRAINT hackathon_rubrics_round_check CHECK ((round = ANY (ARRAY['ROUND_1_PPT'::text, 'ROUND_2_FINAL'::text]))),
    CONSTRAINT hackathon_rubrics_total_marks_check CHECK ((total_marks > 0))
);

--
-- Name: hackathon_submissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_submissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    edition_id uuid NOT NULL,
    campus_id uuid NOT NULL,
    round text NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    problem_summary text DEFAULT ''::text NOT NULL,
    target_users text DEFAULT ''::text NOT NULL,
    solution_summary text DEFAULT ''::text NOT NULL,
    agentic_approach text DEFAULT ''::text NOT NULL,
    architecture_notes text DEFAULT ''::text NOT NULL,
    tech_stack text[] DEFAULT '{}'::text[] NOT NULL,
    impact_feasibility text DEFAULT ''::text NOT NULL,
    assumptions text DEFAULT ''::text NOT NULL,
    external_deck_url text,
    repo_url text,
    commit_sha text,
    demo_url text,
    video_url text,
    final_deck_url text,
    third_party_apis_used text DEFAULT ''::text NOT NULL,
    setup_instructions text DEFAULT ''::text NOT NULL,
    submitted_by uuid,
    submitted_at timestamp with time zone,
    is_late boolean DEFAULT false NOT NULL,
    late_override_by uuid,
    late_override_reason text,
    checklist_complete boolean DEFAULT false NOT NULL,
    locked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    late_allowed_until timestamp with time zone,
    CONSTRAINT hackathon_submissions_demo_url_check CHECK (((demo_url IS NULL) OR (demo_url = ''::text) OR (demo_url ~~ 'https://%'::text))),
    CONSTRAINT hackathon_submissions_external_deck_url_check CHECK (((external_deck_url IS NULL) OR (external_deck_url = ''::text) OR (external_deck_url ~~ 'https://%'::text))),
    CONSTRAINT hackathon_submissions_final_deck_url_check CHECK (((final_deck_url IS NULL) OR (final_deck_url = ''::text) OR (final_deck_url ~~ 'https://%'::text))),
    CONSTRAINT hackathon_submissions_repo_url_check CHECK (((repo_url IS NULL) OR (repo_url = ''::text) OR (repo_url ~~ 'https://%'::text))),
    CONSTRAINT hackathon_submissions_round_check CHECK ((round = ANY (ARRAY['ROUND_1_PPT'::text, 'ROUND_2_FINAL'::text]))),
    CONSTRAINT hackathon_submissions_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'SUBMITTED'::text, 'LOCKED'::text, 'LATE'::text, 'FLAGGED'::text]))),
    CONSTRAINT hackathon_submissions_video_url_check CHECK (((video_url IS NULL) OR (video_url = ''::text) OR (video_url ~~ 'https://%'::text)))
);

--
-- Name: hackathon_team_meta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_team_meta (
    team_id uuid NOT NULL,
    edition_id uuid NOT NULL,
    campus_id uuid NOT NULL,
    problem_statement_id uuid,
    ps_selected_at timestamp with time zone,
    ps_locked boolean DEFAULT false NOT NULL,
    track_status text DEFAULT 'FORMING'::text NOT NULL,
    direct_entry_reason text,
    direct_entry_approved_by uuid,
    direct_entry_approved_at timestamp with time zone,
    dq_reason text,
    dq_campus_approved_by uuid,
    dq_central_approved_by uuid,
    r2_confirmed_at timestamp with time zone,
    r2_confirmed_by uuid,
    demo_slot_order integer,
    demo_starts_at timestamp with time zone,
    demo_ends_at timestamp with time zone,
    demo_room text,
    demo_panel_id uuid,
    id_verified_at timestamp with time zone,
    id_verified_by uuid,
    api_credit_ref text,
    api_credit_issued_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    reserve_until timestamp with time zone,
    CONSTRAINT hackathon_team_meta_track_status_check CHECK ((track_status = ANY (ARRAY['FORMING'::text, 'REGISTERED'::text, 'R1_SUBMITTED'::text, 'BYPASSED_DIRECT'::text, 'SHORTLISTED'::text, 'WAITLISTED'::text, 'R2_CONFIRMED'::text, 'R2_DECLINED'::text, 'R2_CHECKED_IN'::text, 'FINAL_SUBMITTED'::text, 'DISQUALIFIED'::text, 'WINNER'::text])))
);

--
-- Name: hackathon_twists; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_twists (
    campus_id uuid NOT NULL,
    title text DEFAULT 'Hack Day Twist'::text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    release_at timestamp with time zone NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

--
-- Name: hackathon_winner_logistics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_winner_logistics (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    edition_id uuid NOT NULL,
    campus_id uuid NOT NULL,
    team_id uuid NOT NULL,
    verification_status text DEFAULT 'PENDING'::text NOT NULL,
    tekron_pass_status text DEFAULT 'PENDING'::text NOT NULL,
    accommodation_required boolean DEFAULT true NOT NULL,
    accommodation_status text DEFAULT 'PENDING'::text NOT NULL,
    accommodation_details text DEFAULT ''::text NOT NULL,
    travel_support_approved boolean DEFAULT false NOT NULL,
    travel_status text DEFAULT 'NOT_INCLUDED'::text NOT NULL,
    arrival_at timestamp with time zone,
    departure_at timestamp with time zone,
    arrival_mode text,
    pnr_ref text,
    emergency_contact_name text DEFAULT ''::text NOT NULL,
    emergency_contact_phone text DEFAULT ''::text NOT NULL,
    showcase_opt_in boolean DEFAULT false NOT NULL,
    showcase_slot text,
    verified_by uuid,
    verified_at timestamp with time zone,
    locked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hackathon_winner_logistics_accommodation_status_check CHECK ((accommodation_status = ANY (ARRAY['N_A'::text, 'PENDING'::text, 'CONFIRMED'::text, 'CANCELLED'::text]))),
    CONSTRAINT hackathon_winner_logistics_tekron_pass_status_check CHECK ((tekron_pass_status = ANY (ARRAY['PENDING'::text, 'ALLOCATED'::text, 'ISSUED'::text]))),
    CONSTRAINT hackathon_winner_logistics_travel_status_check CHECK ((travel_status = ANY (ARRAY['NOT_INCLUDED'::text, 'PENDING'::text, 'BOOKED'::text, 'CONFIRMED'::text]))),
    CONSTRAINT hackathon_winner_logistics_verification_status_check CHECK ((verification_status = ANY (ARRAY['PENDING'::text, 'DOCS_SUBMITTED'::text, 'VERIFIED'::text, 'ISSUE'::text])))
);

--
-- Name: hackathon_winner_member_docs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hackathon_winner_member_docs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    logistics_id uuid NOT NULL,
    user_id uuid NOT NULL,
    id_doc_url text,
    verified_full_name text DEFAULT ''::text NOT NULL,
    phone text DEFAULT ''::text NOT NULL,
    roll_no text DEFAULT ''::text NOT NULL,
    tshirt_size text,
    dietary_note text,
    verified boolean DEFAULT false NOT NULL,
    CONSTRAINT hackathon_winner_member_docs_id_doc_url_check CHECK (((id_doc_url IS NULL) OR (id_doc_url = ''::text) OR (id_doc_url ~~ 'https://%'::text)))
);

--
-- Name: issue_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.issue_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    reporter_id uuid NOT NULL,
    department_id uuid,
    body text NOT NULL,
    status text DEFAULT 'OPEN'::text NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind text NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    run_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    locked_at timestamp(6) with time zone,
    status public."JobStatus" DEFAULT 'PENDING'::public."JobStatus" NOT NULL,
    last_error text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    lease_token uuid
);

--
-- Name: leadership_handover_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leadership_handover_requests (
    id uuid NOT NULL,
    club_id uuid NOT NULL,
    initiated_by uuid NOT NULL,
    successor_id uuid NOT NULL,
    faculty_mentor_id uuid,
    status public."HandoverStatus" DEFAULT 'PENDING'::public."HandoverStatus" NOT NULL,
    initiated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    reviewed_at timestamp with time zone,
    review_notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ONLY public.leadership_handover_requests FORCE ROW LEVEL SECURITY;

--
-- Name: mobile_auth_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mobile_auth_codes (
    code character varying(64) NOT NULL,
    payload jsonb NOT NULL,
    expires_at timestamp(6) with time zone NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ONLY public.mobile_auth_codes FORCE ROW LEVEL SECURITY;

--
-- Name: notification_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_jobs (
    id uuid NOT NULL,
    status public."NotificationJobStatus" DEFAULT 'PENDING'::public."NotificationJobStatus" NOT NULL,
    payload jsonb NOT NULL,
    priority text DEFAULT 'NORMAL'::text NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 4 NOT NULL,
    available_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    locked_at timestamp with time zone,
    worker_id text,
    idempotency_key text NOT NULL,
    last_error text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ticket_ids jsonb
);

ALTER TABLE ONLY public.notification_jobs FORCE ROW LEVEL SECURITY;

--
-- Name: notification_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_preferences (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    push_enabled boolean DEFAULT true NOT NULL,
    event_reminders boolean DEFAULT true NOT NULL,
    club_announcements boolean DEFAULT true NOT NULL,
    attendance_alerts boolean DEFAULT true NOT NULL
);

ALTER TABLE ONLY public.notification_preferences FORCE ROW LEVEL SECURITY;

--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    type text NOT NULL,
    read_at timestamp with time zone,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    delivered_at timestamp with time zone,
    delivery_failed_at timestamp with time zone,
    delivery_error text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    idempotency_key text
);

ALTER TABLE ONLY public.notifications FORCE ROW LEVEL SECURITY;

--
-- Name: organisations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organisations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    normalized_name text NOT NULL,
    alias_of_id uuid,
    hidden boolean DEFAULT false NOT NULL,
    use_count integer DEFAULT 1 NOT NULL,
    created_by uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: organiser_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organiser_posts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    author_id uuid NOT NULL,
    body text NOT NULL,
    pinned boolean DEFAULT false NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: participant_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.participant_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    organisation_id uuid,
    organisation_raw text,
    phone text NOT NULL,
    year_or_role text,
    terms_version integer DEFAULT 1 NOT NULL,
    terms_accepted_at timestamp(6) with time zone,
    is_internal boolean DEFAULT false NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    public_token text DEFAULT encode(public.gen_random_bytes(16), 'hex'::text) NOT NULL,
    photo_url text,
    branch text,
    academic_year text,
    bio text,
    skills text[] DEFAULT '{}'::text[] NOT NULL,
    interests text[] DEFAULT '{}'::text[] NOT NULL,
    instagram_url text,
    linkedin_url text,
    github_url text,
    portfolio_url text,
    CONSTRAINT participant_profiles_academic_year_chk CHECK (((academic_year IS NULL) OR (length(academic_year) <= 40))),
    CONSTRAINT participant_profiles_bio_chk CHECK (((bio IS NULL) OR (length(bio) <= 280))),
    CONSTRAINT participant_profiles_branch_chk CHECK (((branch IS NULL) OR (length(branch) <= 80))),
    CONSTRAINT participant_profiles_github_url_chk CHECK (((github_url IS NULL) OR ((length(github_url) <= 300) AND (github_url ~* '^https://'::text)))),
    CONSTRAINT participant_profiles_instagram_url_chk CHECK (((instagram_url IS NULL) OR ((length(instagram_url) <= 300) AND (instagram_url ~* '^https://'::text)))),
    CONSTRAINT participant_profiles_interests_chk CHECK (public.tekron_valid_profile_tags(interests)),
    CONSTRAINT participant_profiles_linkedin_url_chk CHECK (((linkedin_url IS NULL) OR ((length(linkedin_url) <= 300) AND (linkedin_url ~* '^https://'::text)))),
    CONSTRAINT participant_profiles_photo_url_chk CHECK (((photo_url IS NULL) OR ((length(photo_url) <= 500) AND (photo_url ~* '^https://'::text)))),
    CONSTRAINT participant_profiles_portfolio_url_chk CHECK (((portfolio_url IS NULL) OR ((length(portfolio_url) <= 300) AND (portfolio_url ~* '^https?://'::text)))),
    CONSTRAINT participant_profiles_public_token_chk CHECK ((public_token ~ '^[a-z0-9_-]{22,64}$'::text)),
    CONSTRAINT participant_profiles_skills_chk CHECK (public.tekron_valid_profile_tags(skills))
);

--
-- Name: payment_order_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_order_reservations (
    registration_id uuid NOT NULL,
    receipt uuid DEFAULT gen_random_uuid() NOT NULL,
    idempotency_key text NOT NULL,
    amount_paise bigint NOT NULL,
    gateway text NOT NULL,
    is_test boolean NOT NULL,
    created_at timestamp(6) with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_order_reservations_amount_paise_check CHECK ((amount_paise > 0))
);

--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    registration_id uuid NOT NULL,
    gateway text NOT NULL,
    gateway_order_id text NOT NULL,
    gateway_payment_id text,
    amount_paise bigint NOT NULL,
    is_test boolean DEFAULT false NOT NULL,
    status public."PaymentStatus" DEFAULT 'CREATED'::public."PaymentStatus" NOT NULL,
    idempotency_key text NOT NULL,
    webhook_event_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    raw jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    gateway_refund_id text,
    refund_reason text,
    refund_error text,
    CONSTRAINT payments_amount_paise_positive_chk CHECK ((amount_paise > 0))
);

--
-- Name: points_ledger; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.points_ledger (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    source public."PointsSource" NOT NULL,
    points integer NOT NULL,
    result_id uuid,
    reason text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: project_contributors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_contributors (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    user_id uuid,
    invited_email text,
    role text NOT NULL,
    status public."ContributorStatus" DEFAULT 'PENDING'::public."ContributorStatus" NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone
);

--
-- Name: project_likes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_likes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: project_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    type public."ProjectLinkType" NOT NULL,
    label text,
    url text NOT NULL,
    "order" integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: project_moderation_actions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_moderation_actions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action public."ModerationActionType" NOT NULL,
    reason text NOT NULL,
    metadata jsonb,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: project_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    reporter_id uuid,
    reason public."ReportReason" NOT NULL,
    details text,
    status public."ReportStatus" DEFAULT 'PENDING'::public."ReportStatus" NOT NULL,
    resolution_notes text,
    resolved_by_id uuid,
    resolved_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: project_slug_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_slug_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    slug text NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: projects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.projects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    title text NOT NULL,
    slug text NOT NULL,
    tagline text NOT NULL,
    description text NOT NULL,
    problem_statement text,
    solution text,
    implementation_details text,
    personal_contribution text,
    whats_next text,
    category text NOT NULL,
    tags text[] DEFAULT ARRAY[]::text[] NOT NULL,
    project_type public."ProjectType" DEFAULT 'PERSONAL'::public."ProjectType" NOT NULL,
    development_status public."ProjectStatus" DEFAULT 'IN_PROGRESS'::public."ProjectStatus" NOT NULL,
    visibility public."ProjectVisibility" DEFAULT 'DRAFT'::public."ProjectVisibility" NOT NULL,
    published_at timestamp(6) with time zone,
    cover_image_url text NOT NULL,
    gallery_image_urls text[] DEFAULT ARRAY[]::text[] NOT NULL,
    like_count integer DEFAULT 0 NOT NULL,
    view_count integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone,
    deleted_at timestamp(6) with time zone
);

--
-- Name: public_profiles; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.public_profiles AS
 SELECT id,
    full_name,
    avatar_url,
    global_role,
    created_at,
    updated_at,
    deleted_at
   FROM public.users;

--
-- Name: student_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.student_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    slug text NOT NULL,
    headline text,
    bio text,
    skills text[] DEFAULT ARRAY[]::text[] NOT NULL,
    interests text[] DEFAULT ARRAY[]::text[] NOT NULL,
    external_links jsonb DEFAULT '[]'::jsonb NOT NULL,
    section_visibility jsonb DEFAULT '{"bio": false, "clubs": false, "links": false, "avatar": true, "skills": false, "academic": true, "identity": true, "projects": false, "achievements": false}'::jsonb NOT NULL,
    directory_listed boolean DEFAULT true NOT NULL,
    settings_version integer DEFAULT 1 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT student_profiles_section_visibility_valid CHECK (public.validate_section_visibility(section_visibility))
);

--
-- Name: user_academic_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_academic_profiles (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    assignment_source public."AssignmentSource" NOT NULL,
    assigned_by uuid,
    assigned_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone
);

ALTER TABLE ONLY public.user_academic_profiles FORCE ROW LEVEL SECURITY;

--
-- Name: public_student_profiles_view; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.public_student_profiles_view AS
 SELECT sp.id AS profile_id,
    sp.user_id,
    sp.slug,
        CASE
            WHEN (COALESCE(((sp.section_visibility ->> 'bio'::text))::boolean, false) IS TRUE) THEN sp.headline
            ELSE NULL::text
        END AS headline,
        CASE
            WHEN (COALESCE(((sp.section_visibility ->> 'bio'::text))::boolean, false) IS TRUE) THEN sp.bio
            ELSE NULL::text
        END AS bio,
        CASE
            WHEN (COALESCE(((sp.section_visibility ->> 'skills'::text))::boolean, false) IS TRUE) THEN sp.skills
            ELSE ARRAY[]::text[]
        END AS skills,
        CASE
            WHEN (COALESCE(((sp.section_visibility ->> 'skills'::text))::boolean, false) IS TRUE) THEN sp.interests
            ELSE ARRAY[]::text[]
        END AS interests,
        CASE
            WHEN (COALESCE(COALESCE(((sp.section_visibility ->> 'links'::text))::boolean, ((sp.section_visibility ->> 'external_links'::text))::boolean), false) IS TRUE) THEN sp.external_links
            ELSE '[]'::jsonb
        END AS external_links,
    sp.section_visibility,
    sp.directory_listed,
    sp.settings_version,
    sp.created_at,
    sp.updated_at,
        CASE
            WHEN (COALESCE(COALESCE(((sp.section_visibility ->> 'identity'::text))::boolean, ((sp.section_visibility ->> 'name'::text))::boolean), true) IS TRUE) THEN u.full_name
            ELSE NULL::text
        END AS full_name,
        CASE
            WHEN ((COALESCE(((sp.section_visibility ->> 'avatar'::text))::boolean, true) IS TRUE) AND (COALESCE(((sp.section_visibility ->> 'avatar_url'::text))::boolean, true) IS TRUE)) THEN u.avatar_url
            ELSE NULL::text
        END AS avatar_url,
        CASE
            WHEN (COALESCE(((sp.section_visibility ->> 'academic'::text))::boolean, true) IS TRUE) THEN b.graduation_year
            ELSE NULL::integer
        END AS graduation_year,
    ap.batch_id,
        CASE
            WHEN (COALESCE(((sp.section_visibility ->> 'academic'::text))::boolean, true) IS TRUE) THEN prog.name
            ELSE NULL::text
        END AS program_name,
        CASE
            WHEN (COALESCE(((sp.section_visibility ->> 'academic'::text))::boolean, true) IS TRUE) THEN prog.code
            ELSE NULL::text
        END AS program_code,
        CASE
            WHEN (COALESCE(((sp.section_visibility ->> 'academic'::text))::boolean, true) IS TRUE) THEN b.admission_year
            ELSE NULL::integer
        END AS admission_year
   FROM ((((public.student_profiles sp
     JOIN public.users u ON ((u.id = sp.user_id)))
     LEFT JOIN public.user_academic_profiles ap ON ((ap.user_id = sp.user_id)))
     LEFT JOIN public.academic_batches b ON ((b.id = ap.batch_id)))
     LEFT JOIN public.academic_programs prog ON ((prog.id = b.program_id)))
  WHERE ((u.deleted_at IS NULL) AND (u.global_role = 'STUDENT'::public."GlobalRole") AND (sp.directory_listed = true));

--
-- Name: push_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_tokens (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    device_id text NOT NULL,
    expo_token text NOT NULL,
    platform text NOT NULL,
    last_seen_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone
);

ALTER TABLE ONLY public.push_tokens FORCE ROW LEVEL SECURITY;

--
-- Name: rate_limit_overrides; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rate_limit_overrides (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    subject_type text NOT NULL,
    subject text NOT NULL,
    mode text NOT NULL,
    custom_max integer,
    expires_at timestamp(6) with time zone NOT NULL,
    reason text NOT NULL,
    created_by uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT rate_limit_overrides_mode_check CHECK ((mode = ANY (ARRAY['block'::text, 'allow'::text, 'custom_max'::text]))),
    CONSTRAINT rate_limit_overrides_subject_type_check CHECK ((subject_type = ANY (ARRAY['user'::text, 'ip'::text])))
);

ALTER TABLE ONLY public.rate_limit_overrides FORCE ROW LEVEL SECURITY;

--
-- Name: rate_limit_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rate_limit_settings (
    bucket text NOT NULL,
    max_total integer NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    updated_by uuid,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ONLY public.rate_limit_settings FORCE ROW LEVEL SECURITY;

--
-- Name: refresh_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refresh_tokens (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    family_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    user_agent text,
    ip_address text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ONLY public.refresh_tokens FORCE ROW LEVEL SECURITY;

--
-- Name: registration_intents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.registration_intents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid,
    action text NOT NULL,
    registration_type public."RegistrationType" NOT NULL,
    status text DEFAULT 'AWAITING_AUTH'::text NOT NULL,
    team_name text,
    registration_id uuid,
    expires_at timestamp(6) with time zone NOT NULL,
    claimed_at timestamp(6) with time zone,
    consumed_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT registration_intents_action_check CHECK ((action = ANY (ARRAY['INDIVIDUAL'::text, 'CREATE_TEAM'::text, 'JOIN_TEAM'::text]))),
    CONSTRAINT registration_intents_status_check CHECK ((status = ANY (ARRAY['AWAITING_AUTH'::text, 'CLAIMED'::text, 'COMPLETED'::text, 'EXPIRED'::text, 'CANCELLED'::text])))
);

--
-- Name: result_audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result_audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    result_set_id uuid NOT NULL,
    revision_id uuid,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    reason text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: result_notification_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result_notification_outbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    result_set_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    recipient_user_id uuid NOT NULL,
    notification_type public."ResultNotificationType" NOT NULL,
    idempotency_key text NOT NULL,
    delivery_status public."ResultNotificationStatus" DEFAULT 'PENDING'::public."ResultNotificationStatus" NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 4 NOT NULL,
    last_attempt_at timestamp(6) with time zone,
    last_error text,
    error_category text,
    payload jsonb NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: result_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    result_set_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    reporter_id uuid,
    reason text NOT NULL,
    details text NOT NULL,
    status public."ResultReportStatus" DEFAULT 'PENDING'::public."ResultReportStatus" NOT NULL,
    resolution_notes text,
    resolved_by_id uuid,
    resolved_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: schedule_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schedule_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    event_id uuid,
    title text NOT NULL,
    starts_at timestamp(6) with time zone NOT NULL,
    ends_at timestamp(6) with time zone NOT NULL,
    venue text,
    sort_order integer DEFAULT 0 NOT NULL,
    visible boolean DEFAULT true NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT schedule_items_time_range_chk CHECK ((ends_at > starts_at))
);

--
-- Name: sponsors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sponsors (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    name text NOT NULL,
    logo_url text NOT NULL,
    link text,
    tier text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    visible boolean DEFAULT true NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: staff_incident_activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_incident_activity (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    incident_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    actor_role text NOT NULL,
    action text NOT NULL,
    previous_value jsonb,
    new_value jsonb,
    note text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: staff_incidents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_incidents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    department_id uuid NOT NULL,
    event_id uuid,
    reported_by uuid NOT NULL,
    assigned_to uuid,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    category text NOT NULL,
    severity text NOT NULL,
    status text DEFAULT 'OPEN'::text NOT NULL,
    location text,
    resolution_notes text,
    resolved_at timestamp(6) with time zone,
    escalated_to_role text,
    escalated_at timestamp(6) with time zone,
    critical_notified_at timestamp(6) with time zone,
    critical_notification_key text,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT staff_incidents_category_check CHECK ((category = ANY (ARRAY['SAFETY'::text, 'VENUE'::text, 'EQUIPMENT'::text, 'STAFFING'::text, 'CROWD'::text, 'SCHEDULE'::text, 'TECHNICAL'::text, 'OTHER'::text]))),
    CONSTRAINT staff_incidents_severity_check CHECK ((severity = ANY (ARRAY['LOW'::text, 'MEDIUM'::text, 'HIGH'::text, 'CRITICAL'::text]))),
    CONSTRAINT staff_incidents_status_check CHECK ((status = ANY (ARRAY['OPEN'::text, 'ACKNOWLEDGED'::text, 'IN_PROGRESS'::text, 'RESOLVED'::text, 'CLOSED'::text]))),
    CONSTRAINT staff_incidents_title_check CHECK (((char_length(TRIM(BOTH FROM title)) >= 3) AND (char_length(TRIM(BOTH FROM title)) <= 160)))
);

--
-- Name: staff_operation_reads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_operation_reads (
    operation_id uuid NOT NULL,
    user_id uuid NOT NULL,
    read_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.staff_operation_reads FORCE ROW LEVEL SECURITY;

--
-- Name: staff_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_operations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    department_id uuid,
    author_id uuid NOT NULL,
    kind text NOT NULL,
    title text NOT NULL,
    detail text NOT NULL,
    quantity integer DEFAULT 0 NOT NULL,
    state text DEFAULT 'OPEN'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT staff_operations_detail_check CHECK ((char_length(detail) <= 1200)),
    CONSTRAINT staff_operations_kind_check CHECK ((kind = ANY (ARRAY['NOTICE'::text, 'URGENT'::text, 'CHECKLIST'::text, 'INVENTORY'::text, 'HANDOVER'::text, 'BREAK'::text, 'HELP'::text, 'APPROVAL'::text, 'REPLACEMENT'::text]))),
    CONSTRAINT staff_operations_quantity_check CHECK (((quantity >= 0) AND (quantity <= 1000000))),
    CONSTRAINT staff_operations_state_check CHECK ((state = ANY (ARRAY['OPEN'::text, 'DONE'::text, 'APPROVED'::text, 'DECLINED'::text]))),
    CONSTRAINT staff_operations_title_check CHECK (((char_length(btrim(title)) >= 3) AND (char_length(btrim(title)) <= 160)))
);

ALTER TABLE ONLY public.staff_operations FORCE ROW LEVEL SECURITY;

--
-- Name: staff_shift_attendance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_shift_attendance (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shift_id uuid NOT NULL,
    fest_id uuid NOT NULL,
    staff_user_id uuid NOT NULL,
    expected_start timestamp(6) with time zone NOT NULL,
    expected_end timestamp(6) with time zone NOT NULL,
    check_in_at timestamp(6) with time zone,
    check_out_at timestamp(6) with time zone,
    status text NOT NULL,
    recorded_by uuid NOT NULL,
    notes text,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT staff_shift_attendance_checkout_chk CHECK (((check_out_at IS NULL) OR (check_in_at IS NULL) OR (check_out_at >= check_in_at))),
    CONSTRAINT staff_shift_attendance_status_check CHECK ((status = ANY (ARRAY['PRESENT'::text, 'LATE'::text, 'ABSENT'::text, 'EXCUSED'::text])))
);

--
-- Name: staff_shift_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_shift_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shift_id uuid NOT NULL,
    attendance_id uuid,
    actor_id uuid NOT NULL,
    actor_role text NOT NULL,
    action text NOT NULL,
    previous_value jsonb,
    new_value jsonb,
    note text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: staff_shifts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_shifts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    department_id uuid NOT NULL,
    event_id uuid,
    assigned_to uuid NOT NULL,
    created_by uuid NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    venue text,
    instructions text DEFAULT ''::text NOT NULL,
    starts_at timestamp(6) with time zone NOT NULL,
    ends_at timestamp(6) with time zone NOT NULL,
    status text DEFAULT 'SCHEDULED'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT staff_shifts_status_check CHECK ((status = ANY (ARRAY['SCHEDULED'::text, 'CANCELLED'::text, 'COMPLETED'::text]))),
    CONSTRAINT staff_shifts_time_order_chk CHECK ((ends_at > starts_at)),
    CONSTRAINT staff_shifts_title_check CHECK (((char_length(TRIM(BOTH FROM title)) >= 3) AND (char_length(TRIM(BOTH FROM title)) <= 160)))
);

--
-- Name: staff_task_activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_task_activity (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    actor_role text NOT NULL,
    action text NOT NULL,
    previous_value jsonb,
    new_value jsonb,
    note text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: staff_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'OPEN'::text NOT NULL,
    priority text DEFAULT 'NORMAL'::text NOT NULL,
    created_by uuid NOT NULL,
    assigned_to uuid NOT NULL,
    department_id uuid,
    event_id uuid,
    location text,
    due_at timestamp(6) with time zone,
    completed_at timestamp(6) with time zone,
    completion_note text,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    checklist jsonb DEFAULT '[]'::jsonb NOT NULL,
    depends_on uuid,
    CONSTRAINT staff_tasks_checklist_check CHECK (((jsonb_typeof(checklist) = 'array'::text) AND (jsonb_array_length(checklist) <= 30))),
    CONSTRAINT staff_tasks_no_self_dependency CHECK ((depends_on IS DISTINCT FROM id)),
    CONSTRAINT staff_tasks_priority_check CHECK ((priority = ANY (ARRAY['LOW'::text, 'NORMAL'::text, 'HIGH'::text, 'URGENT'::text]))),
    CONSTRAINT staff_tasks_status_check CHECK ((status = ANY (ARRAY['OPEN'::text, 'IN_PROGRESS'::text, 'BLOCKED'::text, 'COMPLETED'::text, 'CANCELLED'::text]))),
    CONSTRAINT staff_tasks_title_check CHECK (((char_length(TRIM(BOTH FROM title)) >= 3) AND (char_length(TRIM(BOTH FROM title)) <= 160)))
);

--
-- Name: student_achievements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.student_achievements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    event_id uuid NOT NULL,
    result_set_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    award_id uuid NOT NULL,
    recipient_id uuid NOT NULL,
    award_title text NOT NULL,
    award_type text NOT NULL,
    placement integer,
    is_team_award boolean DEFAULT false NOT NULL,
    team_id uuid,
    team_name_snapshot text,
    linked_project_id uuid,
    published_at timestamp(6) with time zone NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    superseded_by_revision_id uuid,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: student_profile_curated_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.student_profile_curated_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    item_type public."ProfileItemType" NOT NULL,
    source_id text NOT NULL,
    is_visible boolean DEFAULT true NOT NULL,
    is_featured boolean DEFAULT false NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: student_profile_values; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.student_profile_values (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    field_definition_id uuid NOT NULL,
    value text NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL
);

--
-- Name: student_slug_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.student_slug_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    slug text NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: support_ticket_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.support_ticket_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ticket_id uuid NOT NULL,
    sender_type text NOT NULL,
    sender_user_id uuid,
    sender_label text NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT support_ticket_messages_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(body) <= 2000))),
    CONSTRAINT support_ticket_messages_sender_type_check CHECK ((sender_type = ANY (ARRAY['PARTICIPANT'::text, 'STAFF'::text])))
);

ALTER TABLE ONLY public.support_ticket_messages FORCE ROW LEVEL SECURITY;

--
-- Name: support_tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.support_tickets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fest_id uuid NOT NULL,
    user_id uuid,
    event_id uuid,
    email text NOT NULL,
    phone text,
    category text NOT NULL,
    subject text NOT NULL,
    body text NOT NULL,
    status public."SupportTicketStatus" DEFAULT 'OPEN'::public."SupportTicketStatus" NOT NULL,
    assigned_to uuid,
    access_token text NOT NULL,
    thread jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: system_policies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.system_policies (
    slug character varying(64) NOT NULL,
    title character varying(128) NOT NULL,
    published_content text NOT NULL,
    draft_content text NOT NULL,
    concurrency_revision integer DEFAULT 1 NOT NULL,
    published_version integer DEFAULT 1 NOT NULL,
    published_at timestamp(6) with time zone,
    published_by_id uuid,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ONLY public.system_policies FORCE ROW LEVEL SECURITY;

--
-- Name: teams; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teams (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    name text NOT NULL,
    leader_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at timestamp with time zone,
    status public."TeamStatus" DEFAULT 'FORMING'::public."TeamStatus" NOT NULL,
    normalized_name text NOT NULL,
    join_code text
);

ALTER TABLE ONLY public.teams FORCE ROW LEVEL SECURITY;

--
-- Name: tekron_auth_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tekron_auth_tokens (
    token_hash text NOT NULL,
    kind text NOT NULL,
    email text NOT NULL,
    expires_at timestamp(6) with time zone NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT tekron_auth_tokens_kind_check CHECK ((kind = ANY (ARRAY['sign_in_link'::text, 'session'::text])))
);

--
-- Name: tekron_desk_actions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tekron_desk_actions (
    registration_id uuid NOT NULL,
    action text NOT NULL,
    actor_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tekron_desk_actions_action_check CHECK ((action = ANY (ARRAY['MEAL'::text, 'EXIT'::text, 'RESEND'::text, 'PROMOTE'::text])))
);

--
-- Name: tekron_email_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tekron_email_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    recipient_email text NOT NULL,
    recipient_name text,
    template text DEFAULT 'welcome'::text NOT NULL,
    subject text NOT NULL,
    body_text text,
    status text DEFAULT 'queued'::text NOT NULL,
    sent_at timestamp(6) with time zone,
    error_message text,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    CONSTRAINT tekron_email_logs_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'sending'::text, 'sent'::text, 'failed'::text])))
);

--
-- Name: tekron_entry_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tekron_entry_reviews (
    event_id uuid NOT NULL,
    participant uuid NOT NULL,
    requested_by uuid NOT NULL,
    reason text NOT NULL,
    status text NOT NULL,
    CONSTRAINT tekron_entry_reviews_reason_check CHECK (((char_length(btrim(reason)) >= 5) AND (char_length(btrim(reason)) <= 400))),
    CONSTRAINT tekron_entry_reviews_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'BLOCKED'::text])))
);

--
-- Name: tekron_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tekron_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    slug text NOT NULL,
    description text NOT NULL,
    venue text NOT NULL,
    start_time timestamp(6) with time zone NOT NULL,
    end_time timestamp(6) with time zone NOT NULL,
    unstop_url text,
    submission_instructions text,
    status text DEFAULT 'draft'::text NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT tekron_events_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'cancelled'::text]))),
    CONSTRAINT tekron_events_time_check CHECK ((end_time > start_time))
);

--
-- Name: tekron_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tekron_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    name text,
    age integer,
    gender text,
    college text,
    phone text,
    avatar_url text,
    is_onboarded boolean DEFAULT false NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT tekron_profiles_age_check CHECK (((age >= 10) AND (age <= 100))),
    CONSTRAINT tekron_profiles_email_check CHECK ((email = lower(email))),
    CONSTRAINT tekron_profiles_gender_check CHECK ((gender = ANY (ARRAY['female'::text, 'male'::text, 'non_binary'::text, 'undisclosed'::text]))),
    CONSTRAINT tekron_profiles_onboarded_check CHECK (((NOT is_onboarded) OR (num_nulls(name, age, gender, college, phone) = 0)))
);

--
-- Name: tekron_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tekron_registrations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tekron_event_id uuid NOT NULL,
    email text NOT NULL,
    team_name text,
    unstop_registration_id text,
    source text NOT NULL,
    status text DEFAULT 'registered'::text NOT NULL,
    imported_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT tekron_registrations_email_check CHECK ((email = lower(email))),
    CONSTRAINT tekron_registrations_source_check CHECK ((source = ANY (ARRAY['unstop_csv'::text, 'direct'::text]))),
    CONSTRAINT tekron_registrations_status_check CHECK ((status = ANY (ARRAY['registered'::text, 'interested'::text])))
);

--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);

--
-- Name: academic_batches academic_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_batches
    ADD CONSTRAINT academic_batches_pkey PRIMARY KEY (id);

--
-- Name: academic_programs academic_programs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_programs
    ADD CONSTRAINT academic_programs_pkey PRIMARY KEY (id);

--
-- Name: announcements announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (id);

--
-- Name: app_configs app_configs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_configs
    ADD CONSTRAINT app_configs_pkey PRIMARY KEY (key);

--
-- Name: attendance_attempts attendance_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_attempts
    ADD CONSTRAINT attendance_attempts_pkey PRIMARY KEY (id);

--
-- Name: attendance_disputes attendance_disputes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_disputes
    ADD CONSTRAINT attendance_disputes_pkey PRIMARY KEY (id);

--
-- Name: attendance_records attendance_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_pkey PRIMARY KEY (id);

--
-- Name: attendance_sessions attendance_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_sessions
    ADD CONSTRAINT attendance_sessions_pkey PRIMARY KEY (id);

--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);

--
-- Name: auth_events auth_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_events
    ADD CONSTRAINT auth_events_pkey PRIMARY KEY (id);

--
-- Name: authorized_students authorized_students_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.authorized_students
    ADD CONSTRAINT authorized_students_pkey PRIMARY KEY (id);

--
-- Name: award_project_links award_project_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_project_links
    ADD CONSTRAINT award_project_links_pkey PRIMARY KEY (id);

--
-- Name: award_recipient_members award_recipient_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipient_members
    ADD CONSTRAINT award_recipient_members_pkey PRIMARY KEY (id);

--
-- Name: award_recipients award_recipients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipients
    ADD CONSTRAINT award_recipients_pkey PRIMARY KEY (id);

--
-- Name: certificates certificates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.certificates
    ADD CONSTRAINT certificates_pkey PRIMARY KEY (id);

--
-- Name: check_ins check_ins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_pkey PRIMARY KEY (id);

--
-- Name: club_memberships club_memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.club_memberships
    ADD CONSTRAINT club_memberships_pkey PRIMARY KEY (id);

--
-- Name: clubs clubs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clubs
    ADD CONSTRAINT clubs_pkey PRIMARY KEY (id);

--
-- Name: consumed_sse_tickets consumed_sse_tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consumed_sse_tickets
    ADD CONSTRAINT consumed_sse_tickets_pkey PRIMARY KEY (jti);

--
-- Name: departments departments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (id);

--
-- Name: email_deliveries email_deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_deliveries
    ADD CONSTRAINT email_deliveries_pkey PRIMARY KEY (id);

--
-- Name: event_audience_batches event_audience_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_audience_batches
    ADD CONSTRAINT event_audience_batches_pkey PRIMARY KEY (id);

--
-- Name: event_awards event_awards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_awards
    ADD CONSTRAINT event_awards_pkey PRIMARY KEY (id);

--
-- Name: event_clubs event_clubs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_clubs
    ADD CONSTRAINT event_clubs_pkey PRIMARY KEY (event_id, club_id);

--
-- Name: event_feedback event_feedback_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_feedback
    ADD CONSTRAINT event_feedback_pkey PRIMARY KEY (id);

--
-- Name: event_form_fields event_form_fields_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_form_fields
    ADD CONSTRAINT event_form_fields_pkey PRIMARY KEY (id);

--
-- Name: event_forms event_forms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_forms
    ADD CONSTRAINT event_forms_pkey PRIMARY KEY (id);

--
-- Name: event_registration_responses event_registration_responses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registration_responses
    ADD CONSTRAINT event_registration_responses_pkey PRIMARY KEY (id);

--
-- Name: event_registrations event_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registrations
    ADD CONSTRAINT event_registrations_pkey PRIMARY KEY (id);

--
-- Name: event_registrations event_registrations_ticket_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registrations
    ADD CONSTRAINT event_registrations_ticket_token_key UNIQUE (ticket_token);

--
-- Name: event_result_revisions event_result_revisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_revisions
    ADD CONSTRAINT event_result_revisions_pkey PRIMARY KEY (id);

--
-- Name: event_result_revisions event_result_revisions_result_set_id_revision_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_revisions
    ADD CONSTRAINT event_result_revisions_result_set_id_revision_number_key UNIQUE (result_set_id, revision_number);

--
-- Name: event_result_sets event_result_sets_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_sets
    ADD CONSTRAINT event_result_sets_event_id_key UNIQUE (event_id);

--
-- Name: event_result_sets event_result_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_sets
    ADD CONSTRAINT event_result_sets_pkey PRIMARY KEY (id);

--
-- Name: event_results event_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_results
    ADD CONSTRAINT event_results_pkey PRIMARY KEY (id);

--
-- Name: event_slug_history event_slug_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_slug_history
    ADD CONSTRAINT event_slug_history_pkey PRIMARY KEY (id);

--
-- Name: event_staff event_staff_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_staff
    ADD CONSTRAINT event_staff_pkey PRIMARY KEY (id);

--
-- Name: events events_capacity_nonneg_chk; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.events
    ADD CONSTRAINT events_capacity_nonneg_chk CHECK ((((max_capacity IS NULL) OR (max_capacity >= 0)) AND ((max_participants IS NULL) OR (max_participants >= 0)) AND (price_paise >= 0))) NOT VALID;

--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);

--
-- Name: events events_team_bounds_chk; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.events
    ADD CONSTRAINT events_team_bounds_chk CHECK ((((team_min IS NULL) OR (team_min >= 1)) AND ((team_max IS NULL) OR (team_max >= 1)) AND ((team_min IS NULL) OR (team_max IS NULL) OR (team_min <= team_max)))) NOT VALID;

--
-- Name: events events_time_range_chk; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.events
    ADD CONSTRAINT events_time_range_chk CHECK ((end_time > start_time)) NOT VALID;

--
-- Name: faq_items faq_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.faq_items
    ADD CONSTRAINT faq_items_pkey PRIMARY KEY (id);

--
-- Name: fest_members fest_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_members
    ADD CONSTRAINT fest_members_pkey PRIMARY KEY (id);

--
-- Name: fest_result_entries fest_result_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_result_entries
    ADD CONSTRAINT fest_result_entries_pkey PRIMARY KEY (id);

--
-- Name: fest_results fest_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_results
    ADD CONSTRAINT fest_results_pkey PRIMARY KEY (id);

--
-- Name: fests fests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fests
    ADD CONSTRAINT fests_pkey PRIMARY KEY (id);

--
-- Name: field_definitions field_definitions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_definitions
    ADD CONSTRAINT field_definitions_pkey PRIMARY KEY (id);

--
-- Name: hackathon_appeals hackathon_appeals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_appeals
    ADD CONSTRAINT hackathon_appeals_pkey PRIMARY KEY (id);

--
-- Name: hackathon_broadcasts hackathon_broadcasts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_broadcasts
    ADD CONSTRAINT hackathon_broadcasts_pkey PRIMARY KEY (id);

--
-- Name: hackathon_campuses hackathon_campuses_edition_id_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_campuses
    ADD CONSTRAINT hackathon_campuses_edition_id_code_key UNIQUE (edition_id, code);

--
-- Name: hackathon_campuses hackathon_campuses_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_campuses
    ADD CONSTRAINT hackathon_campuses_event_id_key UNIQUE (event_id);

--
-- Name: hackathon_campuses hackathon_campuses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_campuses
    ADD CONSTRAINT hackathon_campuses_pkey PRIMARY KEY (id);

--
-- Name: hackathon_editions hackathon_editions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_editions
    ADD CONSTRAINT hackathon_editions_pkey PRIMARY KEY (id);

--
-- Name: hackathon_editions hackathon_editions_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_editions
    ADD CONSTRAINT hackathon_editions_slug_key UNIQUE (slug);

--
-- Name: hackathon_evaluation_changes hackathon_evaluation_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_evaluation_changes
    ADD CONSTRAINT hackathon_evaluation_changes_pkey PRIMARY KEY (id);

--
-- Name: hackathon_evaluations hackathon_evaluations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_evaluations
    ADD CONSTRAINT hackathon_evaluations_pkey PRIMARY KEY (id);

--
-- Name: hackathon_evaluations hackathon_evaluations_round_team_id_judge_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_evaluations
    ADD CONSTRAINT hackathon_evaluations_round_team_id_judge_user_id_key UNIQUE (round, team_id, judge_user_id);

--
-- Name: hackathon_judge_assignments hackathon_judge_assignments_campus_id_round_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_assignments
    ADD CONSTRAINT hackathon_judge_assignments_campus_id_round_user_id_key UNIQUE (campus_id, round, user_id);

--
-- Name: hackathon_judge_assignments hackathon_judge_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_assignments
    ADD CONSTRAINT hackathon_judge_assignments_pkey PRIMARY KEY (id);

--
-- Name: hackathon_judge_team_assignments hackathon_judge_team_assignment_round_judge_user_id_team_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_team_assignments
    ADD CONSTRAINT hackathon_judge_team_assignment_round_judge_user_id_team_id_key UNIQUE (round, judge_user_id, team_id);

--
-- Name: hackathon_judge_team_assignments hackathon_judge_team_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_team_assignments
    ADD CONSTRAINT hackathon_judge_team_assignments_pkey PRIMARY KEY (id);

--
-- Name: hackathon_judging_panels hackathon_judging_panels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judging_panels
    ADD CONSTRAINT hackathon_judging_panels_pkey PRIMARY KEY (id);

--
-- Name: hackathon_meal_claims hackathon_meal_claims_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_meal_claims
    ADD CONSTRAINT hackathon_meal_claims_pkey PRIMARY KEY (id);

--
-- Name: hackathon_meal_claims hackathon_meal_claims_slot_id_registration_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_meal_claims
    ADD CONSTRAINT hackathon_meal_claims_slot_id_registration_id_key UNIQUE (slot_id, registration_id);

--
-- Name: hackathon_meal_slots hackathon_meal_slots_campus_id_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_meal_slots
    ADD CONSTRAINT hackathon_meal_slots_campus_id_code_key UNIQUE (campus_id, code);

--
-- Name: hackathon_meal_slots hackathon_meal_slots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_meal_slots
    ADD CONSTRAINT hackathon_meal_slots_pkey PRIMARY KEY (id);

--
-- Name: hackathon_mentor_requests hackathon_mentor_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_mentor_requests
    ADD CONSTRAINT hackathon_mentor_requests_pkey PRIMARY KEY (id);

--
-- Name: hackathon_participants hackathon_participants_campus_id_roll_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_participants
    ADD CONSTRAINT hackathon_participants_campus_id_roll_no_key UNIQUE (campus_id, roll_no);

--
-- Name: hackathon_participants hackathon_participants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_participants
    ADD CONSTRAINT hackathon_participants_pkey PRIMARY KEY (edition_id, user_id);

--
-- Name: hackathon_participants hackathon_participants_registration_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_participants
    ADD CONSTRAINT hackathon_participants_registration_id_key UNIQUE (registration_id);

--
-- Name: hackathon_problem_statements hackathon_problem_statements_edition_id_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_problem_statements
    ADD CONSTRAINT hackathon_problem_statements_edition_id_code_key UNIQUE (edition_id, code);

--
-- Name: hackathon_problem_statements hackathon_problem_statements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_problem_statements
    ADD CONSTRAINT hackathon_problem_statements_pkey PRIMARY KEY (id);

--
-- Name: hackathon_rep_reports hackathon_rep_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_rep_reports
    ADD CONSTRAINT hackathon_rep_reports_pkey PRIMARY KEY (id);

--
-- Name: hackathon_rubric_criteria hackathon_rubric_criteria_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_rubric_criteria
    ADD CONSTRAINT hackathon_rubric_criteria_pkey PRIMARY KEY (id);

--
-- Name: hackathon_rubric_criteria hackathon_rubric_criteria_rubric_id_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_rubric_criteria
    ADD CONSTRAINT hackathon_rubric_criteria_rubric_id_code_key UNIQUE (rubric_id, code);

--
-- Name: hackathon_rubrics hackathon_rubrics_edition_id_round_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_rubrics
    ADD CONSTRAINT hackathon_rubrics_edition_id_round_key UNIQUE (edition_id, round);

--
-- Name: hackathon_rubrics hackathon_rubrics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_rubrics
    ADD CONSTRAINT hackathon_rubrics_pkey PRIMARY KEY (id);

--
-- Name: hackathon_submissions hackathon_submissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_submissions
    ADD CONSTRAINT hackathon_submissions_pkey PRIMARY KEY (id);

--
-- Name: hackathon_submissions hackathon_submissions_team_id_round_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_submissions
    ADD CONSTRAINT hackathon_submissions_team_id_round_key UNIQUE (team_id, round);

--
-- Name: hackathon_team_meta hackathon_team_meta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_pkey PRIMARY KEY (team_id);

--
-- Name: hackathon_twists hackathon_twists_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_twists
    ADD CONSTRAINT hackathon_twists_pkey PRIMARY KEY (campus_id);

--
-- Name: hackathon_winner_logistics hackathon_winner_logistics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_logistics
    ADD CONSTRAINT hackathon_winner_logistics_pkey PRIMARY KEY (id);

--
-- Name: hackathon_winner_logistics hackathon_winner_logistics_team_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_logistics
    ADD CONSTRAINT hackathon_winner_logistics_team_id_key UNIQUE (team_id);

--
-- Name: hackathon_winner_member_docs hackathon_winner_member_docs_logistics_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_member_docs
    ADD CONSTRAINT hackathon_winner_member_docs_logistics_id_user_id_key UNIQUE (logistics_id, user_id);

--
-- Name: hackathon_winner_member_docs hackathon_winner_member_docs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_member_docs
    ADD CONSTRAINT hackathon_winner_member_docs_pkey PRIMARY KEY (id);

--
-- Name: issue_reports issue_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.issue_reports
    ADD CONSTRAINT issue_reports_pkey PRIMARY KEY (id);

--
-- Name: jobs jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jobs
    ADD CONSTRAINT jobs_pkey PRIMARY KEY (id);

--
-- Name: leadership_handover_requests leadership_handover_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leadership_handover_requests
    ADD CONSTRAINT leadership_handover_requests_pkey PRIMARY KEY (id);

--
-- Name: mobile_auth_codes mobile_auth_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mobile_auth_codes
    ADD CONSTRAINT mobile_auth_codes_pkey PRIMARY KEY (code);

--
-- Name: notification_jobs notification_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_jobs
    ADD CONSTRAINT notification_jobs_pkey PRIMARY KEY (id);

--
-- Name: notification_preferences notification_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_preferences
    ADD CONSTRAINT notification_preferences_pkey PRIMARY KEY (id);

--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

--
-- Name: organisations organisations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organisations
    ADD CONSTRAINT organisations_pkey PRIMARY KEY (id);

--
-- Name: organiser_posts organiser_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organiser_posts
    ADD CONSTRAINT organiser_posts_pkey PRIMARY KEY (id);

--
-- Name: participant_profiles participant_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.participant_profiles
    ADD CONSTRAINT participant_profiles_pkey PRIMARY KEY (id);

--
-- Name: participant_profiles participant_profiles_public_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.participant_profiles
    ADD CONSTRAINT participant_profiles_public_token_key UNIQUE (public_token);

--
-- Name: payment_order_reservations payment_order_reservations_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_order_reservations
    ADD CONSTRAINT payment_order_reservations_idempotency_key_key UNIQUE (idempotency_key);

--
-- Name: payment_order_reservations payment_order_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_order_reservations
    ADD CONSTRAINT payment_order_reservations_pkey PRIMARY KEY (registration_id);

--
-- Name: payment_order_reservations payment_order_reservations_receipt_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_order_reservations
    ADD CONSTRAINT payment_order_reservations_receipt_key UNIQUE (receipt);

--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);

--
-- Name: points_ledger points_ledger_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.points_ledger
    ADD CONSTRAINT points_ledger_pkey PRIMARY KEY (id);

--
-- Name: project_contributors project_contributors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_contributors
    ADD CONSTRAINT project_contributors_pkey PRIMARY KEY (id);

--
-- Name: project_likes project_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_likes
    ADD CONSTRAINT project_likes_pkey PRIMARY KEY (id);

--
-- Name: project_links project_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_links
    ADD CONSTRAINT project_links_pkey PRIMARY KEY (id);

--
-- Name: project_moderation_actions project_moderation_actions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_moderation_actions
    ADD CONSTRAINT project_moderation_actions_pkey PRIMARY KEY (id);

--
-- Name: project_reports project_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_reports
    ADD CONSTRAINT project_reports_pkey PRIMARY KEY (id);

--
-- Name: project_slug_history project_slug_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_slug_history
    ADD CONSTRAINT project_slug_history_pkey PRIMARY KEY (id);

--
-- Name: projects projects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);

--
-- Name: push_tokens push_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_tokens
    ADD CONSTRAINT push_tokens_pkey PRIMARY KEY (id);

--
-- Name: rate_limit_overrides rate_limit_overrides_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rate_limit_overrides
    ADD CONSTRAINT rate_limit_overrides_pkey PRIMARY KEY (id);

--
-- Name: rate_limit_settings rate_limit_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rate_limit_settings
    ADD CONSTRAINT rate_limit_settings_pkey PRIMARY KEY (bucket);

--
-- Name: refresh_tokens refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_pkey PRIMARY KEY (id);

--
-- Name: registration_intents registration_intents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registration_intents
    ADD CONSTRAINT registration_intents_pkey PRIMARY KEY (id);

--
-- Name: result_audit_logs result_audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_audit_logs
    ADD CONSTRAINT result_audit_logs_pkey PRIMARY KEY (id);

--
-- Name: result_notification_outbox result_notification_outbox_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_notification_outbox
    ADD CONSTRAINT result_notification_outbox_idempotency_key_key UNIQUE (idempotency_key);

--
-- Name: result_notification_outbox result_notification_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_notification_outbox
    ADD CONSTRAINT result_notification_outbox_pkey PRIMARY KEY (id);

--
-- Name: result_reports result_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_reports
    ADD CONSTRAINT result_reports_pkey PRIMARY KEY (id);

--
-- Name: schedule_items schedule_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_items
    ADD CONSTRAINT schedule_items_pkey PRIMARY KEY (id);

--
-- Name: sponsors sponsors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sponsors
    ADD CONSTRAINT sponsors_pkey PRIMARY KEY (id);

--
-- Name: staff_incident_activity staff_incident_activity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incident_activity
    ADD CONSTRAINT staff_incident_activity_pkey PRIMARY KEY (id);

--
-- Name: staff_incidents staff_incidents_critical_notification_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incidents
    ADD CONSTRAINT staff_incidents_critical_notification_key_key UNIQUE (critical_notification_key);

--
-- Name: staff_incidents staff_incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incidents
    ADD CONSTRAINT staff_incidents_pkey PRIMARY KEY (id);

--
-- Name: staff_operation_reads staff_operation_reads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_operation_reads
    ADD CONSTRAINT staff_operation_reads_pkey PRIMARY KEY (operation_id, user_id);

--
-- Name: staff_operations staff_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_operations
    ADD CONSTRAINT staff_operations_pkey PRIMARY KEY (id);

--
-- Name: staff_shift_attendance staff_shift_attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_attendance
    ADD CONSTRAINT staff_shift_attendance_pkey PRIMARY KEY (id);

--
-- Name: staff_shift_attendance staff_shift_attendance_unique_shift_staff; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_attendance
    ADD CONSTRAINT staff_shift_attendance_unique_shift_staff UNIQUE (shift_id, staff_user_id);

--
-- Name: staff_shift_audit staff_shift_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_audit
    ADD CONSTRAINT staff_shift_audit_pkey PRIMARY KEY (id);

--
-- Name: staff_shifts staff_shifts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shifts
    ADD CONSTRAINT staff_shifts_pkey PRIMARY KEY (id);

--
-- Name: staff_task_activity staff_task_activity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_task_activity
    ADD CONSTRAINT staff_task_activity_pkey PRIMARY KEY (id);

--
-- Name: staff_tasks staff_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_tasks
    ADD CONSTRAINT staff_tasks_pkey PRIMARY KEY (id);

--
-- Name: student_achievements student_achievements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_pkey PRIMARY KEY (id);

--
-- Name: student_achievements student_achievements_user_award_revision_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_user_award_revision_key UNIQUE (user_id, award_id, revision_id);

--
-- Name: student_profile_curated_items student_profile_curated_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_profile_curated_items
    ADD CONSTRAINT student_profile_curated_items_pkey PRIMARY KEY (id);

--
-- Name: student_profile_values student_profile_values_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_profile_values
    ADD CONSTRAINT student_profile_values_pkey PRIMARY KEY (id);

--
-- Name: student_profiles student_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_profiles
    ADD CONSTRAINT student_profiles_pkey PRIMARY KEY (id);

--
-- Name: student_slug_history student_slug_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_slug_history
    ADD CONSTRAINT student_slug_history_pkey PRIMARY KEY (id);

--
-- Name: support_ticket_messages support_ticket_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_ticket_messages
    ADD CONSTRAINT support_ticket_messages_pkey PRIMARY KEY (id);

--
-- Name: support_tickets support_tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_pkey PRIMARY KEY (id);

--
-- Name: system_policies system_policies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_policies
    ADD CONSTRAINT system_policies_pkey PRIMARY KEY (slug);

--
-- Name: teams teams_event_id_normalized_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_event_id_normalized_name_key UNIQUE (event_id, normalized_name);

--
-- Name: teams teams_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_pkey PRIMARY KEY (id);

--
-- Name: tekron_auth_tokens tekron_auth_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_auth_tokens
    ADD CONSTRAINT tekron_auth_tokens_pkey PRIMARY KEY (token_hash);

--
-- Name: tekron_desk_actions tekron_desk_actions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_desk_actions
    ADD CONSTRAINT tekron_desk_actions_pkey PRIMARY KEY (registration_id, action);

--
-- Name: tekron_email_logs tekron_email_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_email_logs
    ADD CONSTRAINT tekron_email_logs_pkey PRIMARY KEY (id);

--
-- Name: tekron_entry_reviews tekron_entry_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_entry_reviews
    ADD CONSTRAINT tekron_entry_reviews_pkey PRIMARY KEY (event_id, participant);

--
-- Name: tekron_events tekron_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_events
    ADD CONSTRAINT tekron_events_pkey PRIMARY KEY (id);

--
-- Name: tekron_profiles tekron_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_profiles
    ADD CONSTRAINT tekron_profiles_pkey PRIMARY KEY (id);

--
-- Name: tekron_registrations tekron_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_registrations
    ADD CONSTRAINT tekron_registrations_pkey PRIMARY KEY (id);

--
-- Name: user_academic_profiles user_academic_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_academic_profiles
    ADD CONSTRAINT user_academic_profiles_pkey PRIMARY KEY (id);

--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

--
-- Name: academic_batches_program_id_admission_year_graduation_year_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX academic_batches_program_id_admission_year_graduation_year_key ON public.academic_batches USING btree (program_id, admission_year, graduation_year);

--
-- Name: academic_batches_program_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX academic_batches_program_id_idx ON public.academic_batches USING btree (program_id);

--
-- Name: academic_programs_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX academic_programs_code_key ON public.academic_programs USING btree (code);

--
-- Name: attendance_attempts_failure_reason_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_attempts_failure_reason_idx ON public.attendance_attempts USING btree (failure_reason);

--
-- Name: attendance_attempts_session_id_is_success_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_attempts_session_id_is_success_idx ON public.attendance_attempts USING btree (session_id, is_success);

--
-- Name: attendance_attempts_user_id_attempted_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_attempts_user_id_attempted_at_idx ON public.attendance_attempts USING btree (user_id, attempted_at);

--
-- Name: attendance_disputes_session_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX attendance_disputes_session_id_user_id_key ON public.attendance_disputes USING btree (session_id, user_id);

--
-- Name: attendance_records_session_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX attendance_records_session_id_user_id_key ON public.attendance_records USING btree (session_id, user_id);

--
-- Name: attendance_sessions_event_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_sessions_event_id_idx ON public.attendance_sessions USING btree (event_id);

--
-- Name: audit_logs_actor_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_actor_id_idx ON public.audit_logs USING btree (actor_id);

--
-- Name: audit_logs_entity_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_entity_id_idx ON public.audit_logs USING btree (entity_id);

--
-- Name: auth_events_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_events_created_at_idx ON public.auth_events USING btree (created_at DESC);

--
-- Name: auth_events_event_type_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_events_event_type_created_at_idx ON public.auth_events USING btree (event_type, created_at DESC);

--
-- Name: auth_events_network_class_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_events_network_class_created_at_idx ON public.auth_events USING btree (network_class, created_at DESC);

--
-- Name: auth_events_platform_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_events_platform_created_at_idx ON public.auth_events USING btree (platform, created_at DESC);

--
-- Name: auth_events_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_events_user_id_created_at_idx ON public.auth_events USING btree (user_id, created_at DESC);

--
-- Name: authorized_students_normalized_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX authorized_students_normalized_email_key ON public.authorized_students USING btree (normalized_email);

--
-- Name: award_project_links_award_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX award_project_links_award_id_idx ON public.award_project_links USING btree (award_id);

--
-- Name: award_project_links_project_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX award_project_links_project_id_idx ON public.award_project_links USING btree (project_id);

--
-- Name: award_recipient_members_recipient_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX award_recipient_members_recipient_id_idx ON public.award_recipient_members USING btree (recipient_id);

--
-- Name: award_recipient_members_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX award_recipient_members_user_id_idx ON public.award_recipient_members USING btree (user_id);

--
-- Name: award_recipients_award_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX award_recipients_award_id_idx ON public.award_recipients USING btree (award_id);

--
-- Name: award_recipients_team_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX award_recipients_team_id_idx ON public.award_recipients USING btree (team_id);

--
-- Name: award_recipients_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX award_recipients_user_id_idx ON public.award_recipients USING btree (user_id);

--
-- Name: certificates_event_id_user_id_kind_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX certificates_event_id_user_id_kind_key ON public.certificates USING btree (event_id, user_id, kind);

--
-- Name: certificates_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX certificates_user_id_idx ON public.certificates USING btree (user_id);

--
-- Name: check_ins_event_id_server_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX check_ins_event_id_server_time_idx ON public.check_ins USING btree (event_id, server_time);

--
-- Name: check_ins_event_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX check_ins_event_id_user_id_key ON public.check_ins USING btree (event_id, user_id);

--
-- Name: club_memberships_club_id_user_id_active_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX club_memberships_club_id_user_id_active_key ON public.club_memberships USING btree (club_id, user_id) WHERE (deleted_at IS NULL);

--
-- Name: club_memberships_club_id_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX club_memberships_club_id_user_id_idx ON public.club_memberships USING btree (club_id, user_id);

--
-- Name: club_memberships_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX club_memberships_user_id_idx ON public.club_memberships USING btree (user_id);

--
-- Name: clubs_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clubs_name_idx ON public.clubs USING btree (name);

--
-- Name: clubs_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX clubs_name_key ON public.clubs USING btree (name);

--
-- Name: consumed_sse_tickets_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX consumed_sse_tickets_expires_at_idx ON public.consumed_sse_tickets USING btree (expires_at);

--
-- Name: departments_fest_id_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX departments_fest_id_slug_key ON public.departments USING btree (fest_id, slug);

--
-- Name: email_deliveries_idempotency_key_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX email_deliveries_idempotency_key_key ON public.email_deliveries USING btree (idempotency_key);

--
-- Name: email_deliveries_status_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_deliveries_status_created_at_idx ON public.email_deliveries USING btree (status, created_at);

--
-- Name: event_audience_batches_event_id_batch_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_audience_batches_event_id_batch_id_key ON public.event_audience_batches USING btree (event_id, batch_id);

--
-- Name: event_awards_revision_id_display_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_awards_revision_id_display_order_idx ON public.event_awards USING btree (revision_id, display_order);

--
-- Name: event_feedback_event_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_feedback_event_id_idx ON public.event_feedback USING btree (event_id);

--
-- Name: event_feedback_event_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_feedback_event_id_user_id_key ON public.event_feedback USING btree (event_id, user_id);

--
-- Name: event_form_fields_event_id_field_definition_id_legacy_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_form_fields_event_id_field_definition_id_legacy_key ON public.event_form_fields USING btree (event_id, field_definition_id) WHERE (form_id IS NULL);

--
-- Name: event_form_fields_event_id_form_id_field_definition_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_form_fields_event_id_form_id_field_definition_id_key ON public.event_form_fields USING btree (event_id, form_id, field_definition_id);

--
-- Name: event_forms_event_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_forms_event_id_idx ON public.event_forms USING btree (event_id);

--
-- Name: event_forms_event_id_published_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_forms_event_id_published_at_idx ON public.event_forms USING btree (event_id, published_at);

--
-- Name: event_forms_release_at_notified_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_forms_release_at_notified_at_idx ON public.event_forms USING btree (release_at, notified_at);

--
-- Name: event_registration_responses_event_reg_id_field_def_legacy_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_registration_responses_event_reg_id_field_def_legacy_key ON public.event_registration_responses USING btree (event_registration_id, field_definition_id) WHERE (form_id IS NULL);

--
-- Name: event_registration_responses_event_registration_id_form_id__key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_registration_responses_event_registration_id_form_id__key ON public.event_registration_responses USING btree (event_registration_id, form_id, field_definition_id);

--
-- Name: event_registrations_event_id_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_registrations_event_id_user_id_idx ON public.event_registrations USING btree (event_id, user_id);

--
-- Name: event_registrations_event_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_registrations_event_user_idx ON public.event_registrations USING btree (event_id, user_id) WHERE (deleted_at IS NULL);

--
-- Name: event_registrations_team_id_event_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_registrations_team_id_event_id_idx ON public.event_registrations USING btree (team_id, event_id);

--
-- Name: event_registrations_ticket_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_registrations_ticket_code_key ON public.event_registrations USING btree (ticket_code);

--
-- Name: event_registrations_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_registrations_user_id_idx ON public.event_registrations USING btree (user_id);

--
-- Name: event_result_revisions_result_set_id_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_result_revisions_result_set_id_status_idx ON public.event_result_revisions USING btree (result_set_id, status);

--
-- Name: event_results_event_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_results_event_id_user_id_key ON public.event_results USING btree (event_id, user_id);

--
-- Name: event_slug_history_event_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_slug_history_event_id_idx ON public.event_slug_history USING btree (event_id);

--
-- Name: event_slug_history_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_slug_history_slug_key ON public.event_slug_history USING btree (slug);

--
-- Name: event_staff_event_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX event_staff_event_id_user_id_key ON public.event_staff USING btree (event_id, user_id);

--
-- Name: event_staff_event_user_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_staff_event_user_active_idx ON public.event_staff USING btree (event_id, user_id, active);

--
-- Name: event_staff_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_staff_user_id_idx ON public.event_staff USING btree (user_id);

--
-- Name: events_department_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_department_id_idx ON public.events USING btree (department_id);

--
-- Name: events_fest_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_fest_id_idx ON public.events USING btree (fest_id);

--
-- Name: events_search_vector_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_search_vector_idx ON public.events USING gin (search_vector);

--
-- Name: events_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX events_slug_key ON public.events USING btree (slug);

--
-- Name: events_start_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_start_time_idx ON public.events USING btree (start_time);

--
-- Name: events_state_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_state_idx ON public.events USING btree (state);

--
-- Name: faq_items_fest_id_sort_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX faq_items_fest_id_sort_order_idx ON public.faq_items USING btree (fest_id, sort_order);

--
-- Name: fest_members_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fest_members_email_idx ON public.fest_members USING btree (email);

--
-- Name: fest_members_fest_user_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fest_members_fest_user_active_idx ON public.fest_members USING btree (fest_id, user_id, active);

--
-- Name: fest_members_unique_role; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX fest_members_unique_role ON public.fest_members USING btree (fest_id, email, fest_role, department_id);

--
-- Name: fest_members_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fest_members_user_id_idx ON public.fest_members USING btree (user_id);

--
-- Name: fest_result_entries_result_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fest_result_entries_result_id_idx ON public.fest_result_entries USING btree (result_id);

--
-- Name: fest_results_event_id_kind_version_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX fest_results_event_id_kind_version_key ON public.fest_results USING btree (event_id, kind, version);

--
-- Name: fests_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX fests_slug_key ON public.fests USING btree (slug);

--
-- Name: field_definitions_key_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX field_definitions_key_key ON public.field_definitions USING btree (key);

--
-- Name: hackathon_appeals_campus_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_appeals_campus_idx ON public.hackathon_appeals USING btree (campus_id, status);

--
-- Name: hackathon_assignment_source; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_assignment_source ON public.hackathon_judge_team_assignments USING btree (assignment_id);

--
-- Name: hackathon_broadcasts_edition_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_broadcasts_edition_idx ON public.hackathon_broadcasts USING btree (edition_id, sent_at DESC);

--
-- Name: hackathon_campuses_edition_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_campuses_edition_idx ON public.hackathon_campuses USING btree (edition_id, sort_order);

--
-- Name: hackathon_eval_changes_eval_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_eval_changes_eval_idx ON public.hackathon_evaluation_changes USING btree (evaluation_id, changed_at DESC);

--
-- Name: hackathon_evaluations_campus_round_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_evaluations_campus_round_idx ON public.hackathon_evaluations USING btree (campus_id, round, status);

--
-- Name: hackathon_jta_campus_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_jta_campus_idx ON public.hackathon_judge_team_assignments USING btree (campus_id, round);

--
-- Name: hackathon_jta_judge_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_jta_judge_idx ON public.hackathon_judge_team_assignments USING btree (judge_user_id, round, status);

--
-- Name: hackathon_judge_assignments_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_judge_assignments_user_idx ON public.hackathon_judge_assignments USING btree (user_id, active);

--
-- Name: hackathon_mentor_req_campus_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_mentor_req_campus_idx ON public.hackathon_mentor_requests USING btree (campus_id, status, created_at);

--
-- Name: hackathon_participants_campus_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_participants_campus_idx ON public.hackathon_participants USING btree (campus_id);

--
-- Name: hackathon_ps_edition_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_ps_edition_idx ON public.hackathon_problem_statements USING btree (edition_id, sort_order);

--
-- Name: hackathon_rep_reports_campus_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_rep_reports_campus_idx ON public.hackathon_rep_reports USING btree (campus_id, created_at DESC);

--
-- Name: hackathon_submissions_campus_round_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_submissions_campus_round_idx ON public.hackathon_submissions USING btree (campus_id, round, status);

--
-- Name: hackathon_team_meta_campus_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hackathon_team_meta_campus_status_idx ON public.hackathon_team_meta USING btree (campus_id, track_status);

--
-- Name: idx_notification_jobs_poll; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notification_jobs_poll ON public.notification_jobs USING btree (status, available_at) WHERE (status = ANY (ARRAY['PENDING'::public."NotificationJobStatus", 'RETRY_PENDING'::public."NotificationJobStatus"]));

--
-- Name: idx_notification_jobs_processing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notification_jobs_processing ON public.notification_jobs USING btree (status, locked_at) WHERE (status = 'PROCESSING'::public."NotificationJobStatus");

--
-- Name: issue_reports_event_id_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX issue_reports_event_id_status_idx ON public.issue_reports USING btree (event_id, status);

--
-- Name: jobs_lifecycle_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX jobs_lifecycle_key ON public.jobs USING btree (((payload ->> 'lifecycleKey'::text))) WHERE ((kind = 'email.send'::text) AND (payload ? 'lifecycleKey'::text));

--
-- Name: jobs_status_run_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX jobs_status_run_at_idx ON public.jobs USING btree (status, run_at);

--
-- Name: leadership_handover_requests_club_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leadership_handover_requests_club_id_idx ON public.leadership_handover_requests USING btree (club_id);

--
-- Name: mobile_auth_codes_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mobile_auth_codes_expires_at_idx ON public.mobile_auth_codes USING btree (expires_at);

--
-- Name: notification_jobs_idempotency_key_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX notification_jobs_idempotency_key_key ON public.notification_jobs USING btree (idempotency_key);

--
-- Name: notification_preferences_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX notification_preferences_user_id_key ON public.notification_preferences USING btree (user_id);

--
-- Name: notifications_idempotency_key_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX notifications_idempotency_key_key ON public.notifications USING btree (idempotency_key);

--
-- Name: notifications_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_user_id_created_at_idx ON public.notifications USING btree (user_id, created_at DESC);

--
-- Name: notifications_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_user_id_idx ON public.notifications USING btree (user_id);

--
-- Name: notifications_user_id_read_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_user_id_read_at_idx ON public.notifications USING btree (user_id, read_at);

--
-- Name: organisations_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX organisations_name_trgm_idx ON public.organisations USING gin (normalized_name public.gin_trgm_ops);

--
-- Name: organisations_normalized_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX organisations_normalized_name_key ON public.organisations USING btree (normalized_name);

--
-- Name: organiser_posts_fest_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX organiser_posts_fest_id_created_at_idx ON public.organiser_posts USING btree (fest_id, created_at DESC);

--
-- Name: participant_profiles_organisation_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX participant_profiles_organisation_id_idx ON public.participant_profiles USING btree (organisation_id);

--
-- Name: participant_profiles_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX participant_profiles_user_id_key ON public.participant_profiles USING btree (user_id);

--
-- Name: payments_gateway_order_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payments_gateway_order_id_key ON public.payments USING btree (gateway_order_id);

--
-- Name: payments_gateway_payment_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payments_gateway_payment_id_key ON public.payments USING btree (gateway_payment_id) WHERE (gateway_payment_id IS NOT NULL);

--
-- Name: payments_idempotency_key_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payments_idempotency_key_key ON public.payments USING btree (idempotency_key);

--
-- Name: payments_registration_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_registration_id_idx ON public.payments USING btree (registration_id);

--
-- Name: payments_status_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_status_created_at_idx ON public.payments USING btree (status, created_at);

--
-- Name: points_ledger_event_id_user_id_source_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX points_ledger_event_id_user_id_source_key ON public.points_ledger USING btree (event_id, user_id, source);

--
-- Name: points_ledger_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX points_ledger_user_id_idx ON public.points_ledger USING btree (user_id);

--
-- Name: project_contributors_invited_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_contributors_invited_email_idx ON public.project_contributors USING btree (invited_email);

--
-- Name: project_contributors_project_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_contributors_project_id_idx ON public.project_contributors USING btree (project_id);

--
-- Name: project_contributors_project_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX project_contributors_project_id_user_id_key ON public.project_contributors USING btree (project_id, user_id);

--
-- Name: project_contributors_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_contributors_user_id_idx ON public.project_contributors USING btree (user_id);

--
-- Name: project_likes_project_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_likes_project_id_idx ON public.project_likes USING btree (project_id);

--
-- Name: project_likes_project_id_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX project_likes_project_id_user_id_key ON public.project_likes USING btree (project_id, user_id);

--
-- Name: project_likes_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_likes_user_id_idx ON public.project_likes USING btree (user_id);

--
-- Name: project_links_project_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_links_project_id_idx ON public.project_links USING btree (project_id);

--
-- Name: project_moderation_actions_actor_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_moderation_actions_actor_id_idx ON public.project_moderation_actions USING btree (actor_id);

--
-- Name: project_moderation_actions_project_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_moderation_actions_project_id_idx ON public.project_moderation_actions USING btree (project_id);

--
-- Name: project_reports_project_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_reports_project_id_idx ON public.project_reports USING btree (project_id);

--
-- Name: project_reports_project_id_reporter_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX project_reports_project_id_reporter_id_key ON public.project_reports USING btree (project_id, reporter_id) WHERE (reporter_id IS NOT NULL);

--
-- Name: project_reports_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_reports_status_idx ON public.project_reports USING btree (status);

--
-- Name: project_slug_history_project_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_slug_history_project_id_idx ON public.project_slug_history USING btree (project_id);

--
-- Name: project_slug_history_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX project_slug_history_slug_key ON public.project_slug_history USING btree (slug);

--
-- Name: projects_category_visibility_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX projects_category_visibility_idx ON public.projects USING btree (category, visibility);

--
-- Name: projects_deleted_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX projects_deleted_at_idx ON public.projects USING btree (deleted_at);

--
-- Name: projects_owner_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX projects_owner_id_idx ON public.projects USING btree (owner_id);

--
-- Name: projects_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX projects_slug_key ON public.projects USING btree (slug);

--
-- Name: projects_visibility_published_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX projects_visibility_published_at_idx ON public.projects USING btree (visibility, published_at);

--
-- Name: push_tokens_device_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX push_tokens_device_id_key ON public.push_tokens USING btree (device_id);

--
-- Name: push_tokens_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX push_tokens_user_id_idx ON public.push_tokens USING btree (user_id);

--
-- Name: rate_limit_overrides_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX rate_limit_overrides_expires_at_idx ON public.rate_limit_overrides USING btree (expires_at);

--
-- Name: rate_limit_overrides_subject_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX rate_limit_overrides_subject_idx ON public.rate_limit_overrides USING btree (subject_type, subject, expires_at);

--
-- Name: refresh_tokens_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refresh_tokens_expires_at_idx ON public.refresh_tokens USING btree (expires_at);

--
-- Name: refresh_tokens_family_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refresh_tokens_family_id_idx ON public.refresh_tokens USING btree (family_id);

--
-- Name: refresh_tokens_token_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX refresh_tokens_token_hash_key ON public.refresh_tokens USING btree (token_hash);

--
-- Name: refresh_tokens_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refresh_tokens_user_id_idx ON public.refresh_tokens USING btree (user_id);

--
-- Name: registration_intents_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX registration_intents_expires_at_idx ON public.registration_intents USING btree (expires_at);

--
-- Name: registration_intents_user_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX registration_intents_user_status_idx ON public.registration_intents USING btree (user_id, status);

--
-- Name: result_audit_logs_actor_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX result_audit_logs_actor_id_idx ON public.result_audit_logs USING btree (actor_id);

--
-- Name: result_audit_logs_result_set_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX result_audit_logs_result_set_id_created_at_idx ON public.result_audit_logs USING btree (result_set_id, created_at);

--
-- Name: result_notification_outbox_result_set_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX result_notification_outbox_result_set_id_idx ON public.result_notification_outbox USING btree (result_set_id);

--
-- Name: result_notification_outbox_status_attempt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX result_notification_outbox_status_attempt_idx ON public.result_notification_outbox USING btree (delivery_status, attempt_count);

--
-- Name: result_reports_result_set_id_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX result_reports_result_set_id_status_idx ON public.result_reports USING btree (result_set_id, status);

--
-- Name: result_reports_set_rev_reporter_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX result_reports_set_rev_reporter_key ON public.result_reports USING btree (result_set_id, revision_id, reporter_id) WHERE (reporter_id IS NOT NULL);

--
-- Name: schedule_items_fest_id_starts_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX schedule_items_fest_id_starts_at_idx ON public.schedule_items USING btree (fest_id, starts_at);

--
-- Name: sponsors_fest_id_sort_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sponsors_fest_id_sort_order_idx ON public.sponsors USING btree (fest_id, sort_order);

--
-- Name: staff_incident_activity_incident_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_incident_activity_incident_idx ON public.staff_incident_activity USING btree (incident_id, created_at DESC);

--
-- Name: staff_incidents_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_incidents_event_idx ON public.staff_incidents USING btree (event_id);

--
-- Name: staff_incidents_fest_dept_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_incidents_fest_dept_idx ON public.staff_incidents USING btree (fest_id, department_id, status);

--
-- Name: staff_incidents_fest_status_sev_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_incidents_fest_status_sev_idx ON public.staff_incidents USING btree (fest_id, status, severity, created_at DESC);

--
-- Name: staff_incidents_reporter_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_incidents_reporter_idx ON public.staff_incidents USING btree (fest_id, reported_by);

--
-- Name: staff_operations_fest_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_operations_fest_time ON public.staff_operations USING btree (fest_id, updated_at DESC);

--
-- Name: staff_shift_attendance_fest_staff_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_shift_attendance_fest_staff_idx ON public.staff_shift_attendance USING btree (fest_id, staff_user_id);

--
-- Name: staff_shift_audit_shift_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_shift_audit_shift_created_idx ON public.staff_shift_audit USING btree (shift_id, created_at DESC);

--
-- Name: staff_shifts_active_overlap_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_shifts_active_overlap_idx ON public.staff_shifts USING btree (fest_id, assigned_to, starts_at, ends_at) WHERE (status = 'SCHEDULED'::text);

--
-- Name: staff_shifts_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_shifts_event_idx ON public.staff_shifts USING btree (event_id);

--
-- Name: staff_shifts_fest_assigned_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_shifts_fest_assigned_time_idx ON public.staff_shifts USING btree (fest_id, assigned_to, starts_at);

--
-- Name: staff_shifts_fest_dept_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_shifts_fest_dept_time_idx ON public.staff_shifts USING btree (fest_id, department_id, starts_at);

--
-- Name: staff_task_activity_task_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_task_activity_task_created_idx ON public.staff_task_activity USING btree (task_id, created_at DESC);

--
-- Name: staff_tasks_depends_on_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_tasks_depends_on_idx ON public.staff_tasks USING btree (depends_on);

--
-- Name: staff_tasks_due_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_tasks_due_at_idx ON public.staff_tasks USING btree (due_at) WHERE (status <> ALL (ARRAY['COMPLETED'::text, 'CANCELLED'::text]));

--
-- Name: staff_tasks_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_tasks_event_idx ON public.staff_tasks USING btree (event_id);

--
-- Name: staff_tasks_fest_assigned_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_tasks_fest_assigned_status_idx ON public.staff_tasks USING btree (fest_id, assigned_to, status);

--
-- Name: staff_tasks_fest_dept_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX staff_tasks_fest_dept_status_idx ON public.staff_tasks USING btree (fest_id, department_id, status);

--
-- Name: student_achievements_event_id_is_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX student_achievements_event_id_is_active_idx ON public.student_achievements USING btree (event_id, is_active);

--
-- Name: student_achievements_user_id_is_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX student_achievements_user_id_is_active_idx ON public.student_achievements USING btree (user_id, is_active);

--
-- Name: student_profile_curated_items_user_id_item_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX student_profile_curated_items_user_id_item_type_idx ON public.student_profile_curated_items USING btree (user_id, item_type);

--
-- Name: student_profile_curated_items_user_id_item_type_source_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX student_profile_curated_items_user_id_item_type_source_id_key ON public.student_profile_curated_items USING btree (user_id, item_type, source_id);

--
-- Name: student_profile_values_user_id_field_definition_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX student_profile_values_user_id_field_definition_id_key ON public.student_profile_values USING btree (user_id, field_definition_id);

--
-- Name: student_profiles_directory_listed_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX student_profiles_directory_listed_idx ON public.student_profiles USING btree (directory_listed);

--
-- Name: student_profiles_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX student_profiles_slug_key ON public.student_profiles USING btree (slug);

--
-- Name: student_profiles_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX student_profiles_user_id_key ON public.student_profiles USING btree (user_id);

--
-- Name: student_slug_history_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX student_slug_history_slug_key ON public.student_slug_history USING btree (slug);

--
-- Name: student_slug_history_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX student_slug_history_user_id_idx ON public.student_slug_history USING btree (user_id);

--
-- Name: support_ticket_messages_ticket_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX support_ticket_messages_ticket_created_idx ON public.support_ticket_messages USING btree (ticket_id, created_at, id);

--
-- Name: support_tickets_access_token_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX support_tickets_access_token_key ON public.support_tickets USING btree (access_token);

--
-- Name: support_tickets_fest_id_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX support_tickets_fest_id_status_idx ON public.support_tickets USING btree (fest_id, status);

--
-- Name: system_policies_published_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX system_policies_published_at_idx ON public.system_policies USING btree (published_at);

--
-- Name: teams_event_id_join_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX teams_event_id_join_code_key ON public.teams USING btree (event_id, join_code);

--
-- Name: teams_id_event_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX teams_id_event_id_key ON public.teams USING btree (id, event_id);

--
-- Name: tekron_auth_tokens_email_kind_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tekron_auth_tokens_email_kind_idx ON public.tekron_auth_tokens USING btree (email, kind);

--
-- Name: tekron_auth_tokens_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tekron_auth_tokens_expires_at_idx ON public.tekron_auth_tokens USING btree (expires_at);

--
-- Name: tekron_email_logs_recipient_email_template_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tekron_email_logs_recipient_email_template_key ON public.tekron_email_logs USING btree (recipient_email, template);

--
-- Name: tekron_email_logs_status_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tekron_email_logs_status_created_at_idx ON public.tekron_email_logs USING btree (status, created_at);

--
-- Name: tekron_events_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tekron_events_slug_key ON public.tekron_events USING btree (slug);

--
-- Name: tekron_profiles_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tekron_profiles_email_key ON public.tekron_profiles USING btree (email);

--
-- Name: tekron_registrations_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tekron_registrations_email_idx ON public.tekron_registrations USING btree (email);

--
-- Name: tekron_registrations_tekron_event_id_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tekron_registrations_tekron_event_id_email_key ON public.tekron_registrations USING btree (tekron_event_id, email);

--
-- Name: user_academic_profiles_batch_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_academic_profiles_batch_id_idx ON public.user_academic_profiles USING btree (batch_id);

--
-- Name: user_academic_profiles_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_academic_profiles_user_id_key ON public.user_academic_profiles USING btree (user_id);

--
-- Name: users_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_email_idx ON public.users USING btree (email);

--
-- Name: users_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email);

--
-- Name: users_google_sub_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_google_sub_idx ON public.users USING btree (google_sub);

--
-- Name: users_google_sub_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_google_sub_key ON public.users USING btree (google_sub);

--
-- Name: attendance_records audit_attendance_records_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_attendance_records_trigger AFTER INSERT OR DELETE OR UPDATE ON public.attendance_records FOR EACH ROW EXECUTE FUNCTION public.audit_attendance_records_changes();

--
-- Name: club_memberships audit_club_memberships_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_club_memberships_trigger AFTER INSERT OR DELETE OR UPDATE ON public.club_memberships FOR EACH ROW EXECUTE FUNCTION public.audit_club_membership_changes();

--
-- Name: club_memberships club_membership_sessions; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER club_membership_sessions AFTER INSERT OR UPDATE OF role, deleted_at ON public.club_memberships FOR EACH ROW WHEN (((CURRENT_USER = 'nst_app'::name) OR (public.current_user_id() IS NOT NULL))) EXECUTE FUNCTION public.apply_club_membership_sessions();

--
-- Name: users enforce_global_role_protection; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_global_role_protection BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.prevent_global_role_escalation();

--
-- Name: check_ins hackathon_guard_checkin; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hackathon_guard_checkin BEFORE INSERT ON public.check_ins FOR EACH ROW EXECUTE FUNCTION public.hackathon_guard_checkin();

--
-- Name: fest_result_entries hackathon_guard_handover; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hackathon_guard_handover BEFORE UPDATE OF prize_handed_over ON public.fest_result_entries FOR EACH ROW WHEN ((new.prize_handed_over IS DISTINCT FROM old.prize_handed_over)) EXECUTE FUNCTION public.hackathon_guard_handover();

--
-- Name: hackathon_campuses hackathon_link_event; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hackathon_link_event AFTER INSERT OR UPDATE OF event_id, edition_id ON public.hackathon_campuses FOR EACH ROW EXECUTE FUNCTION public.hackathon_link_event();

--
-- Name: hackathon_evaluations hackathon_lock_rubric; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hackathon_lock_rubric BEFORE INSERT ON public.hackathon_evaluations FOR EACH ROW EXECUTE FUNCTION public.hackathon_lock_rubric();

--
-- Name: event_registrations hackathon_register; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hackathon_register AFTER INSERT OR UPDATE OF event_id, user_id, team_id, deleted_at, registration_status ON public.event_registrations FOR EACH ROW EXECUTE FUNCTION public.hackathon_register();

--
-- Name: fest_results hackathon_result_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hackathon_result_change AFTER UPDATE OF status ON public.fest_results FOR EACH ROW EXECUTE FUNCTION public.hackathon_result_change();

--
-- Name: staff_operations staff_operations_notify; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_operations_notify AFTER INSERT OR UPDATE OF state ON public.staff_operations FOR EACH ROW EXECUTE FUNCTION public.tekron_ops_notify();

--
-- Name: staff_shifts staff_shift_notify; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_shift_notify AFTER INSERT OR UPDATE OF assigned_to ON public.staff_shifts FOR EACH ROW EXECUTE FUNCTION public.tekron_ops_notify();

--
-- Name: staff_tasks staff_task_notify; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER staff_task_notify AFTER INSERT OR UPDATE OF assigned_to ON public.staff_tasks FOR EACH ROW EXECUTE FUNCTION public.tekron_ops_notify();

--
-- Name: fest_members tekron_bind_active_member; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tekron_bind_active_member BEFORE INSERT OR UPDATE OF active ON public.fest_members FOR EACH ROW EXECUTE FUNCTION public.tekron_bind_active_member();

--
-- Name: certificates tekron_certificate_notice; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tekron_certificate_notice AFTER INSERT OR UPDATE OF issued_at, revoked_at ON public.certificates FOR EACH ROW EXECUTE FUNCTION public.tekron_lifecycle_transition();

--
-- Name: check_ins tekron_entry_review; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tekron_entry_review BEFORE INSERT ON public.check_ins FOR EACH ROW EXECUTE FUNCTION public.tekron_check_entry_review();

--
-- Name: events tekron_event_notice; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tekron_event_notice AFTER UPDATE OF fest_visibility, location_name ON public.events FOR EACH ROW EXECUTE FUNCTION public.tekron_lifecycle_transition();

--
-- Name: fest_members tekron_membership_revoked; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tekron_membership_revoked AFTER DELETE OR UPDATE OF active, user_id ON public.fest_members FOR EACH ROW EXECUTE FUNCTION public.tekron_end_assignments();

--
-- Name: hackathon_editions tekron_publish_registration; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tekron_publish_registration AFTER UPDATE OF status, reg_opens_at, reg_closes_at ON public.hackathon_editions FOR EACH ROW EXECUTE FUNCTION public.tekron_publish_registration();

--
-- Name: fest_results tekron_result_notice; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tekron_result_notice AFTER INSERT OR UPDATE OF status, published_at ON public.fest_results FOR EACH ROW EXECUTE FUNCTION public.tekron_lifecycle_transition();

--
-- Name: events trg_check_event_registration_mode_invariants; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_check_event_registration_mode_invariants BEFORE UPDATE OF registration_mode, state, registration_start_time, registration_end_time, end_time ON public.events FOR EACH ROW EXECUTE FUNCTION public.check_event_registration_mode_invariants();

--
-- Name: event_registrations trg_event_registrations_ticket_token; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_event_registrations_ticket_token BEFORE INSERT OR UPDATE ON public.event_registrations FOR EACH ROW EXECUTE FUNCTION public.tekron_assign_static_ticket_token();

--
-- Name: participant_profiles trg_participant_profiles_immutable_token; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_participant_profiles_immutable_token BEFORE UPDATE OF public_token ON public.participant_profiles FOR EACH ROW EXECUTE FUNCTION public.tekron_prevent_public_token_change();

--
-- Name: payments trg_payments_guard_runtime; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payments_guard_runtime BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.tekron_guard_payment_status_runtime();

--
-- Name: rate_limit_overrides trg_rate_limit_overrides_notify; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_rate_limit_overrides_notify AFTER INSERT OR DELETE OR UPDATE ON public.rate_limit_overrides FOR EACH STATEMENT EXECUTE FUNCTION public.notify_rate_limit_changed();

--
-- Name: rate_limit_settings trg_rate_limit_settings_notify; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_rate_limit_settings_notify AFTER INSERT OR DELETE OR UPDATE ON public.rate_limit_settings FOR EACH STATEMENT EXECUTE FUNCTION public.notify_rate_limit_changed();

--
-- Name: project_likes trigger_sync_project_like_count; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trigger_sync_project_like_count AFTER INSERT OR DELETE ON public.project_likes FOR EACH ROW EXECUTE FUNCTION public.sync_project_like_count();

--
-- Name: users trigger_user_student_provision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trigger_user_student_provision AFTER INSERT OR UPDATE OF global_role, deleted_at ON public.users FOR EACH ROW EXECUTE FUNCTION public.on_user_student_provision();

--
-- Name: academic_batches academic_batches_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_batches
    ADD CONSTRAINT academic_batches_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.academic_programs(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: announcements announcements_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_club_id_fkey FOREIGN KEY (club_id) REFERENCES public.clubs(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: announcements announcements_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: attendance_attempts attendance_attempts_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_attempts
    ADD CONSTRAINT attendance_attempts_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.attendance_sessions(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: attendance_attempts attendance_attempts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_attempts
    ADD CONSTRAINT attendance_attempts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: attendance_disputes attendance_disputes_attendance_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_disputes
    ADD CONSTRAINT attendance_disputes_attendance_record_id_fkey FOREIGN KEY (attendance_record_id) REFERENCES public.attendance_records(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: attendance_disputes attendance_disputes_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_disputes
    ADD CONSTRAINT attendance_disputes_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: attendance_disputes attendance_disputes_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_disputes
    ADD CONSTRAINT attendance_disputes_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: attendance_disputes attendance_disputes_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_disputes
    ADD CONSTRAINT attendance_disputes_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.attendance_sessions(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: attendance_disputes attendance_disputes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_disputes
    ADD CONSTRAINT attendance_disputes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: attendance_records attendance_records_marked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_marked_by_fkey FOREIGN KEY (marked_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: attendance_records attendance_records_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.attendance_sessions(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: attendance_records attendance_records_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: attendance_sessions attendance_sessions_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_sessions
    ADD CONSTRAINT attendance_sessions_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: attendance_sessions attendance_sessions_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_sessions
    ADD CONSTRAINT attendance_sessions_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: audit_logs audit_logs_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: auth_events auth_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_events
    ADD CONSTRAINT auth_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: award_project_links award_project_links_award_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_project_links
    ADD CONSTRAINT award_project_links_award_id_fkey FOREIGN KEY (award_id) REFERENCES public.event_awards(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: award_project_links award_project_links_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_project_links
    ADD CONSTRAINT award_project_links_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: award_recipient_members award_recipient_members_recipient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipient_members
    ADD CONSTRAINT award_recipient_members_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.award_recipients(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: award_recipient_members award_recipient_members_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipient_members
    ADD CONSTRAINT award_recipient_members_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: award_recipient_members award_recipient_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipient_members
    ADD CONSTRAINT award_recipient_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: award_recipients award_recipients_award_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipients
    ADD CONSTRAINT award_recipients_award_id_fkey FOREIGN KEY (award_id) REFERENCES public.event_awards(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: award_recipients award_recipients_exception_authorized_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipients
    ADD CONSTRAINT award_recipients_exception_authorized_by_fkey FOREIGN KEY (exception_authorized_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: award_recipients award_recipients_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipients
    ADD CONSTRAINT award_recipients_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: award_recipients award_recipients_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipients
    ADD CONSTRAINT award_recipients_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: award_recipients award_recipients_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.award_recipients
    ADD CONSTRAINT award_recipients_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: certificates certificates_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.certificates
    ADD CONSTRAINT certificates_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;

--
-- Name: certificates certificates_revoked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.certificates
    ADD CONSTRAINT certificates_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: certificates certificates_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.certificates
    ADD CONSTRAINT certificates_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: check_ins check_ins_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_by_user_id_fkey FOREIGN KEY (by_user_id) REFERENCES public.users(id);

--
-- Name: check_ins check_ins_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;

--
-- Name: check_ins check_ins_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON DELETE CASCADE;

--
-- Name: check_ins check_ins_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: club_memberships club_memberships_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.club_memberships
    ADD CONSTRAINT club_memberships_club_id_fkey FOREIGN KEY (club_id) REFERENCES public.clubs(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: club_memberships club_memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.club_memberships
    ADD CONSTRAINT club_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: departments departments_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: email_deliveries email_deliveries_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_deliveries
    ADD CONSTRAINT email_deliveries_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE SET NULL;

--
-- Name: email_deliveries email_deliveries_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_deliveries
    ADD CONSTRAINT email_deliveries_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE SET NULL;

--
-- Name: email_deliveries email_deliveries_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_deliveries
    ADD CONSTRAINT email_deliveries_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON DELETE SET NULL;

--
-- Name: event_audience_batches event_audience_batches_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_audience_batches
    ADD CONSTRAINT event_audience_batches_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.academic_batches(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_audience_batches event_audience_batches_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_audience_batches
    ADD CONSTRAINT event_audience_batches_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_awards event_awards_revision_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_awards
    ADD CONSTRAINT event_awards_revision_id_fkey FOREIGN KEY (revision_id) REFERENCES public.event_result_revisions(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: event_clubs event_clubs_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_clubs
    ADD CONSTRAINT event_clubs_club_id_fkey FOREIGN KEY (club_id) REFERENCES public.clubs(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_clubs event_clubs_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_clubs
    ADD CONSTRAINT event_clubs_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_feedback event_feedback_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_feedback
    ADD CONSTRAINT event_feedback_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;

--
-- Name: event_feedback event_feedback_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_feedback
    ADD CONSTRAINT event_feedback_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: event_form_fields event_form_fields_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_form_fields
    ADD CONSTRAINT event_form_fields_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_form_fields event_form_fields_field_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_form_fields
    ADD CONSTRAINT event_form_fields_field_definition_id_fkey FOREIGN KEY (field_definition_id) REFERENCES public.field_definitions(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_form_fields event_form_fields_form_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_form_fields
    ADD CONSTRAINT event_form_fields_form_id_fkey FOREIGN KEY (form_id) REFERENCES public.event_forms(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: event_forms event_forms_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_forms
    ADD CONSTRAINT event_forms_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_registration_responses event_registration_responses_event_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registration_responses
    ADD CONSTRAINT event_registration_responses_event_registration_id_fkey FOREIGN KEY (event_registration_id) REFERENCES public.event_registrations(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: event_registration_responses event_registration_responses_field_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registration_responses
    ADD CONSTRAINT event_registration_responses_field_definition_id_fkey FOREIGN KEY (field_definition_id) REFERENCES public.field_definitions(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_registration_responses event_registration_responses_form_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registration_responses
    ADD CONSTRAINT event_registration_responses_form_id_fkey FOREIGN KEY (form_id) REFERENCES public.event_forms(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_registrations event_registrations_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registrations
    ADD CONSTRAINT event_registrations_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_registrations event_registrations_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registrations
    ADD CONSTRAINT event_registrations_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: event_registrations event_registrations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registrations
    ADD CONSTRAINT event_registrations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_result_revisions event_result_revisions_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_revisions
    ADD CONSTRAINT event_result_revisions_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_result_revisions event_result_revisions_published_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_revisions
    ADD CONSTRAINT event_result_revisions_published_by_fkey FOREIGN KEY (published_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: event_result_revisions event_result_revisions_restored_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_revisions
    ADD CONSTRAINT event_result_revisions_restored_by_fkey FOREIGN KEY (restored_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: event_result_revisions event_result_revisions_result_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_revisions
    ADD CONSTRAINT event_result_revisions_result_set_id_fkey FOREIGN KEY (result_set_id) REFERENCES public.event_result_sets(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: event_result_revisions event_result_revisions_withdrawn_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_revisions
    ADD CONSTRAINT event_result_revisions_withdrawn_by_fkey FOREIGN KEY (withdrawn_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: event_result_sets event_result_sets_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_result_sets
    ADD CONSTRAINT event_result_sets_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: event_results event_results_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_results
    ADD CONSTRAINT event_results_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_results event_results_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_results
    ADD CONSTRAINT event_results_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_results event_results_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_results
    ADD CONSTRAINT event_results_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: event_slug_history event_slug_history_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_slug_history
    ADD CONSTRAINT event_slug_history_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: event_staff event_staff_added_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_staff
    ADD CONSTRAINT event_staff_added_by_fkey FOREIGN KEY (added_by) REFERENCES public.users(id);

--
-- Name: event_staff event_staff_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_staff
    ADD CONSTRAINT event_staff_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;

--
-- Name: event_staff event_staff_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_staff
    ADD CONSTRAINT event_staff_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: events events_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: events events_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id);

--
-- Name: events events_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id);

--
-- Name: faq_items faq_items_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.faq_items
    ADD CONSTRAINT faq_items_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: fest_members fest_members_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_members
    ADD CONSTRAINT fest_members_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;

--
-- Name: fest_members fest_members_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_members
    ADD CONSTRAINT fest_members_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: fest_members fest_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_members
    ADD CONSTRAINT fest_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: fest_result_entries fest_result_entries_handover_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_result_entries
    ADD CONSTRAINT fest_result_entries_handover_by_fkey FOREIGN KEY (handover_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: fest_result_entries fest_result_entries_result_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_result_entries
    ADD CONSTRAINT fest_result_entries_result_id_fkey FOREIGN KEY (result_id) REFERENCES public.fest_results(id) ON DELETE CASCADE;

--
-- Name: fest_result_entries fest_result_entries_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_result_entries
    ADD CONSTRAINT fest_result_entries_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE SET NULL;

--
-- Name: fest_result_entries fest_result_entries_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_result_entries
    ADD CONSTRAINT fest_result_entries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: fest_results fest_results_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_results
    ADD CONSTRAINT fest_results_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;

--
-- Name: fest_results fest_results_published_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fest_results
    ADD CONSTRAINT fest_results_published_by_fkey FOREIGN KEY (published_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: field_definitions field_definitions_created_by_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_definitions
    ADD CONSTRAINT field_definitions_created_by_club_id_fkey FOREIGN KEY (created_by_club_id) REFERENCES public.clubs(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: event_registrations fk_team_event; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_registrations
    ADD CONSTRAINT fk_team_event FOREIGN KEY (team_id, event_id) REFERENCES public.teams(id, event_id);

--
-- Name: hackathon_appeals hackathon_appeals_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_appeals
    ADD CONSTRAINT hackathon_appeals_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE;

--
-- Name: hackathon_appeals hackathon_appeals_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_appeals
    ADD CONSTRAINT hackathon_appeals_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_appeals hackathon_appeals_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_appeals
    ADD CONSTRAINT hackathon_appeals_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_appeals hackathon_appeals_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_appeals
    ADD CONSTRAINT hackathon_appeals_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;

--
-- Name: hackathon_broadcasts hackathon_broadcasts_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_broadcasts
    ADD CONSTRAINT hackathon_broadcasts_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE SET NULL;

--
-- Name: hackathon_broadcasts hackathon_broadcasts_edition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_broadcasts
    ADD CONSTRAINT hackathon_broadcasts_edition_id_fkey FOREIGN KEY (edition_id) REFERENCES public.hackathon_editions(id) ON DELETE CASCADE;

--
-- Name: hackathon_broadcasts hackathon_broadcasts_sent_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_broadcasts
    ADD CONSTRAINT hackathon_broadcasts_sent_by_fkey FOREIGN KEY (sent_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_campuses hackathon_campuses_edition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_campuses
    ADD CONSTRAINT hackathon_campuses_edition_id_fkey FOREIGN KEY (edition_id) REFERENCES public.hackathon_editions(id) ON DELETE CASCADE;

--
-- Name: hackathon_campuses hackathon_campuses_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_campuses
    ADD CONSTRAINT hackathon_campuses_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE RESTRICT;

--
-- Name: hackathon_campuses hackathon_campuses_faculty_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_campuses
    ADD CONSTRAINT hackathon_campuses_faculty_user_id_fkey FOREIGN KEY (faculty_user_id) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_campuses hackathon_campuses_lead_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_campuses
    ADD CONSTRAINT hackathon_campuses_lead_user_id_fkey FOREIGN KEY (lead_user_id) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_campuses hackathon_campuses_rep_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_campuses
    ADD CONSTRAINT hackathon_campuses_rep_user_id_fkey FOREIGN KEY (rep_user_id) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_editions hackathon_editions_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_editions
    ADD CONSTRAINT hackathon_editions_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_editions hackathon_editions_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_editions
    ADD CONSTRAINT hackathon_editions_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE RESTRICT;

--
-- Name: hackathon_evaluation_changes hackathon_evaluation_changes_changed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_evaluation_changes
    ADD CONSTRAINT hackathon_evaluation_changes_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_evaluation_changes hackathon_evaluation_changes_evaluation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_evaluation_changes
    ADD CONSTRAINT hackathon_evaluation_changes_evaluation_id_fkey FOREIGN KEY (evaluation_id) REFERENCES public.hackathon_evaluations(id) ON DELETE CASCADE;

--
-- Name: hackathon_evaluations hackathon_evaluations_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_evaluations
    ADD CONSTRAINT hackathon_evaluations_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE;

--
-- Name: hackathon_evaluations hackathon_evaluations_judge_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_evaluations
    ADD CONSTRAINT hackathon_evaluations_judge_user_id_fkey FOREIGN KEY (judge_user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: hackathon_evaluations hackathon_evaluations_rubric_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_evaluations
    ADD CONSTRAINT hackathon_evaluations_rubric_id_fkey FOREIGN KEY (rubric_id) REFERENCES public.hackathon_rubrics(id) ON DELETE RESTRICT;

--
-- Name: hackathon_evaluations hackathon_evaluations_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_evaluations
    ADD CONSTRAINT hackathon_evaluations_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;

--
-- Name: hackathon_judge_assignments hackathon_judge_assignments_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_assignments
    ADD CONSTRAINT hackathon_judge_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_judge_assignments hackathon_judge_assignments_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_assignments
    ADD CONSTRAINT hackathon_judge_assignments_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE;

--
-- Name: hackathon_judge_assignments hackathon_judge_assignments_edition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_assignments
    ADD CONSTRAINT hackathon_judge_assignments_edition_id_fkey FOREIGN KEY (edition_id) REFERENCES public.hackathon_editions(id) ON DELETE CASCADE;

--
-- Name: hackathon_judge_assignments hackathon_judge_assignments_panel_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_assignments
    ADD CONSTRAINT hackathon_judge_assignments_panel_id_fkey FOREIGN KEY (panel_id) REFERENCES public.hackathon_judging_panels(id) ON DELETE SET NULL;

--
-- Name: hackathon_judge_assignments hackathon_judge_assignments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_assignments
    ADD CONSTRAINT hackathon_judge_assignments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: hackathon_judge_team_assignments hackathon_judge_team_assignments_assignment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_team_assignments
    ADD CONSTRAINT hackathon_judge_team_assignments_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.hackathon_judge_assignments(id) ON DELETE CASCADE;

--
-- Name: hackathon_judge_team_assignments hackathon_judge_team_assignments_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_team_assignments
    ADD CONSTRAINT hackathon_judge_team_assignments_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE;

--
-- Name: hackathon_judge_team_assignments hackathon_judge_team_assignments_judge_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_team_assignments
    ADD CONSTRAINT hackathon_judge_team_assignments_judge_user_id_fkey FOREIGN KEY (judge_user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: hackathon_judge_team_assignments hackathon_judge_team_assignments_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judge_team_assignments
    ADD CONSTRAINT hackathon_judge_team_assignments_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;

--
-- Name: hackathon_judging_panels hackathon_judging_panels_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_judging_panels
    ADD CONSTRAINT hackathon_judging_panels_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE;

--
-- Name: hackathon_meal_claims hackathon_meal_claims_claimed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_meal_claims
    ADD CONSTRAINT hackathon_meal_claims_claimed_by_fkey FOREIGN KEY (claimed_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_meal_claims hackathon_meal_claims_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_meal_claims
    ADD CONSTRAINT hackathon_meal_claims_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON DELETE CASCADE;

--
-- Name: hackathon_meal_claims hackathon_meal_claims_slot_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_meal_claims
    ADD CONSTRAINT hackathon_meal_claims_slot_id_fkey FOREIGN KEY (slot_id) REFERENCES public.hackathon_meal_slots(id) ON DELETE CASCADE;

--
-- Name: hackathon_meal_slots hackathon_meal_slots_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_meal_slots
    ADD CONSTRAINT hackathon_meal_slots_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE;

--
-- Name: hackathon_mentor_requests hackathon_mentor_requests_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_mentor_requests
    ADD CONSTRAINT hackathon_mentor_requests_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE;

--
-- Name: hackathon_mentor_requests hackathon_mentor_requests_mentor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_mentor_requests
    ADD CONSTRAINT hackathon_mentor_requests_mentor_user_id_fkey FOREIGN KEY (mentor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_mentor_requests hackathon_mentor_requests_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_mentor_requests
    ADD CONSTRAINT hackathon_mentor_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: hackathon_mentor_requests hackathon_mentor_requests_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_mentor_requests
    ADD CONSTRAINT hackathon_mentor_requests_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;

--
-- Name: hackathon_participants hackathon_participants_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_participants
    ADD CONSTRAINT hackathon_participants_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE RESTRICT;

--
-- Name: hackathon_participants hackathon_participants_edition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_participants
    ADD CONSTRAINT hackathon_participants_edition_id_fkey FOREIGN KEY (edition_id) REFERENCES public.hackathon_editions(id) ON DELETE CASCADE;

--
-- Name: hackathon_participants hackathon_participants_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_participants
    ADD CONSTRAINT hackathon_participants_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON DELETE CASCADE;

--
-- Name: hackathon_participants hackathon_participants_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_participants
    ADD CONSTRAINT hackathon_participants_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: hackathon_participants hackathon_participants_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_participants
    ADD CONSTRAINT hackathon_participants_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_problem_statements hackathon_problem_statements_edition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_problem_statements
    ADD CONSTRAINT hackathon_problem_statements_edition_id_fkey FOREIGN KEY (edition_id) REFERENCES public.hackathon_editions(id) ON DELETE CASCADE;

--
-- Name: hackathon_rep_reports hackathon_rep_reports_author_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_rep_reports
    ADD CONSTRAINT hackathon_rep_reports_author_user_id_fkey FOREIGN KEY (author_user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: hackathon_rep_reports hackathon_rep_reports_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_rep_reports
    ADD CONSTRAINT hackathon_rep_reports_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE;

--
-- Name: hackathon_rubric_criteria hackathon_rubric_criteria_rubric_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_rubric_criteria
    ADD CONSTRAINT hackathon_rubric_criteria_rubric_id_fkey FOREIGN KEY (rubric_id) REFERENCES public.hackathon_rubrics(id) ON DELETE CASCADE;

--
-- Name: hackathon_rubrics hackathon_rubrics_edition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_rubrics
    ADD CONSTRAINT hackathon_rubrics_edition_id_fkey FOREIGN KEY (edition_id) REFERENCES public.hackathon_editions(id) ON DELETE CASCADE;

--
-- Name: hackathon_submissions hackathon_submissions_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_submissions
    ADD CONSTRAINT hackathon_submissions_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE RESTRICT;

--
-- Name: hackathon_submissions hackathon_submissions_edition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_submissions
    ADD CONSTRAINT hackathon_submissions_edition_id_fkey FOREIGN KEY (edition_id) REFERENCES public.hackathon_editions(id) ON DELETE CASCADE;

--
-- Name: hackathon_submissions hackathon_submissions_late_override_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_submissions
    ADD CONSTRAINT hackathon_submissions_late_override_by_fkey FOREIGN KEY (late_override_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_submissions hackathon_submissions_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_submissions
    ADD CONSTRAINT hackathon_submissions_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_submissions hackathon_submissions_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_submissions
    ADD CONSTRAINT hackathon_submissions_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;

--
-- Name: hackathon_team_meta hackathon_team_meta_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE RESTRICT;

--
-- Name: hackathon_team_meta hackathon_team_meta_direct_entry_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_direct_entry_approved_by_fkey FOREIGN KEY (direct_entry_approved_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_team_meta hackathon_team_meta_dq_campus_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_dq_campus_approved_by_fkey FOREIGN KEY (dq_campus_approved_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_team_meta hackathon_team_meta_dq_central_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_dq_central_approved_by_fkey FOREIGN KEY (dq_central_approved_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_team_meta hackathon_team_meta_edition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_edition_id_fkey FOREIGN KEY (edition_id) REFERENCES public.hackathon_editions(id) ON DELETE CASCADE;

--
-- Name: hackathon_team_meta hackathon_team_meta_id_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_id_verified_by_fkey FOREIGN KEY (id_verified_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_team_meta hackathon_team_meta_problem_statement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_problem_statement_id_fkey FOREIGN KEY (problem_statement_id) REFERENCES public.hackathon_problem_statements(id) ON DELETE SET NULL;

--
-- Name: hackathon_team_meta hackathon_team_meta_r2_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_r2_confirmed_by_fkey FOREIGN KEY (r2_confirmed_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_team_meta hackathon_team_meta_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_team_meta
    ADD CONSTRAINT hackathon_team_meta_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;

--
-- Name: hackathon_twists hackathon_twists_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_twists
    ADD CONSTRAINT hackathon_twists_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE CASCADE;

--
-- Name: hackathon_twists hackathon_twists_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_twists
    ADD CONSTRAINT hackathon_twists_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_winner_logistics hackathon_winner_logistics_campus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_logistics
    ADD CONSTRAINT hackathon_winner_logistics_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES public.hackathon_campuses(id) ON DELETE RESTRICT;

--
-- Name: hackathon_winner_logistics hackathon_winner_logistics_edition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_logistics
    ADD CONSTRAINT hackathon_winner_logistics_edition_id_fkey FOREIGN KEY (edition_id) REFERENCES public.hackathon_editions(id) ON DELETE CASCADE;

--
-- Name: hackathon_winner_logistics hackathon_winner_logistics_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_logistics
    ADD CONSTRAINT hackathon_winner_logistics_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;

--
-- Name: hackathon_winner_logistics hackathon_winner_logistics_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_logistics
    ADD CONSTRAINT hackathon_winner_logistics_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: hackathon_winner_member_docs hackathon_winner_member_docs_logistics_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_member_docs
    ADD CONSTRAINT hackathon_winner_member_docs_logistics_id_fkey FOREIGN KEY (logistics_id) REFERENCES public.hackathon_winner_logistics(id) ON DELETE CASCADE;

--
-- Name: hackathon_winner_member_docs hackathon_winner_member_docs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hackathon_winner_member_docs
    ADD CONSTRAINT hackathon_winner_member_docs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: issue_reports issue_reports_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.issue_reports
    ADD CONSTRAINT issue_reports_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;

--
-- Name: issue_reports issue_reports_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.issue_reports
    ADD CONSTRAINT issue_reports_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;

--
-- Name: issue_reports issue_reports_reporter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.issue_reports
    ADD CONSTRAINT issue_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.users(id);

--
-- Name: leadership_handover_requests leadership_handover_requests_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leadership_handover_requests
    ADD CONSTRAINT leadership_handover_requests_club_id_fkey FOREIGN KEY (club_id) REFERENCES public.clubs(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: leadership_handover_requests leadership_handover_requests_faculty_mentor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leadership_handover_requests
    ADD CONSTRAINT leadership_handover_requests_faculty_mentor_id_fkey FOREIGN KEY (faculty_mentor_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: leadership_handover_requests leadership_handover_requests_initiated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leadership_handover_requests
    ADD CONSTRAINT leadership_handover_requests_initiated_by_fkey FOREIGN KEY (initiated_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: leadership_handover_requests leadership_handover_requests_successor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leadership_handover_requests
    ADD CONSTRAINT leadership_handover_requests_successor_id_fkey FOREIGN KEY (successor_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: notification_preferences notification_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_preferences
    ADD CONSTRAINT notification_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: organisations organisations_alias_of_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organisations
    ADD CONSTRAINT organisations_alias_of_id_fkey FOREIGN KEY (alias_of_id) REFERENCES public.organisations(id) ON DELETE SET NULL;

--
-- Name: organisations organisations_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organisations
    ADD CONSTRAINT organisations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: organiser_posts organiser_posts_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organiser_posts
    ADD CONSTRAINT organiser_posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.users(id);

--
-- Name: organiser_posts organiser_posts_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organiser_posts
    ADD CONSTRAINT organiser_posts_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: participant_profiles participant_profiles_organisation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.participant_profiles
    ADD CONSTRAINT participant_profiles_organisation_id_fkey FOREIGN KEY (organisation_id) REFERENCES public.organisations(id) ON DELETE SET NULL;

--
-- Name: participant_profiles participant_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.participant_profiles
    ADD CONSTRAINT participant_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: payment_order_reservations payment_order_reservations_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_order_reservations
    ADD CONSTRAINT payment_order_reservations_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: payments payments_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON DELETE CASCADE;

--
-- Name: points_ledger points_ledger_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.points_ledger
    ADD CONSTRAINT points_ledger_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;

--
-- Name: points_ledger points_ledger_result_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.points_ledger
    ADD CONSTRAINT points_ledger_result_id_fkey FOREIGN KEY (result_id) REFERENCES public.fest_results(id) ON DELETE SET NULL;

--
-- Name: points_ledger points_ledger_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.points_ledger
    ADD CONSTRAINT points_ledger_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: project_contributors project_contributors_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_contributors
    ADD CONSTRAINT project_contributors_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: project_contributors project_contributors_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_contributors
    ADD CONSTRAINT project_contributors_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: project_likes project_likes_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_likes
    ADD CONSTRAINT project_likes_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: project_likes project_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_likes
    ADD CONSTRAINT project_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: project_links project_links_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_links
    ADD CONSTRAINT project_links_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: project_moderation_actions project_moderation_actions_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_moderation_actions
    ADD CONSTRAINT project_moderation_actions_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: project_moderation_actions project_moderation_actions_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_moderation_actions
    ADD CONSTRAINT project_moderation_actions_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: project_reports project_reports_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_reports
    ADD CONSTRAINT project_reports_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: project_reports project_reports_reporter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_reports
    ADD CONSTRAINT project_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: project_reports project_reports_resolved_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_reports
    ADD CONSTRAINT project_reports_resolved_by_id_fkey FOREIGN KEY (resolved_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: project_slug_history project_slug_history_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_slug_history
    ADD CONSTRAINT project_slug_history_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: projects projects_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: push_tokens push_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_tokens
    ADD CONSTRAINT push_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: rate_limit_overrides rate_limit_overrides_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rate_limit_overrides
    ADD CONSTRAINT rate_limit_overrides_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: rate_limit_settings rate_limit_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rate_limit_settings
    ADD CONSTRAINT rate_limit_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: refresh_tokens refresh_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: registration_intents registration_intents_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registration_intents
    ADD CONSTRAINT registration_intents_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;

--
-- Name: registration_intents registration_intents_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registration_intents
    ADD CONSTRAINT registration_intents_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON DELETE SET NULL;

--
-- Name: registration_intents registration_intents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registration_intents
    ADD CONSTRAINT registration_intents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

--
-- Name: result_audit_logs result_audit_logs_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_audit_logs
    ADD CONSTRAINT result_audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: result_audit_logs result_audit_logs_result_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_audit_logs
    ADD CONSTRAINT result_audit_logs_result_set_id_fkey FOREIGN KEY (result_set_id) REFERENCES public.event_result_sets(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: result_audit_logs result_audit_logs_revision_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_audit_logs
    ADD CONSTRAINT result_audit_logs_revision_id_fkey FOREIGN KEY (revision_id) REFERENCES public.event_result_revisions(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: result_notification_outbox result_notification_outbox_recipient_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_notification_outbox
    ADD CONSTRAINT result_notification_outbox_recipient_user_id_fkey FOREIGN KEY (recipient_user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: result_notification_outbox result_notification_outbox_result_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_notification_outbox
    ADD CONSTRAINT result_notification_outbox_result_set_id_fkey FOREIGN KEY (result_set_id) REFERENCES public.event_result_sets(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: result_notification_outbox result_notification_outbox_revision_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_notification_outbox
    ADD CONSTRAINT result_notification_outbox_revision_id_fkey FOREIGN KEY (revision_id) REFERENCES public.event_result_revisions(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: result_reports result_reports_reporter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_reports
    ADD CONSTRAINT result_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: result_reports result_reports_resolved_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_reports
    ADD CONSTRAINT result_reports_resolved_by_id_fkey FOREIGN KEY (resolved_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: result_reports result_reports_result_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_reports
    ADD CONSTRAINT result_reports_result_set_id_fkey FOREIGN KEY (result_set_id) REFERENCES public.event_result_sets(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: result_reports result_reports_revision_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_reports
    ADD CONSTRAINT result_reports_revision_id_fkey FOREIGN KEY (revision_id) REFERENCES public.event_result_revisions(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: schedule_items schedule_items_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_items
    ADD CONSTRAINT schedule_items_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE SET NULL;

--
-- Name: schedule_items schedule_items_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedule_items
    ADD CONSTRAINT schedule_items_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: sponsors sponsors_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sponsors
    ADD CONSTRAINT sponsors_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: staff_incident_activity staff_incident_activity_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incident_activity
    ADD CONSTRAINT staff_incident_activity_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_incident_activity staff_incident_activity_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incident_activity
    ADD CONSTRAINT staff_incident_activity_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.staff_incidents(id) ON DELETE CASCADE;

--
-- Name: staff_incidents staff_incidents_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incidents
    ADD CONSTRAINT staff_incidents_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_incidents staff_incidents_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incidents
    ADD CONSTRAINT staff_incidents_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE RESTRICT;

--
-- Name: staff_incidents staff_incidents_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incidents
    ADD CONSTRAINT staff_incidents_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE SET NULL;

--
-- Name: staff_incidents staff_incidents_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incidents
    ADD CONSTRAINT staff_incidents_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: staff_incidents staff_incidents_reported_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_incidents
    ADD CONSTRAINT staff_incidents_reported_by_fkey FOREIGN KEY (reported_by) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_operation_reads staff_operation_reads_operation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_operation_reads
    ADD CONSTRAINT staff_operation_reads_operation_id_fkey FOREIGN KEY (operation_id) REFERENCES public.staff_operations(id) ON DELETE CASCADE;

--
-- Name: staff_operation_reads staff_operation_reads_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_operation_reads
    ADD CONSTRAINT staff_operation_reads_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);

--
-- Name: staff_operations staff_operations_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_operations
    ADD CONSTRAINT staff_operations_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.users(id);

--
-- Name: staff_operations staff_operations_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_operations
    ADD CONSTRAINT staff_operations_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id);

--
-- Name: staff_operations staff_operations_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_operations
    ADD CONSTRAINT staff_operations_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id);

--
-- Name: staff_shift_attendance staff_shift_attendance_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_attendance
    ADD CONSTRAINT staff_shift_attendance_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: staff_shift_attendance staff_shift_attendance_recorded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_attendance
    ADD CONSTRAINT staff_shift_attendance_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_shift_attendance staff_shift_attendance_shift_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_attendance
    ADD CONSTRAINT staff_shift_attendance_shift_id_fkey FOREIGN KEY (shift_id) REFERENCES public.staff_shifts(id) ON DELETE CASCADE;

--
-- Name: staff_shift_attendance staff_shift_attendance_staff_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_attendance
    ADD CONSTRAINT staff_shift_attendance_staff_user_id_fkey FOREIGN KEY (staff_user_id) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_shift_audit staff_shift_audit_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_audit
    ADD CONSTRAINT staff_shift_audit_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_shift_audit staff_shift_audit_attendance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_audit
    ADD CONSTRAINT staff_shift_audit_attendance_id_fkey FOREIGN KEY (attendance_id) REFERENCES public.staff_shift_attendance(id) ON DELETE SET NULL;

--
-- Name: staff_shift_audit staff_shift_audit_shift_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shift_audit
    ADD CONSTRAINT staff_shift_audit_shift_id_fkey FOREIGN KEY (shift_id) REFERENCES public.staff_shifts(id) ON DELETE CASCADE;

--
-- Name: staff_shifts staff_shifts_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shifts
    ADD CONSTRAINT staff_shifts_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_shifts staff_shifts_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shifts
    ADD CONSTRAINT staff_shifts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_shifts staff_shifts_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shifts
    ADD CONSTRAINT staff_shifts_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE RESTRICT;

--
-- Name: staff_shifts staff_shifts_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shifts
    ADD CONSTRAINT staff_shifts_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE SET NULL;

--
-- Name: staff_shifts staff_shifts_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_shifts
    ADD CONSTRAINT staff_shifts_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: staff_task_activity staff_task_activity_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_task_activity
    ADD CONSTRAINT staff_task_activity_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_task_activity staff_task_activity_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_task_activity
    ADD CONSTRAINT staff_task_activity_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.staff_tasks(id) ON DELETE CASCADE;

--
-- Name: staff_tasks staff_tasks_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_tasks
    ADD CONSTRAINT staff_tasks_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_tasks staff_tasks_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_tasks
    ADD CONSTRAINT staff_tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE RESTRICT;

--
-- Name: staff_tasks staff_tasks_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_tasks
    ADD CONSTRAINT staff_tasks_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;

--
-- Name: staff_tasks staff_tasks_depends_on_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_tasks
    ADD CONSTRAINT staff_tasks_depends_on_fkey FOREIGN KEY (depends_on) REFERENCES public.staff_tasks(id) ON DELETE SET NULL;

--
-- Name: staff_tasks staff_tasks_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_tasks
    ADD CONSTRAINT staff_tasks_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE SET NULL;

--
-- Name: staff_tasks staff_tasks_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_tasks
    ADD CONSTRAINT staff_tasks_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: student_achievements student_achievements_award_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_award_id_fkey FOREIGN KEY (award_id) REFERENCES public.event_awards(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: student_achievements student_achievements_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: student_achievements student_achievements_linked_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_linked_project_id_fkey FOREIGN KEY (linked_project_id) REFERENCES public.projects(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: student_achievements student_achievements_recipient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.award_recipients(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: student_achievements student_achievements_result_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_result_set_id_fkey FOREIGN KEY (result_set_id) REFERENCES public.event_result_sets(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: student_achievements student_achievements_revision_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_revision_id_fkey FOREIGN KEY (revision_id) REFERENCES public.event_result_revisions(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: student_achievements student_achievements_team_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: student_achievements student_achievements_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_achievements
    ADD CONSTRAINT student_achievements_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: student_profile_curated_items student_profile_curated_items_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_profile_curated_items
    ADD CONSTRAINT student_profile_curated_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: student_profile_values student_profile_values_field_definition_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_profile_values
    ADD CONSTRAINT student_profile_values_field_definition_id_fkey FOREIGN KEY (field_definition_id) REFERENCES public.field_definitions(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: student_profile_values student_profile_values_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_profile_values
    ADD CONSTRAINT student_profile_values_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: student_profiles student_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_profiles
    ADD CONSTRAINT student_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: student_slug_history student_slug_history_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_slug_history
    ADD CONSTRAINT student_slug_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: support_ticket_messages support_ticket_messages_sender_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_ticket_messages
    ADD CONSTRAINT support_ticket_messages_sender_user_id_fkey FOREIGN KEY (sender_user_id) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: support_ticket_messages support_ticket_messages_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_ticket_messages
    ADD CONSTRAINT support_ticket_messages_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.support_tickets(id) ON DELETE CASCADE;

--
-- Name: support_tickets support_tickets_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: support_tickets support_tickets_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE SET NULL;

--
-- Name: support_tickets support_tickets_fest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_fest_id_fkey FOREIGN KEY (fest_id) REFERENCES public.fests(id) ON DELETE CASCADE;

--
-- Name: support_tickets support_tickets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

--
-- Name: system_policies system_policies_published_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_policies
    ADD CONSTRAINT system_policies_published_by_id_fkey FOREIGN KEY (published_by_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: teams teams_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: teams teams_leader_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_leader_id_fkey FOREIGN KEY (leader_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: tekron_desk_actions tekron_desk_actions_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_desk_actions
    ADD CONSTRAINT tekron_desk_actions_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);

--
-- Name: tekron_desk_actions tekron_desk_actions_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_desk_actions
    ADD CONSTRAINT tekron_desk_actions_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.event_registrations(id) ON DELETE CASCADE;

--
-- Name: tekron_entry_reviews tekron_entry_reviews_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_entry_reviews
    ADD CONSTRAINT tekron_entry_reviews_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;

--
-- Name: tekron_entry_reviews tekron_entry_reviews_participant_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_entry_reviews
    ADD CONSTRAINT tekron_entry_reviews_participant_fkey FOREIGN KEY (participant) REFERENCES public.users(id);

--
-- Name: tekron_entry_reviews tekron_entry_reviews_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_entry_reviews
    ADD CONSTRAINT tekron_entry_reviews_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.users(id);

--
-- Name: tekron_registrations tekron_registrations_tekron_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tekron_registrations
    ADD CONSTRAINT tekron_registrations_tekron_event_id_fkey FOREIGN KEY (tekron_event_id) REFERENCES public.tekron_events(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: user_academic_profiles user_academic_profiles_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_academic_profiles
    ADD CONSTRAINT user_academic_profiles_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: user_academic_profiles user_academic_profiles_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_academic_profiles
    ADD CONSTRAINT user_academic_profiles_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.academic_batches(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: user_academic_profiles user_academic_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_academic_profiles
    ADD CONSTRAINT user_academic_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: tekron_email_logs Admin or system reads tekron_email_logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin or system reads tekron_email_logs" ON public.tekron_email_logs FOR SELECT USING ((public.is_tekron_admin() OR public.is_tekron_system()));

--
-- Name: tekron_email_logs Admin or system updates tekron_email_logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin or system updates tekron_email_logs" ON public.tekron_email_logs FOR UPDATE USING ((public.is_tekron_admin() OR public.is_tekron_system())) WITH CHECK ((public.is_tekron_admin() OR public.is_tekron_system()));

--
-- Name: tekron_email_logs Admin queues tekron_email_logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin queues tekron_email_logs" ON public.tekron_email_logs FOR INSERT WITH CHECK (public.is_tekron_admin());

--
-- Name: tekron_registrations Admin updates tekron_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin updates tekron_registrations" ON public.tekron_registrations FOR UPDATE USING (public.is_tekron_admin()) WITH CHECK (public.is_tekron_admin());

--
-- Name: project_contributors Allow ALL on project_contributors; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow ALL on project_contributors" ON public.project_contributors USING ((((public.current_user_id() IS NOT NULL) AND (user_id = public.current_user_id())) OR ((public.current_user_id() IS NOT NULL) AND (invited_email = ( SELECT users.email
   FROM public.users
  WHERE (users.id = public.current_user_id())))) OR ((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = project_contributors.project_id) AND (p.owner_id = public.current_user_id()))))) OR ((public.current_user_id() IS NOT NULL) AND (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])))));

--
-- Name: project_links Allow ALL on project_links; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow ALL on project_links" ON public.project_links USING ((EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = project_links.project_id) AND (((public.current_user_id() IS NOT NULL) AND (p.owner_id = public.current_user_id())) OR ((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM public.users u
          WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))))))));

--
-- Name: project_slug_history Allow ALL on project_slug_history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow ALL on project_slug_history" ON public.project_slug_history USING (((public.current_user_id() IS NOT NULL) AND ((EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = project_slug_history.project_id) AND (p.owner_id = public.current_user_id())))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))));

--
-- Name: clubs Allow CLUB_ADMIN to UPDATE clubs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow CLUB_ADMIN to UPDATE clubs" ON public.clubs FOR UPDATE USING (public.has_club_role(id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text])) WITH CHECK (public.has_club_role(id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text]));

--
-- Name: attendance_records Allow DELETE on attendance_records; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on attendance_records" ON public.attendance_records FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole")))));

--
-- Name: attendance_sessions Allow DELETE on attendance_sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on attendance_sessions" ON public.attendance_sessions FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))));

--
-- Name: event_audience_batches Allow DELETE on event_audience_batches; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on event_audience_batches" ON public.event_audience_batches FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = event_audience_batches.event_id) AND (((e.state = 'DRAFT'::public."EventState") AND (EXISTS ( SELECT 1
           FROM public.event_clubs ec
          WHERE ((ec.event_id = e.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))) OR (EXISTS ( SELECT 1
           FROM public.event_clubs ec
          WHERE ((ec.event_id = e.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
           FROM public.users u
          WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))))));

--
-- Name: event_clubs Allow DELETE on event_clubs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on event_clubs" ON public.event_clubs FOR DELETE USING ((public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]) OR (EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = event_clubs.event_id) AND (e.created_by = public.current_user_id())))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs primary_ec
  WHERE ((primary_ec.event_id = event_clubs.event_id) AND (primary_ec.is_primary = true) AND public.has_club_role(primary_ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: event_registrations Allow DELETE on event_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on event_registrations" ON public.event_registrations FOR DELETE USING ((user_id = public.current_user_id()));

--
-- Name: event_results Allow DELETE on event_results; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on event_results" ON public.event_results FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole")))));

--
-- Name: project_likes Allow DELETE on project_likes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on project_likes" ON public.project_likes FOR DELETE USING (((public.current_user_id() IS NOT NULL) AND ((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))));

--
-- Name: projects Allow DELETE on projects; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on projects" ON public.projects FOR DELETE USING ((((public.current_user_id() IS NOT NULL) AND (owner_id = public.current_user_id())) OR ((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))));

--
-- Name: system_policies Allow DELETE on system_policies; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on system_policies" ON public.system_policies FOR DELETE TO nst_app USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: teams Allow DELETE on teams; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow DELETE on teams" ON public.teams FOR DELETE USING (((leader_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: attendance_attempts Allow INSERT on attendance_attempts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on attendance_attempts" ON public.attendance_attempts FOR INSERT TO nst_app WITH CHECK (((user_id = public.current_user_id()) OR (public.current_user_id() IS NULL)));

--
-- Name: attendance_disputes Allow INSERT on attendance_disputes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on attendance_disputes" ON public.attendance_disputes FOR INSERT WITH CHECK ((user_id = public.current_user_id()));

--
-- Name: attendance_records Allow INSERT on attendance_records; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on attendance_records" ON public.attendance_records FOR INSERT WITH CHECK (((marked_by = public.current_user_id()) OR (user_id = public.current_user_id())));

--
-- Name: attendance_sessions Allow INSERT on attendance_sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on attendance_sessions" ON public.attendance_sessions FOR INSERT WITH CHECK (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = attendance_sessions.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: audit_logs Allow INSERT on audit_logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on audit_logs" ON public.audit_logs FOR INSERT TO nst_app WITH CHECK (((actor_id = public.current_user_id()) OR (public.current_user_id() IS NULL)));

--
-- Name: event_audience_batches Allow INSERT on event_audience_batches; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on event_audience_batches" ON public.event_audience_batches FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = event_audience_batches.event_id) AND (((e.state = 'DRAFT'::public."EventState") AND (EXISTS ( SELECT 1
           FROM public.event_clubs ec
          WHERE ((ec.event_id = e.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))) OR (EXISTS ( SELECT 1
           FROM public.event_clubs ec
          WHERE ((ec.event_id = e.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
           FROM public.users u
          WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))))));

--
-- Name: event_clubs Allow INSERT on event_clubs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on event_clubs" ON public.event_clubs FOR INSERT WITH CHECK (((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = event_clubs.event_id) AND (e.created_by = public.current_user_id())))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs primary_ec
  WHERE ((primary_ec.event_id = event_clubs.event_id) AND (primary_ec.is_primary = true) AND public.has_club_role(primary_ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: event_registrations Allow INSERT on event_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on event_registrations" ON public.event_registrations FOR INSERT WITH CHECK ((user_id = public.current_user_id()));

--
-- Name: event_results Allow INSERT on event_results; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on event_results" ON public.event_results FOR INSERT WITH CHECK (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_results.event_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: event_slug_history Allow INSERT on event_slug_history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on event_slug_history" ON public.event_slug_history FOR INSERT WITH CHECK ((public.current_user_id() IS NOT NULL));

--
-- Name: events Allow INSERT on events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on events" ON public.events FOR INSERT WITH CHECK (((state = 'DRAFT'::public."EventState") AND ((EXISTS ( SELECT 1
   FROM public.club_memberships cm
  WHERE ((cm.user_id = public.current_user_id()) AND ((cm.role)::text = ANY (ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])) AND (cm.deleted_at IS NULL)))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))));

--
-- Name: project_likes Allow INSERT on project_likes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on project_likes" ON public.project_likes FOR INSERT WITH CHECK (((public.current_user_id() IS NOT NULL) AND (user_id = public.current_user_id()) AND (EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = project_likes.project_id) AND (p.visibility = 'PUBLISHED'::public."ProjectVisibility") AND (p.deleted_at IS NULL) AND (p.owner_id <> public.current_user_id()))))));

--
-- Name: project_moderation_actions Allow INSERT on project_moderation_actions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on project_moderation_actions" ON public.project_moderation_actions FOR INSERT WITH CHECK (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: project_reports Allow INSERT on project_reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on project_reports" ON public.project_reports FOR INSERT WITH CHECK (((reporter_id = public.current_user_id()) AND (EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = project_reports.project_id) AND (p.deleted_at IS NULL) AND (p.visibility = 'PUBLISHED'::public."ProjectVisibility"))))));

--
-- Name: projects Allow INSERT on projects; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on projects" ON public.projects FOR INSERT WITH CHECK (((public.current_user_id() IS NOT NULL) AND (owner_id = public.current_user_id())));

--
-- Name: system_policies Allow INSERT on system_policies; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on system_policies" ON public.system_policies FOR INSERT TO nst_app WITH CHECK (((public.current_user_id() IS NULL) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: teams Allow INSERT on teams; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow INSERT on teams" ON public.teams FOR INSERT WITH CHECK ((public.current_user_id() IS NOT NULL));

--
-- Name: rate_limit_overrides Allow PLATFORM_ADMIN DELETE on rate_limit_overrides; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN DELETE on rate_limit_overrides" ON public.rate_limit_overrides FOR DELETE TO nst_app USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: rate_limit_settings Allow PLATFORM_ADMIN DELETE on rate_limit_settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN DELETE on rate_limit_settings" ON public.rate_limit_settings FOR DELETE TO nst_app USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: academic_batches Allow PLATFORM_ADMIN INSERT on academic_batches; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN INSERT on academic_batches" ON public.academic_batches FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole")))));

--
-- Name: academic_programs Allow PLATFORM_ADMIN INSERT on academic_programs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN INSERT on academic_programs" ON public.academic_programs FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole")))));

--
-- Name: rate_limit_overrides Allow PLATFORM_ADMIN INSERT on rate_limit_overrides; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN INSERT on rate_limit_overrides" ON public.rate_limit_overrides FOR INSERT TO nst_app WITH CHECK (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: rate_limit_settings Allow PLATFORM_ADMIN INSERT on rate_limit_settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN INSERT on rate_limit_settings" ON public.rate_limit_settings FOR INSERT TO nst_app WITH CHECK (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: auth_events Allow PLATFORM_ADMIN SELECT on auth_events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN SELECT on auth_events" ON public.auth_events FOR SELECT TO nst_app USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: rate_limit_overrides Allow PLATFORM_ADMIN SELECT on rate_limit_overrides; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN SELECT on rate_limit_overrides" ON public.rate_limit_overrides FOR SELECT USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: rate_limit_settings Allow PLATFORM_ADMIN SELECT on rate_limit_settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN SELECT on rate_limit_settings" ON public.rate_limit_settings FOR SELECT USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: academic_batches Allow PLATFORM_ADMIN UPDATE on academic_batches; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN UPDATE on academic_batches" ON public.academic_batches FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole")))));

--
-- Name: academic_programs Allow PLATFORM_ADMIN UPDATE on academic_programs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN UPDATE on academic_programs" ON public.academic_programs FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole")))));

--
-- Name: rate_limit_overrides Allow PLATFORM_ADMIN UPDATE on rate_limit_overrides; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN UPDATE on rate_limit_overrides" ON public.rate_limit_overrides FOR UPDATE TO nst_app USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: rate_limit_settings Allow PLATFORM_ADMIN UPDATE on rate_limit_settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN UPDATE on rate_limit_settings" ON public.rate_limit_settings FOR UPDATE TO nst_app USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: clubs Allow PLATFORM_ADMIN and FACULTY_ADMIN to UPDATE clubs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN and FACULTY_ADMIN to UPDATE clubs" ON public.clubs FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))));

--
-- Name: clubs Allow PLATFORM_ADMIN to INSERT clubs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow PLATFORM_ADMIN to INSERT clubs" ON public.clubs FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole")))));

--
-- Name: academic_batches Allow SELECT on academic_batches; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on academic_batches" ON public.academic_batches FOR SELECT USING (true);

--
-- Name: academic_programs Allow SELECT on academic_programs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on academic_programs" ON public.academic_programs FOR SELECT USING (true);

--
-- Name: attendance_attempts Allow SELECT on attendance_attempts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on attendance_attempts" ON public.attendance_attempts FOR SELECT TO nst_app USING (((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM (public.attendance_sessions s
     JOIN public.event_clubs ec ON ((s.event_id = ec.event_id)))
  WHERE ((s.id = attendance_attempts.session_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: attendance_disputes Allow SELECT on attendance_disputes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on attendance_disputes" ON public.attendance_disputes FOR SELECT USING (((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = attendance_disputes.event_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: attendance_records Allow SELECT on attendance_records; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on attendance_records" ON public.attendance_records FOR SELECT USING (((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM (public.attendance_sessions s
     JOIN public.event_clubs ec ON ((s.event_id = ec.event_id)))
  WHERE ((s.id = attendance_records.session_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: attendance_sessions Allow SELECT on attendance_sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on attendance_sessions" ON public.attendance_sessions FOR SELECT USING (((public.current_user_id() IS NOT NULL) AND ((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = attendance_sessions.event_id) AND (((e.state = ANY (ARRAY['PUBLISHED'::public."EventState", 'ARCHIVED'::public."EventState", 'CANCELLED'::public."EventState"])) AND (e.visibility = ANY (ARRAY['PUBLIC'::public."EventVisibility", 'UNLISTED'::public."EventVisibility"]))) OR ((e.state = ANY (ARRAY['PUBLISHED'::public."EventState", 'ARCHIVED'::public."EventState", 'CANCELLED'::public."EventState"])) AND (e.visibility = 'RESTRICTED'::public."EventVisibility") AND (EXISTS ( SELECT 1
           FROM public.event_registrations er
          WHERE ((er.event_id = e.id) AND (er.user_id = public.current_user_id()) AND (er.registration_status = 'REGISTERED'::public."RegistrationStatus") AND (er.deleted_at IS NULL))))) OR (EXISTS ( SELECT 1
           FROM public.event_clubs ec
          WHERE ((ec.event_id = e.id) AND public.is_active_club_member(ec.club_id, public.current_user_id())))) OR (e.created_by = public.current_user_id()))))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))));

--
-- Name: audit_logs Allow SELECT on audit_logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on audit_logs" ON public.audit_logs FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))));

--
-- Name: clubs Allow SELECT on clubs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on clubs" ON public.clubs FOR SELECT USING (true);

--
-- Name: event_audience_batches Allow SELECT on event_audience_batches; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on event_audience_batches" ON public.event_audience_batches FOR SELECT USING (true);

--
-- Name: event_clubs Allow SELECT on event_clubs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on event_clubs" ON public.event_clubs FOR SELECT USING (true);

--
-- Name: event_form_fields Allow SELECT on event_form_fields; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on event_form_fields" ON public.event_form_fields FOR SELECT USING (((public.current_user_id() IS NOT NULL) AND ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_form_fields.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text, 'FACULTY_MENTOR'::text])))) OR ((form_id IS NULL) AND (EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = event_form_fields.event_id) AND (e.state = 'PUBLISHED'::public."EventState") AND (e.deleted_at IS NULL) AND ((e.audience = 'ALL_STUDENTS'::public."EventAudience") OR (EXISTS ( SELECT 1
           FROM (public.event_audience_batches eab
             JOIN public.user_academic_profiles uap ON ((uap.batch_id = eab.batch_id)))
          WHERE ((eab.event_id = e.id) AND (uap.user_id = public.current_user_id()))))))))) OR ((form_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.event_forms ef
  WHERE ((ef.id = event_form_fields.form_id) AND (ef.event_id = event_form_fields.event_id) AND (ef.published_at IS NOT NULL) AND ((ef.release_at IS NULL) OR (ef.release_at <= now())) AND (EXISTS ( SELECT 1
           FROM public.event_registrations er
          WHERE ((er.event_id = event_form_fields.event_id) AND (er.user_id = public.current_user_id()) AND (er.registration_status = 'REGISTERED'::public."RegistrationStatus") AND (er.deleted_at IS NULL)))))))))));

--
-- Name: event_forms Allow SELECT on event_forms; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on event_forms" ON public.event_forms FOR SELECT TO nst_app USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_forms.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text, 'FACULTY_MENTOR'::text])))) OR ((published_at IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.event_registrations er
  WHERE ((er.event_id = event_forms.event_id) AND (er.user_id = public.current_user_id()) AND (er.registration_status = 'REGISTERED'::public."RegistrationStatus") AND (er.deleted_at IS NULL)))))));

--
-- Name: event_registration_responses Allow SELECT on event_registration_responses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on event_registration_responses" ON public.event_registration_responses FOR SELECT USING (((EXISTS ( SELECT 1
   FROM public.event_registrations er
  WHERE ((er.id = event_registration_responses.event_registration_id) AND (er.user_id = public.current_user_id())))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM (public.event_registrations er
     JOIN public.event_clubs ec ON ((ec.event_id = er.event_id)))
  WHERE ((er.id = event_registration_responses.event_registration_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text, 'FACULTY_MENTOR'::text]))))));

--
-- Name: event_registrations Allow SELECT on event_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on event_registrations" ON public.event_registrations FOR SELECT TO nst_app USING (((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_registrations.event_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: event_results Allow SELECT on event_results; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on event_results" ON public.event_results FOR SELECT USING ((public.current_user_id() IS NOT NULL));

--
-- Name: event_slug_history Allow SELECT on event_slug_history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on event_slug_history" ON public.event_slug_history FOR SELECT USING (true);

--
-- Name: events Allow SELECT on events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on events" ON public.events FOR SELECT USING ((((state = ANY (ARRAY['PUBLISHED'::public."EventState", 'ARCHIVED'::public."EventState", 'CANCELLED'::public."EventState"])) AND (visibility = ANY (ARRAY['PUBLIC'::public."EventVisibility", 'UNLISTED'::public."EventVisibility"]))) OR ((public.current_user_id() IS NOT NULL) AND (((state = ANY (ARRAY['PUBLISHED'::public."EventState", 'ARCHIVED'::public."EventState", 'CANCELLED'::public."EventState"])) AND (visibility = 'RESTRICTED'::public."EventVisibility")) OR (created_by = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = events.id) AND public.is_active_club_member(ec.club_id, public.current_user_id())))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))))));

--
-- Name: project_contributors Allow SELECT on project_contributors; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on project_contributors" ON public.project_contributors FOR SELECT USING ((((status = 'ACCEPTED'::public."ContributorStatus") AND (EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = project_contributors.project_id) AND (p.visibility = 'PUBLISHED'::public."ProjectVisibility") AND (p.deleted_at IS NULL))))) OR ((public.current_user_id() IS NOT NULL) AND (user_id = public.current_user_id())) OR ((public.current_user_id() IS NOT NULL) AND (invited_email = ( SELECT users.email
   FROM public.users
  WHERE (users.id = public.current_user_id())))) OR ((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = project_contributors.project_id) AND (p.owner_id = public.current_user_id()))))) OR ((public.current_user_id() IS NOT NULL) AND (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])))));

--
-- Name: project_likes Allow SELECT on project_likes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on project_likes" ON public.project_likes FOR SELECT USING (true);

--
-- Name: project_links Allow SELECT on project_links; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on project_links" ON public.project_links FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = project_links.project_id) AND (((p.visibility = 'PUBLISHED'::public."ProjectVisibility") AND (p.deleted_at IS NULL)) OR ((public.current_user_id() IS NOT NULL) AND (p.owner_id = public.current_user_id())) OR ((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM public.users u
          WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))) OR ((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM public.project_contributors pc
          WHERE ((pc.project_id = p.id) AND (pc.user_id = public.current_user_id()) AND (pc.status = 'ACCEPTED'::public."ContributorStatus"))))))))));

--
-- Name: project_moderation_actions Allow SELECT on project_moderation_actions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on project_moderation_actions" ON public.project_moderation_actions FOR SELECT USING (((public.current_user_id() IS NOT NULL) AND ((public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])) OR (EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = project_moderation_actions.project_id) AND (p.owner_id = public.current_user_id())))))));

--
-- Name: project_reports Allow SELECT on project_reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on project_reports" ON public.project_reports FOR SELECT USING (((public.current_user_id() IS NOT NULL) AND (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text]))));

--
-- Name: project_slug_history Allow SELECT on project_slug_history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on project_slug_history" ON public.project_slug_history FOR SELECT USING (true);

--
-- Name: projects Allow SELECT on projects; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on projects" ON public.projects FOR SELECT USING ((((visibility = 'PUBLISHED'::public."ProjectVisibility") AND (deleted_at IS NULL)) OR ((public.current_user_id() IS NOT NULL) AND (owner_id = public.current_user_id())) OR ((public.current_user_id() IS NOT NULL) AND (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])))));

--
-- Name: system_policies Allow SELECT on system_policies; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on system_policies" ON public.system_policies FOR SELECT USING (true);

--
-- Name: teams Allow SELECT on teams; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow SELECT on teams" ON public.teams FOR SELECT USING (((public.current_user_id() IS NOT NULL) AND (deleted_at IS NULL) AND ((leader_id = public.current_user_id()) OR public.is_team_member(id, public.current_user_id()) OR public.can_view_team_event(event_id, public.current_user_id()))));

--
-- Name: attendance_disputes Allow UPDATE on attendance_disputes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on attendance_disputes" ON public.attendance_disputes FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = attendance_disputes.event_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = attendance_disputes.event_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: attendance_records Allow UPDATE on attendance_records; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on attendance_records" ON public.attendance_records FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole")))));

--
-- Name: attendance_sessions Allow UPDATE on attendance_sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on attendance_sessions" ON public.attendance_sessions FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = attendance_sessions.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = attendance_sessions.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: event_clubs Allow UPDATE on event_clubs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on event_clubs" ON public.event_clubs FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = event_clubs.event_id) AND (e.created_by = public.current_user_id())))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs primary_ec
  WHERE ((primary_ec.event_id = event_clubs.event_id) AND (primary_ec.is_primary = true) AND public.has_club_role(primary_ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = event_clubs.event_id) AND (e.created_by = public.current_user_id())))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs primary_ec
  WHERE ((primary_ec.event_id = event_clubs.event_id) AND (primary_ec.is_primary = true) AND public.has_club_role(primary_ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: event_registrations Allow UPDATE on event_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on event_registrations" ON public.event_registrations FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_registrations.event_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_registrations.event_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: event_results Allow UPDATE on event_results; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on event_results" ON public.event_results FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_results.event_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_results.event_id) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: events Allow UPDATE on events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on events" ON public.events FOR UPDATE USING ((((state = 'DRAFT'::public."EventState") AND (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = events.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = events.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = events.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text])))))) WITH CHECK ((((state = 'DRAFT'::public."EventState") AND (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = events.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = events.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['FACULTY_MENTOR'::text])))) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = events.id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text]))))));

--
-- Name: project_reports Allow UPDATE on project_reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on project_reports" ON public.project_reports FOR UPDATE USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: projects Allow UPDATE on projects; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on projects" ON public.projects FOR UPDATE USING ((((public.current_user_id() IS NOT NULL) AND (owner_id = public.current_user_id())) OR ((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))));

--
-- Name: system_policies Allow UPDATE on system_policies; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on system_policies" ON public.system_policies FOR UPDATE TO nst_app USING (((public.current_user_id() IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: teams Allow UPDATE on teams; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow UPDATE on teams" ON public.teams FOR UPDATE USING (((leader_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole")))))) WITH CHECK (((leader_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = 'PLATFORM_ADMIN'::public."GlobalRole"))))));

--
-- Name: user_academic_profiles Allow admins ALL on user_academic_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow admins ALL on user_academic_profiles" ON public.user_academic_profiles TO nst_app USING ((public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text]))) WITH CHECK ((public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])));

--
-- Name: field_definitions Allow admins and club organizers to DELETE field_definitions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow admins and club organizers to DELETE field_definitions" ON public.field_definitions FOR DELETE USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR ((created_by_club_id IS NOT NULL) AND public.has_club_role(created_by_club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))));

--
-- Name: field_definitions Allow admins and club organizers to INSERT field_definitions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow admins and club organizers to INSERT field_definitions" ON public.field_definitions FOR INSERT WITH CHECK (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR ((created_by_club_id IS NOT NULL) AND public.has_club_role(created_by_club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))));

--
-- Name: field_definitions Allow admins and club organizers to UPDATE field_definitions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow admins and club organizers to UPDATE field_definitions" ON public.field_definitions FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR ((created_by_club_id IS NOT NULL) AND public.has_club_role(created_by_club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))) WITH CHECK (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR ((created_by_club_id IS NOT NULL) AND public.has_club_role(created_by_club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))));

--
-- Name: field_definitions Allow authenticated users to SELECT field_definitions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated users to SELECT field_definitions" ON public.field_definitions FOR SELECT USING ((public.current_user_id() IS NOT NULL));

--
-- Name: users Allow global admins to INSERT users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow global admins to INSERT users" ON public.users FOR INSERT WITH CHECK ((public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])));

--
-- Name: users Allow global admins to UPDATE users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow global admins to UPDATE users" ON public.users FOR UPDATE USING ((public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])));

--
-- Name: club_memberships Allow members DELETE for Admins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow members DELETE for Admins" ON public.club_memberships FOR DELETE USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.deleted_at IS NULL) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text]) AND (role <> ALL (ARRAY['FACULTY_MENTOR'::public."ClubRole", 'CLUB_ADMIN'::public."ClubRole"])))));

--
-- Name: club_memberships Allow members INSERT for Admins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow members INSERT for Admins" ON public.club_memberships FOR INSERT WITH CHECK ((((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.deleted_at IS NULL) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text]) AND (role <> ALL (ARRAY['FACULTY_MENTOR'::public."ClubRole", 'CLUB_ADMIN'::public."ClubRole"])))) AND ((role <> 'FACULTY_MENTOR'::public."ClubRole") OR (EXISTS ( SELECT 1
   FROM public.users tu
  WHERE ((tu.id = club_memberships.user_id) AND (tu.deleted_at IS NULL) AND (tu.global_role = ANY (ARRAY['FACULTY_MENTOR'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole", 'PLATFORM_ADMIN'::public."GlobalRole"]))))))));

--
-- Name: club_memberships Allow members UPDATE for Admins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow members UPDATE for Admins" ON public.club_memberships FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.deleted_at IS NULL) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text]) AND (role <> ALL (ARRAY['FACULTY_MENTOR'::public."ClubRole", 'CLUB_ADMIN'::public."ClubRole"]))))) WITH CHECK ((((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.deleted_at IS NULL) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text]) AND (role <> ALL (ARRAY['FACULTY_MENTOR'::public."ClubRole", 'CLUB_ADMIN'::public."ClubRole"])))) AND ((role <> 'FACULTY_MENTOR'::public."ClubRole") OR (EXISTS ( SELECT 1
   FROM public.users tu
  WHERE ((tu.id = club_memberships.user_id) AND (tu.deleted_at IS NULL) AND (tu.global_role = ANY (ARRAY['FACULTY_MENTOR'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole", 'PLATFORM_ADMIN'::public."GlobalRole"]))))))));

--
-- Name: club_memberships Allow members and admins to SELECT club_memberships; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow members and admins to SELECT club_memberships" ON public.club_memberships FOR SELECT USING (((deleted_at IS NULL) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR ((public.current_user_id() IS NOT NULL) AND public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text]))));

--
-- Name: mobile_auth_codes Allow nst_app ALL on mobile_auth_codes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow nst_app ALL on mobile_auth_codes" ON public.mobile_auth_codes TO nst_app USING (true) WITH CHECK (true);

--
-- Name: auth_events Allow nst_app INSERT on auth_events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow nst_app INSERT on auth_events" ON public.auth_events FOR INSERT TO nst_app WITH CHECK (true);

--
-- Name: auth_events Allow nst_worker DELETE on auth_events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow nst_worker DELETE on auth_events" ON public.auth_events FOR DELETE TO nst_worker USING (true);

--
-- Name: auth_events Allow nst_worker SELECT on auth_events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow nst_worker SELECT on auth_events" ON public.auth_events FOR SELECT TO nst_worker USING (true);

--
-- Name: event_form_fields Allow organizers to DELETE event_form_fields; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow organizers to DELETE event_form_fields" ON public.event_form_fields FOR DELETE USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_form_fields.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))));

--
-- Name: event_forms Allow organizers to DELETE event_forms; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow organizers to DELETE event_forms" ON public.event_forms FOR DELETE USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_forms.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))));

--
-- Name: event_form_fields Allow organizers to INSERT event_form_fields; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow organizers to INSERT event_form_fields" ON public.event_form_fields FOR INSERT WITH CHECK ((((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_form_fields.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))) AND ((form_id IS NULL) OR (EXISTS ( SELECT 1
   FROM public.event_forms ef
  WHERE ((ef.id = event_form_fields.form_id) AND (ef.event_id = event_form_fields.event_id)))))));

--
-- Name: event_forms Allow organizers to INSERT event_forms; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow organizers to INSERT event_forms" ON public.event_forms FOR INSERT WITH CHECK (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_forms.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))));

--
-- Name: event_form_fields Allow organizers to UPDATE event_form_fields; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow organizers to UPDATE event_form_fields" ON public.event_form_fields FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_form_fields.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))))) WITH CHECK ((((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_form_fields.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))) AND ((form_id IS NULL) OR (EXISTS ( SELECT 1
   FROM public.event_forms ef
  WHERE ((ef.id = event_form_fields.form_id) AND (ef.event_id = event_form_fields.event_id)))))));

--
-- Name: event_forms Allow organizers to UPDATE event_forms; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow organizers to UPDATE event_forms" ON public.event_forms FOR UPDATE TO nst_app USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_forms.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text])))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_clubs ec
  WHERE ((ec.event_id = event_forms.event_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))));

--
-- Name: event_registrations Allow owner UPDATE on event_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow owner UPDATE on event_registrations" ON public.event_registrations FOR UPDATE USING (((user_id = public.current_user_id()) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text))) WITH CHECK (((user_id = public.current_user_id()) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text)));

--
-- Name: student_profiles Allow owners and admins to DELETE student_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow owners and admins to DELETE student_profiles" ON public.student_profiles FOR DELETE USING ((((public.current_user_id() IS NOT NULL) AND (user_id = public.current_user_id())) OR (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text]))));

--
-- Name: student_profiles Allow owners and admins to UPDATE student_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow owners and admins to UPDATE student_profiles" ON public.student_profiles FOR UPDATE USING ((((public.current_user_id() IS NOT NULL) AND (user_id = public.current_user_id())) OR (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text]))));

--
-- Name: student_profile_curated_items Allow owners to ALL on student_profile_curated_items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow owners to ALL on student_profile_curated_items" ON public.student_profile_curated_items USING ((((public.current_user_id() IS NOT NULL) AND (user_id = public.current_user_id())) OR (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text]))));

--
-- Name: student_slug_history Allow owners to ALL on student_slug_history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow owners to ALL on student_slug_history" ON public.student_slug_history USING ((((public.current_user_id() IS NOT NULL) AND (user_id = public.current_user_id())) OR (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text]))));

--
-- Name: student_profiles Allow owners to INSERT student_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow owners to INSERT student_profiles" ON public.student_profiles FOR INSERT WITH CHECK (((public.current_user_id() IS NOT NULL) AND (user_id = public.current_user_id())));

--
-- Name: authorized_students Allow platform admin ALL on authorized_students; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow platform admin ALL on authorized_students" ON public.authorized_students TO nst_app USING ((public.current_user_global_role() = 'PLATFORM_ADMIN'::text)) WITH CHECK ((public.current_user_global_role() = 'PLATFORM_ADMIN'::text));

--
-- Name: auth_events Allow postgres access to auth_events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow postgres access to auth_events" ON public.auth_events TO postgres USING (true) WITH CHECK (true);

--
-- Name: student_profiles Allow public SELECT on student_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow public SELECT on student_profiles" ON public.student_profiles FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = student_profiles.user_id) AND (u.deleted_at IS NULL)))));

--
-- Name: users Allow scoped SELECT on users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow scoped SELECT on users" ON public.users FOR SELECT USING (((id = public.current_user_id()) OR (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])) OR public.can_see_user_as_organizer(id) OR public.is_published_project_participant(id) OR public.is_published_result_winner(id) OR public.is_student_profile_public(id)));

--
-- Name: events Allow soft-DELETE on events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow soft-DELETE on events" ON public.events FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))));

--
-- Name: event_registration_responses Allow students and admins to INSERT event_registration_response; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow students and admins to INSERT event_registration_response" ON public.event_registration_responses FOR INSERT WITH CHECK ((((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_registrations er
  WHERE ((er.id = event_registration_responses.event_registration_id) AND (er.user_id = public.current_user_id()) AND (((event_registration_responses.form_id IS NULL) AND (er.registration_status = ANY (ARRAY['REGISTERED'::public."RegistrationStatus", 'WAITLISTED'::public."RegistrationStatus"]))) OR ((event_registration_responses.form_id IS NOT NULL) AND (er.registration_status = 'REGISTERED'::public."RegistrationStatus"))) AND (er.deleted_at IS NULL))))) AND ((form_id IS NULL) OR (EXISTS ( SELECT 1
   FROM (public.event_forms ef
     JOIN public.event_registrations er ON ((er.event_id = ef.event_id)))
  WHERE ((ef.id = event_registration_responses.form_id) AND (er.id = event_registration_responses.event_registration_id) AND (ef.published_at IS NOT NULL) AND ((ef.release_at IS NULL) OR (ef.release_at <= now())) AND ((ef.close_at IS NULL) OR (ef.close_at > now()))))))));

--
-- Name: event_registration_responses Allow students and admins to UPDATE event_registration_response; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow students and admins to UPDATE event_registration_response" ON public.event_registration_responses FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_registrations er
  WHERE ((er.id = event_registration_responses.event_registration_id) AND (er.user_id = public.current_user_id()) AND (((event_registration_responses.form_id IS NULL) AND (er.registration_status = ANY (ARRAY['REGISTERED'::public."RegistrationStatus", 'WAITLISTED'::public."RegistrationStatus"]))) OR ((event_registration_responses.form_id IS NOT NULL) AND (er.registration_status = 'REGISTERED'::public."RegistrationStatus"))) AND (er.deleted_at IS NULL)))))) WITH CHECK ((((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_registrations er
  WHERE ((er.id = event_registration_responses.event_registration_id) AND (er.user_id = public.current_user_id()) AND (((event_registration_responses.form_id IS NULL) AND (er.registration_status = ANY (ARRAY['REGISTERED'::public."RegistrationStatus", 'WAITLISTED'::public."RegistrationStatus"]))) OR ((event_registration_responses.form_id IS NOT NULL) AND (er.registration_status = 'REGISTERED'::public."RegistrationStatus"))) AND (er.deleted_at IS NULL))))) AND ((form_id IS NULL) OR (EXISTS ( SELECT 1
   FROM (public.event_forms ef
     JOIN public.event_registrations er ON ((er.event_id = ef.event_id)))
  WHERE ((ef.id = event_registration_responses.form_id) AND (er.id = event_registration_responses.event_registration_id) AND (ef.published_at IS NOT NULL) AND ((ef.release_at IS NULL) OR (ef.release_at <= now())) AND ((ef.close_at IS NULL) OR (ef.close_at > now()))))))));

--
-- Name: student_profile_values Allow students to DELETE own profile values; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow students to DELETE own profile values" ON public.student_profile_values FOR DELETE USING (((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: student_profile_values Allow students to INSERT own profile values; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow students to INSERT own profile values" ON public.student_profile_values FOR INSERT WITH CHECK (((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: student_profile_values Allow students to SELECT own profile values; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow students to SELECT own profile values" ON public.student_profile_values FOR SELECT USING (((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: student_profile_values Allow students to UPDATE own profile values; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow students to UPDATE own profile values" ON public.student_profile_values FOR UPDATE USING (((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))))) WITH CHECK (((user_id = public.current_user_id()) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"])))))));

--
-- Name: event_registration_responses Allow students, organizers, and admins to DELETE event_registra; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow students, organizers, and admins to DELETE event_registra" ON public.event_registration_responses FOR DELETE USING (((EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = public.current_user_id()) AND (u.global_role = ANY (ARRAY['PLATFORM_ADMIN'::public."GlobalRole", 'FACULTY_ADMIN'::public."GlobalRole"]))))) OR (EXISTS ( SELECT 1
   FROM public.event_registrations er
  WHERE ((er.id = event_registration_responses.event_registration_id) AND (er.user_id = public.current_user_id())))) OR (EXISTS ( SELECT 1
   FROM (public.event_registrations er
     JOIN public.event_clubs ec ON ((ec.event_id = er.event_id)))
  WHERE ((er.id = event_registration_responses.event_registration_id) AND (ec.is_primary = true) AND public.has_club_role(ec.club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'CORE_MEMBER'::text]))))));

--
-- Name: event_registrations Allow system SELECT on event_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow system SELECT on event_registrations" ON public.event_registrations FOR SELECT USING ((current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text));

--
-- Name: user_academic_profiles Allow users INSERT own user_academic_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow users INSERT own user_academic_profiles" ON public.user_academic_profiles FOR INSERT TO nst_app WITH CHECK ((user_id = public.current_user_id()));

--
-- Name: user_academic_profiles Allow users SELECT all user_academic_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow users SELECT all user_academic_profiles" ON public.user_academic_profiles FOR SELECT TO nst_app USING ((public.current_user_id() IS NOT NULL));

--
-- Name: users Allow users to UPDATE own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow users to UPDATE own profile" ON public.users FOR UPDATE USING ((id = public.current_user_id())) WITH CHECK ((id = public.current_user_id()));

--
-- Name: refresh_tokens Allow users to insert own refresh_tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow users to insert own refresh_tokens" ON public.refresh_tokens FOR INSERT TO nst_app WITH CHECK ((user_id = public.current_user_id()));

--
-- Name: refresh_tokens Allow users to read own refresh_tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow users to read own refresh_tokens" ON public.refresh_tokens FOR SELECT TO nst_app USING ((user_id = public.current_user_id()));

--
-- Name: refresh_tokens Allow users to update own refresh_tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow users to update own refresh_tokens" ON public.refresh_tokens FOR UPDATE TO nst_app USING ((user_id = public.current_user_id())) WITH CHECK ((user_id = public.current_user_id()));

--
-- Name: tekron_events Anyone reads non-draft tekron_events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone reads non-draft tekron_events" ON public.tekron_events FOR SELECT USING (((status <> 'draft'::text) OR public.is_tekron_admin()));

--
-- Name: notification_jobs Authenticated users can enqueue jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can enqueue jobs" ON public.notification_jobs FOR INSERT WITH CHECK ((public.current_user_id() IS NOT NULL));

--
-- Name: announcements Enable delete for creator and admins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable delete for creator and admins" ON public.announcements FOR DELETE TO nst_app USING (((created_by = public.current_user_id()) OR (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text]))));

--
-- Name: leadership_handover_requests Enable insert for club admins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable insert for club admins" ON public.leadership_handover_requests FOR INSERT TO nst_app WITH CHECK (public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text]));

--
-- Name: announcements Enable insert for club admins and platform admins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable insert for club admins and platform admins" ON public.announcements FOR INSERT TO nst_app WITH CHECK (((public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])) OR ((club_id IS NOT NULL) AND public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text]))));

--
-- Name: announcements Enable read for all authenticated users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable read for all authenticated users" ON public.announcements FOR SELECT TO nst_app USING (true);

--
-- Name: leadership_handover_requests Enable read for club admins, faculty, platform admins, and part; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable read for club admins, faculty, platform admins, and part" ON public.leadership_handover_requests FOR SELECT TO nst_app USING (((public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])) OR (initiated_by = public.current_user_id()) OR (successor_id = public.current_user_id()) OR public.has_club_role(club_id, public.current_user_id(), ARRAY['CLUB_ADMIN'::text, 'FACULTY_MENTOR'::text])));

--
-- Name: leadership_handover_requests Enable update for participants and mentors; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable update for participants and mentors" ON public.leadership_handover_requests FOR UPDATE TO nst_app USING (((public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text])) OR (initiated_by = public.current_user_id()) OR (successor_id = public.current_user_id()) OR public.has_club_role(club_id, public.current_user_id(), ARRAY['FACULTY_MENTOR'::text])));

--
-- Name: announcements Enable update/delete for creator and admins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable update/delete for creator and admins" ON public.announcements FOR UPDATE TO nst_app USING (((created_by = public.current_user_id()) OR (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text]))));

--
-- Name: tekron_profiles Owner or admin inserts tekron_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner or admin inserts tekron_profiles" ON public.tekron_profiles FOR INSERT WITH CHECK (((email = public.current_tekron_email()) OR (public.is_tekron_admin() AND (NOT is_onboarded))));

--
-- Name: tekron_profiles Owner or admin reads tekron_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner or admin reads tekron_profiles" ON public.tekron_profiles FOR SELECT USING (((email = public.current_tekron_email()) OR public.is_tekron_admin()));

--
-- Name: tekron_registrations Owner or admin reads tekron_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner or admin reads tekron_registrations" ON public.tekron_registrations FOR SELECT USING (((email = public.current_tekron_email()) OR public.is_tekron_admin()));

--
-- Name: tekron_profiles Owner or admin updates tekron_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner or admin updates tekron_profiles" ON public.tekron_profiles FOR UPDATE USING (((email = public.current_tekron_email()) OR (public.is_tekron_admin() AND (NOT is_onboarded)))) WITH CHECK (((email = public.current_tekron_email()) OR (public.is_tekron_admin() AND (NOT is_onboarded))));

--
-- Name: tekron_registrations Owner registers directly, admin imports tekron_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner registers directly, admin imports tekron_registrations" ON public.tekron_registrations FOR INSERT WITH CHECK ((((email = public.current_tekron_email()) AND (source = 'direct'::text) AND (EXISTS ( SELECT 1
   FROM public.tekron_events e
  WHERE ((e.id = tekron_registrations.tekron_event_id) AND (e.status = 'published'::text))))) OR public.is_tekron_admin()));

--
-- Name: rate_limit_overrides Postgres superuser access to rate_limit_overrides; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Postgres superuser access to rate_limit_overrides" ON public.rate_limit_overrides TO postgres USING (true) WITH CHECK (true);

--
-- Name: notification_jobs System can insert notification jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "System can insert notification jobs" ON public.notification_jobs FOR INSERT TO nst_app WITH CHECK (true);

--
-- Name: notifications System can insert notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "System can insert notifications" ON public.notifications FOR INSERT TO nst_app WITH CHECK (true);

--
-- Name: notification_jobs System can read notification jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "System can read notification jobs" ON public.notification_jobs FOR SELECT TO nst_app USING (true);

--
-- Name: notification_jobs System can retry and replay notification jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "System can retry and replay notification jobs" ON public.notification_jobs FOR UPDATE TO nst_app USING ((status = ANY (ARRAY['FAILED'::public."NotificationJobStatus", 'DEAD_LETTER'::public."NotificationJobStatus"]))) WITH CHECK (((status = 'PENDING'::public."NotificationJobStatus") AND (attempt_count = 0) AND (last_error IS NULL) AND ((ticket_ids IS NULL) OR (ticket_ids = 'null'::jsonb))));

--
-- Name: notifications System can update notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "System can update notifications" ON public.notifications FOR UPDATE TO nst_app USING (true) WITH CHECK (true);

--
-- Name: tekron_auth_tokens System manages tekron_auth_tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "System manages tekron_auth_tokens" ON public.tekron_auth_tokens USING (public.is_tekron_system()) WITH CHECK (public.is_tekron_system());

--
-- Name: notifications Users can delete their own notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete their own notifications" ON public.notifications FOR DELETE USING ((user_id = public.current_user_id()));

--
-- Name: push_tokens Users can delete their own push tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete their own push tokens" ON public.push_tokens FOR DELETE USING ((user_id = public.current_user_id()));

--
-- Name: notification_preferences Users can insert their own notification preferences; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own notification preferences" ON public.notification_preferences FOR INSERT WITH CHECK ((user_id = public.current_user_id()));

--
-- Name: push_tokens Users can insert their own push tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own push tokens" ON public.push_tokens FOR INSERT WITH CHECK ((user_id = public.current_user_id()));

--
-- Name: notification_preferences Users can update their own notification preferences; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own notification preferences" ON public.notification_preferences FOR UPDATE USING ((user_id = public.current_user_id()));

--
-- Name: notifications Users can update their own notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own notifications" ON public.notifications FOR UPDATE USING ((user_id = public.current_user_id()));

--
-- Name: push_tokens Users can update their own push tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own push tokens" ON public.push_tokens FOR UPDATE USING ((user_id = public.current_user_id()));

--
-- Name: notification_preferences Users can view their own notification preferences; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own notification preferences" ON public.notification_preferences FOR SELECT USING ((user_id = public.current_user_id()));

--
-- Name: notifications Users can view their own notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own notifications" ON public.notifications FOR SELECT USING ((user_id = public.current_user_id()));

--
-- Name: push_tokens Users can view their own push tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own push tokens" ON public.push_tokens FOR SELECT USING ((user_id = public.current_user_id()));

--
-- Name: rate_limit_overrides Worker access to rate_limit_overrides; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker access to rate_limit_overrides" ON public.rate_limit_overrides TO nst_worker USING (true) WITH CHECK (true);

--
-- Name: event_forms Worker system access to event_forms; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker system access to event_forms" ON public.event_forms TO nst_worker USING (true) WITH CHECK (true);

--
-- Name: event_registrations Worker system access to event_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker system access to event_registrations" ON public.event_registrations FOR SELECT TO nst_worker USING (public.event_has_released_form(event_id));

--
-- Name: notification_jobs Worker system access to notification_jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker system access to notification_jobs" ON public.notification_jobs TO nst_worker USING (true) WITH CHECK (true);

--
-- Name: notifications Worker system access to notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker system access to notifications" ON public.notifications TO nst_worker USING (true) WITH CHECK (true);

--
-- Name: push_tokens Worker system access to push_tokens delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker system access to push_tokens delete" ON public.push_tokens FOR DELETE TO nst_worker USING (true);

--
-- Name: push_tokens Worker system access to push_tokens select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker system access to push_tokens select" ON public.push_tokens FOR SELECT TO nst_worker USING (true);

--
-- Name: users Worker system access to users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker system access to users" ON public.users FOR SELECT TO nst_worker USING (true);

--
-- Name: notifications Worker system insert notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker system insert notifications" ON public.notifications FOR INSERT TO nst_worker WITH CHECK (true);

--
-- Name: notifications Worker system select notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Worker system select notifications" ON public.notifications FOR SELECT TO nst_worker USING (true);

--
-- Name: academic_batches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.academic_batches ENABLE ROW LEVEL SECURITY;

--
-- Name: academic_programs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.academic_programs ENABLE ROW LEVEL SECURITY;

--
-- Name: announcements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

--
-- Name: app_configs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_configs ENABLE ROW LEVEL SECURITY;

--
-- Name: app_configs app_configs_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY app_configs_read ON public.app_configs FOR SELECT USING (true);

--
-- Name: attendance_attempts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attendance_attempts ENABLE ROW LEVEL SECURITY;

--
-- Name: attendance_disputes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attendance_disputes ENABLE ROW LEVEL SECURITY;

--
-- Name: attendance_records; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;

--
-- Name: attendance_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs audit_logs_fest_staff_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY audit_logs_fest_staff_read ON public.audit_logs FOR SELECT USING (public.is_fest_staff_global_reader(NULL::uuid));

--
-- Name: auth_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auth_events ENABLE ROW LEVEL SECURITY;

--
-- Name: authorized_students; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.authorized_students ENABLE ROW LEVEL SECURITY;

--
-- Name: award_project_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.award_project_links ENABLE ROW LEVEL SECURITY;

--
-- Name: award_project_links award_project_links_all_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY award_project_links_all_policy ON public.award_project_links USING (public.is_event_results_manager(( SELECT ers.event_id
   FROM ((public.event_awards ea
     JOIN public.event_result_revisions err ON ((err.id = ea.revision_id)))
     JOIN public.event_result_sets ers ON ((ers.id = err.result_set_id)))
  WHERE (ea.id = award_project_links.award_id))));

--
-- Name: award_project_links award_project_links_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY award_project_links_select_policy ON public.award_project_links FOR SELECT USING (((( SELECT err.status
   FROM (public.event_awards ea
     JOIN public.event_result_revisions err ON ((err.id = ea.revision_id)))
  WHERE (ea.id = award_project_links.award_id)) = 'PUBLISHED'::public."ResultRevisionStatus") OR public.is_event_results_manager(( SELECT ers.event_id
   FROM ((public.event_awards ea
     JOIN public.event_result_revisions err ON ((err.id = ea.revision_id)))
     JOIN public.event_result_sets ers ON ((ers.id = err.result_set_id)))
  WHERE (ea.id = award_project_links.award_id)))));

--
-- Name: award_recipient_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.award_recipient_members ENABLE ROW LEVEL SECURITY;

--
-- Name: award_recipient_members award_recipient_members_all_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY award_recipient_members_all_policy ON public.award_recipient_members USING (public.is_event_results_manager(( SELECT ers.event_id
   FROM (((public.award_recipients ar
     JOIN public.event_awards ea ON ((ea.id = ar.award_id)))
     JOIN public.event_result_revisions err ON ((err.id = ea.revision_id)))
     JOIN public.event_result_sets ers ON ((ers.id = err.result_set_id)))
  WHERE (ar.id = award_recipient_members.recipient_id))));

--
-- Name: award_recipient_members award_recipient_members_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY award_recipient_members_select_policy ON public.award_recipient_members FOR SELECT USING (((( SELECT err.status
   FROM ((public.award_recipients ar
     JOIN public.event_awards ea ON ((ea.id = ar.award_id)))
     JOIN public.event_result_revisions err ON ((err.id = ea.revision_id)))
  WHERE (ar.id = award_recipient_members.recipient_id)) = 'PUBLISHED'::public."ResultRevisionStatus") OR public.is_event_results_manager(( SELECT ers.event_id
   FROM (((public.award_recipients ar
     JOIN public.event_awards ea ON ((ea.id = ar.award_id)))
     JOIN public.event_result_revisions err ON ((err.id = ea.revision_id)))
     JOIN public.event_result_sets ers ON ((ers.id = err.result_set_id)))
  WHERE (ar.id = award_recipient_members.recipient_id)))));

--
-- Name: award_recipients; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.award_recipients ENABLE ROW LEVEL SECURITY;

--
-- Name: award_recipients award_recipients_all_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY award_recipients_all_policy ON public.award_recipients USING (public.is_event_results_manager(( SELECT ers.event_id
   FROM ((public.event_awards ea
     JOIN public.event_result_revisions err ON ((err.id = ea.revision_id)))
     JOIN public.event_result_sets ers ON ((ers.id = err.result_set_id)))
  WHERE (ea.id = award_recipients.award_id))));

--
-- Name: award_recipients award_recipients_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY award_recipients_select_policy ON public.award_recipients FOR SELECT USING (((( SELECT err.status
   FROM (public.event_awards ea
     JOIN public.event_result_revisions err ON ((err.id = ea.revision_id)))
  WHERE (ea.id = award_recipients.award_id)) = 'PUBLISHED'::public."ResultRevisionStatus") OR public.is_event_results_manager(( SELECT ers.event_id
   FROM ((public.event_awards ea
     JOIN public.event_result_revisions err ON ((err.id = ea.revision_id)))
     JOIN public.event_result_sets ers ON ((ers.id = err.result_set_id)))
  WHERE (ea.id = award_recipients.award_id)))));

--
-- Name: certificates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;

--
-- Name: certificates certificates_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY certificates_read ON public.certificates FOR SELECT USING (((user_id = public.current_user_id()) OR public.tekron_event_lead(event_id) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text)));

--
-- Name: check_ins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.check_ins ENABLE ROW LEVEL SECURITY;

--
-- Name: check_ins check_ins_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY check_ins_read ON public.check_ins FOR SELECT USING (((user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) OR public.can_checkin(event_id) OR public.is_dept_staff(event_id)));

--
-- Name: payments claim_payment_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY claim_payment_read ON public.payments AS RESTRICTIVE FOR SELECT TO nst_worker USING ((((id)::text = ( SELECT public.worker_target('payment.refund'::text, 'paymentId'::text) AS worker_target)) OR (((id)::text = ( SELECT public.worker_target('email.send'::text, 'paymentId'::text) AS worker_target)) AND ((registration_id)::text = ( SELECT public.worker_target('email.send'::text, 'registrationId'::text) AS worker_target)))));

--
-- Name: payments claim_payment_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY claim_payment_write ON public.payments AS RESTRICTIVE FOR UPDATE TO nst_worker USING (((id)::text = ( SELECT public.worker_target('payment.refund'::text, 'paymentId'::text) AS worker_target))) WITH CHECK ((((id)::text = ( SELECT public.worker_target('payment.refund'::text, 'paymentId'::text) AS worker_target)) AND (status = ANY (ARRAY['REFUND_PENDING'::public."PaymentStatus", 'REFUNDED'::public."PaymentStatus"]))));

--
-- Name: event_registrations claim_registration_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY claim_registration_read ON public.event_registrations AS RESTRICTIVE FOR SELECT TO nst_worker USING ((((id)::text = ( SELECT public.worker_target('email.send'::text, 'registrationId'::text) AS worker_target)) OR ((deleted_at IS NULL) AND ((((event_id)::text = ( SELECT public.worker_target('waitlist.promote'::text, 'eventId'::text) AS worker_target)) AND (registration_status = ANY (ARRAY['WAITLISTED'::public."RegistrationStatus", 'REGISTERED'::public."RegistrationStatus", 'PENDING_PAYMENT'::public."RegistrationStatus"]))) OR ((current_setting('app.worker_claim'::text, true) = 'expiry'::text) AND (hold_expires_at < now()) AND (registration_status = ANY (ARRAY['PENDING_PAYMENT'::public."RegistrationStatus", 'EXPIRED'::public."RegistrationStatus"]))) OR ((current_setting('app.worker_claim'::text, true) = ('form/'::text || (event_id)::text)) AND (registration_status = 'REGISTERED'::public."RegistrationStatus") AND public.event_has_released_form(event_id))))));

--
-- Name: event_registrations claim_registration_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY claim_registration_write ON public.event_registrations AS RESTRICTIVE FOR UPDATE TO nst_worker USING (((deleted_at IS NULL) AND (((registration_status = 'WAITLISTED'::public."RegistrationStatus") AND ((event_id)::text = ( SELECT public.worker_target('waitlist.promote'::text, 'eventId'::text) AS worker_target))) OR ((current_setting('app.worker_claim'::text, true) = 'expiry'::text) AND (registration_status = 'PENDING_PAYMENT'::public."RegistrationStatus") AND (hold_expires_at < now()))))) WITH CHECK (((deleted_at IS NULL) AND (((registration_status = ANY (ARRAY['REGISTERED'::public."RegistrationStatus", 'PENDING_PAYMENT'::public."RegistrationStatus"])) AND ((event_id)::text = ( SELECT public.worker_target('waitlist.promote'::text, 'eventId'::text) AS worker_target))) OR ((current_setting('app.worker_claim'::text, true) = 'expiry'::text) AND (registration_status = 'EXPIRED'::public."RegistrationStatus") AND (hold_expires_at < now())))));

--
-- Name: users claim_user_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY claim_user_read ON public.users AS RESTRICTIVE FOR SELECT TO nst_worker USING ((((id)::text = ANY (ARRAY[( SELECT public.worker_target('email.send'::text, 'recipientId'::text) AS worker_target), ( SELECT public.worker_target('email.send'::text, 'staffUserId'::text) AS worker_target)])) OR (id = ( SELECT public.worker_email_recipient() AS worker_email_recipient)) OR (EXISTS ( SELECT
   FROM public.notification_jobs n
  WHERE ((n.status = 'PROCESSING'::public."NotificationJobStatus") AND ((n.payload ->> 'user_id'::text) = (users.id)::text))))));

--
-- Name: consumed_sse_tickets cleanup_ticket; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cleanup_ticket ON public.consumed_sse_tickets FOR SELECT TO nst_worker USING ((expires_at <= now()));

--
-- Name: club_memberships; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.club_memberships ENABLE ROW LEVEL SECURITY;

--
-- Name: clubs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;

--
-- Name: consumed_sse_tickets consume_ticket; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY consume_ticket ON public.consumed_sse_tickets FOR INSERT TO nst_app WITH CHECK (true);

--
-- Name: consumed_sse_tickets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.consumed_sse_tickets ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_campuses delete_campuses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delete_campuses ON public.hackathon_campuses FOR DELETE TO nst_app USING (public.hackathon_ed_admin(edition_id));

--
-- Name: hackathon_editions delete_editions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delete_editions ON public.hackathon_editions FOR DELETE TO nst_app USING (public.is_src(fest_id));

--
-- Name: consumed_sse_tickets delete_expired_ticket; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delete_expired_ticket ON public.consumed_sse_tickets FOR DELETE TO nst_worker USING ((expires_at <= now()));

--
-- Name: hackathon_judging_panels delete_judging_panels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delete_judging_panels ON public.hackathon_judging_panels FOR DELETE TO nst_app USING (public.hackathon_scope(campus_id, ARRAY['HEAD'::text]));

--
-- Name: hackathon_meal_slots delete_meal_slots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delete_meal_slots ON public.hackathon_meal_slots FOR DELETE TO nst_app USING (public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'VOLUNTEER'::text]));

--
-- Name: hackathon_problem_statements delete_problem_statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delete_problem_statements ON public.hackathon_problem_statements FOR DELETE TO nst_app USING (public.hackathon_ed_admin(edition_id));

--
-- Name: hackathon_rubric_criteria delete_rubric_criteria; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delete_rubric_criteria ON public.hackathon_rubric_criteria FOR DELETE TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_rubrics r
  WHERE ((r.id = hackathon_rubric_criteria.rubric_id) AND public.hackathon_ed_admin(r.edition_id)))));

--
-- Name: hackathon_rubrics delete_rubrics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delete_rubrics ON public.hackathon_rubrics FOR DELETE TO nst_app USING (public.hackathon_ed_admin(edition_id));

--
-- Name: hackathon_twists delete_twists; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY delete_twists ON public.hackathon_twists FOR DELETE TO nst_app USING (public.hackathon_scope(campus_id, ARRAY[]::text[]));

--
-- Name: departments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

--
-- Name: departments departments_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY departments_read ON public.departments FOR SELECT USING (true);

--
-- Name: email_deliveries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_deliveries ENABLE ROW LEVEL SECURITY;

--
-- Name: email_deliveries email_deliveries_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY email_deliveries_read ON public.email_deliveries FOR SELECT USING ((current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text));

--
-- Name: fest_result_entries entry_lead_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY entry_lead_delete ON public.fest_result_entries FOR DELETE TO nst_app USING ((EXISTS ( SELECT
   FROM public.fest_results f
  WHERE ((f.id = fest_result_entries.result_id) AND (f.status = 'DRAFT'::public."FestResultStatus") AND public.tekron_event_lead(f.event_id)))));

--
-- Name: fest_result_entries entry_lead_handover; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY entry_lead_handover ON public.fest_result_entries FOR UPDATE TO nst_app USING ((EXISTS ( SELECT
   FROM public.fest_results f
  WHERE ((f.id = fest_result_entries.result_id) AND (f.status = 'PUBLISHED'::public."FestResultStatus") AND public.tekron_event_lead(f.event_id))))) WITH CHECK ((EXISTS ( SELECT
   FROM public.fest_results f
  WHERE ((f.id = fest_result_entries.result_id) AND (f.status = 'PUBLISHED'::public."FestResultStatus") AND public.tekron_event_lead(f.event_id)))));

--
-- Name: fest_result_entries entry_lead_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY entry_lead_insert ON public.fest_result_entries FOR INSERT TO nst_app WITH CHECK ((EXISTS ( SELECT
   FROM public.fest_results f
  WHERE ((f.id = fest_result_entries.result_id) AND (f.status = 'DRAFT'::public."FestResultStatus") AND public.tekron_event_lead(f.event_id)))));

--
-- Name: fest_result_entries entry_lead_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY entry_lead_read ON public.fest_result_entries FOR SELECT TO nst_app USING ((EXISTS ( SELECT
   FROM public.fest_results f
  WHERE ((f.id = fest_result_entries.result_id) AND public.tekron_event_lead(f.event_id)))));

--
-- Name: event_audience_batches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_audience_batches ENABLE ROW LEVEL SECURITY;

--
-- Name: event_awards; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_awards ENABLE ROW LEVEL SECURITY;

--
-- Name: event_awards event_awards_all_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_awards_all_policy ON public.event_awards USING (public.is_event_results_manager(( SELECT ers.event_id
   FROM (public.event_result_revisions err
     JOIN public.event_result_sets ers ON ((ers.id = err.result_set_id)))
  WHERE (err.id = event_awards.revision_id))));

--
-- Name: event_awards event_awards_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_awards_select_policy ON public.event_awards FOR SELECT USING (((( SELECT event_result_revisions.status
   FROM public.event_result_revisions
  WHERE (event_result_revisions.id = event_awards.revision_id)) = 'PUBLISHED'::public."ResultRevisionStatus") OR public.is_event_results_manager(( SELECT ers.event_id
   FROM (public.event_result_revisions err
     JOIN public.event_result_sets ers ON ((ers.id = err.result_set_id)))
  WHERE (err.id = event_awards.revision_id)))));

--
-- Name: event_clubs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_clubs ENABLE ROW LEVEL SECURITY;

--
-- Name: event_feedback; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_feedback ENABLE ROW LEVEL SECURITY;

--
-- Name: event_feedback event_feedback_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_feedback_self ON public.event_feedback USING (((current_setting('app.user_id'::text, true) = (user_id)::text) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text)));

--
-- Name: event_form_fields; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_form_fields ENABLE ROW LEVEL SECURITY;

--
-- Name: event_forms; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_forms ENABLE ROW LEVEL SECURITY;

--
-- Name: event_registration_responses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_registration_responses ENABLE ROW LEVEL SECURITY;

--
-- Name: event_registrations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;

--
-- Name: event_result_revisions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_result_revisions ENABLE ROW LEVEL SECURITY;

--
-- Name: event_result_revisions event_result_revisions_insert_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_result_revisions_insert_policy ON public.event_result_revisions FOR INSERT WITH CHECK (public.is_event_results_manager(( SELECT event_result_sets.event_id
   FROM public.event_result_sets
  WHERE (event_result_sets.id = event_result_revisions.result_set_id))));

--
-- Name: event_result_revisions event_result_revisions_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_result_revisions_select_policy ON public.event_result_revisions FOR SELECT USING ((((status = 'PUBLISHED'::public."ResultRevisionStatus") AND public.is_event_results_publicly_visible(( SELECT event_result_sets.event_id
   FROM public.event_result_sets
  WHERE (event_result_sets.id = event_result_revisions.result_set_id)))) OR public.is_event_results_manager(( SELECT event_result_sets.event_id
   FROM public.event_result_sets
  WHERE (event_result_sets.id = event_result_revisions.result_set_id)))));

--
-- Name: event_result_revisions event_result_revisions_update_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_result_revisions_update_policy ON public.event_result_revisions FOR UPDATE USING (public.is_event_results_manager(( SELECT event_result_sets.event_id
   FROM public.event_result_sets
  WHERE (event_result_sets.id = event_result_revisions.result_set_id))));

--
-- Name: event_result_sets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_result_sets ENABLE ROW LEVEL SECURITY;

--
-- Name: event_result_sets event_result_sets_insert_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_result_sets_insert_policy ON public.event_result_sets FOR INSERT WITH CHECK (public.is_event_results_manager(event_id));

--
-- Name: event_result_sets event_result_sets_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_result_sets_select_policy ON public.event_result_sets FOR SELECT USING ((public.is_event_results_publicly_visible(event_id) OR public.is_event_results_manager(event_id)));

--
-- Name: event_result_sets event_result_sets_update_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_result_sets_update_policy ON public.event_result_sets FOR UPDATE USING (public.is_event_results_manager(event_id));

--
-- Name: event_results; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_results ENABLE ROW LEVEL SECURITY;

--
-- Name: event_slug_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_slug_history ENABLE ROW LEVEL SECURITY;

--
-- Name: event_staff; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_staff ENABLE ROW LEVEL SECURITY;

--
-- Name: event_staff event_staff_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY event_staff_read ON public.event_staff FOR SELECT USING (((user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) OR public.is_dept_staff(event_id)));

--
-- Name: events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

--
-- Name: faq_items faq_cms_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY faq_cms_write ON public.faq_items USING (public.is_cms_manager(fest_id)) WITH CHECK (public.is_cms_manager(fest_id));

--
-- Name: faq_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.faq_items ENABLE ROW LEVEL SECURITY;

--
-- Name: faq_items faq_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY faq_read ON public.faq_items FOR SELECT USING (((visible = true) OR public.is_cms_manager(fest_id)));

--
-- Name: fest_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fest_members ENABLE ROW LEVEL SECURITY;

--
-- Name: fest_members fest_members_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fest_members_read ON public.fest_members FOR SELECT USING (((user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) OR public.is_fest_member(fest_id)));

--
-- Name: fest_members fest_members_staff_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fest_members_staff_insert ON public.fest_members FOR INSERT WITH CHECK ((public.is_src(fest_id) OR (EXISTS ( SELECT 1
   FROM public.fest_members fm
  WHERE ((fm.fest_id = fest_members.fest_id) AND (fm.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (fm.active = true) AND (((fm.fest_role = 'HEAD'::public."FestRole") AND (fm.department_id = fest_members.department_id)) OR ((fm.fest_role = 'SUBHEAD'::public."FestRole") AND (fm.can_manage_volunteers = true) AND (fm.department_id = fest_members.department_id))))))));

--
-- Name: fest_members fest_members_staff_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fest_members_staff_update ON public.fest_members FOR UPDATE USING ((public.is_src(fest_id) OR (EXISTS ( SELECT 1
   FROM public.fest_members fm
  WHERE ((fm.fest_id = fest_members.fest_id) AND (fm.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (fm.active = true) AND (((fm.fest_role = 'HEAD'::public."FestRole") AND (fm.department_id = fest_members.department_id)) OR ((fm.fest_role = 'SUBHEAD'::public."FestRole") AND (fm.can_manage_volunteers = true) AND (fm.department_id = fest_members.department_id))))))));

--
-- Name: fest_result_entries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fest_result_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: fest_result_entries fest_result_entries_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fest_result_entries_read ON public.fest_result_entries FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.fest_results fr
  WHERE ((fr.id = fest_result_entries.result_id) AND ((fr.status = 'PUBLISHED'::public."FestResultStatus") OR public.is_dept_staff(fr.event_id))))));

--
-- Name: fest_results; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fest_results ENABLE ROW LEVEL SECURITY;

--
-- Name: fest_results fest_results_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fest_results_read ON public.fest_results FOR SELECT USING (((status = 'PUBLISHED'::public."FestResultStatus") OR public.is_dept_staff(event_id)));

--
-- Name: fests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fests ENABLE ROW LEVEL SECURITY;

--
-- Name: fests fests_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fests_read ON public.fests FOR SELECT USING (((status = 'PUBLISHED'::public."FestStatus") OR public.is_fest_member(id)));

--
-- Name: field_definitions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.field_definitions ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_appeals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_appeals ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_broadcasts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_broadcasts ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_campuses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_campuses ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_editions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_editions ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_evaluation_changes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_evaluation_changes ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_evaluations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_evaluations ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_judge_assignments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_judge_assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_judge_team_assignments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_judge_team_assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_judging_panels; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_judging_panels ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_meal_claims; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_meal_claims ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_meal_slots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_meal_slots ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_mentor_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_mentor_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_participants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_participants ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_problem_statements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_problem_statements ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_rep_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_rep_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_rubric_criteria; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_rubric_criteria ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_rubrics; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_rubrics ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_submissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_submissions ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_team_meta; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_team_meta ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_twists; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_twists ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_winner_logistics; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_winner_logistics ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_winner_member_docs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hackathon_winner_member_docs ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_appeals insert_appeals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_appeals ON public.hackathon_appeals FOR INSERT TO nst_app WITH CHECK ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY[]::text[])));

--
-- Name: hackathon_broadcasts insert_broadcasts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_broadcasts ON public.hackathon_broadcasts FOR INSERT TO nst_app WITH CHECK ((public.hackathon_ed_admin(edition_id) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text])));

--
-- Name: hackathon_campuses insert_campuses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_campuses ON public.hackathon_campuses FOR INSERT TO nst_app WITH CHECK (public.hackathon_ed_admin(edition_id));

--
-- Name: hackathon_editions insert_editions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_editions ON public.hackathon_editions FOR INSERT TO nst_app WITH CHECK (public.is_src(fest_id));

--
-- Name: hackathon_evaluation_changes insert_evaluation_changes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_evaluation_changes ON public.hackathon_evaluation_changes FOR INSERT TO nst_app WITH CHECK (((changed_by = public.current_user_id()) AND (EXISTS ( SELECT
   FROM public.hackathon_evaluations e
  WHERE (e.id = hackathon_evaluation_changes.evaluation_id)))));

--
-- Name: hackathon_evaluations insert_evaluations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_evaluations ON public.hackathon_evaluations FOR INSERT TO nst_app WITH CHECK ((public.hackathon_scope(campus_id, ARRAY['HEAD'::text]) OR ((judge_user_id = public.current_user_id()) AND public.hackathon_judges_team(team_id, round))));

--
-- Name: hackathon_judge_assignments insert_judge_assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_judge_assignments ON public.hackathon_judge_assignments FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id, ARRAY['HEAD'::text]));

--
-- Name: hackathon_judge_team_assignments insert_judge_team_assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_judge_team_assignments ON public.hackathon_judge_team_assignments FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id, ARRAY['HEAD'::text]));

--
-- Name: hackathon_judging_panels insert_judging_panels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_judging_panels ON public.hackathon_judging_panels FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id, ARRAY['HEAD'::text]));

--
-- Name: hackathon_meal_claims insert_meal_claims; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_meal_claims ON public.hackathon_meal_claims FOR INSERT TO nst_app WITH CHECK (((EXISTS ( SELECT
   FROM public.hackathon_meal_slots s
  WHERE (s.id = hackathon_meal_claims.slot_id))) AND (claimed_by = public.current_user_id())));

--
-- Name: hackathon_meal_slots insert_meal_slots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_meal_slots ON public.hackathon_meal_slots FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'VOLUNTEER'::text]));

--
-- Name: hackathon_mentor_requests insert_mentor_requests; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_mentor_requests ON public.hackathon_mentor_requests FOR INSERT TO nst_app WITH CHECK ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'MENTOR'::text])));

--
-- Name: hackathon_problem_statements insert_problem_statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_problem_statements ON public.hackathon_problem_statements FOR INSERT TO nst_app WITH CHECK (public.hackathon_ed_admin(edition_id));

--
-- Name: hackathon_rep_reports insert_rep_reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_rep_reports ON public.hackathon_rep_reports FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id, ARRAY['CAMPUS_REP'::text]));

--
-- Name: hackathon_rubric_criteria insert_rubric_criteria; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_rubric_criteria ON public.hackathon_rubric_criteria FOR INSERT TO nst_app WITH CHECK ((EXISTS ( SELECT
   FROM public.hackathon_rubrics r
  WHERE ((r.id = hackathon_rubric_criteria.rubric_id) AND public.hackathon_ed_admin(r.edition_id)))));

--
-- Name: hackathon_rubrics insert_rubrics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_rubrics ON public.hackathon_rubrics FOR INSERT TO nst_app WITH CHECK (public.hackathon_ed_admin(edition_id));

--
-- Name: hackathon_submissions insert_submissions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_submissions ON public.hackathon_submissions FOR INSERT TO nst_app WITH CHECK ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text])));

--
-- Name: hackathon_team_meta insert_team_meta; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_team_meta ON public.hackathon_team_meta FOR INSERT TO nst_app WITH CHECK ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text])));

--
-- Name: hackathon_twists insert_twists; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_twists ON public.hackathon_twists FOR INSERT TO nst_app WITH CHECK (public.hackathon_scope(campus_id, ARRAY[]::text[]));

--
-- Name: hackathon_winner_member_docs insert_winner_member_docs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insert_winner_member_docs ON public.hackathon_winner_member_docs FOR INSERT TO nst_app WITH CHECK ((EXISTS ( SELECT
   FROM public.hackathon_winner_logistics l
  WHERE (l.id = hackathon_winner_member_docs.logistics_id))));

--
-- Name: issue_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.issue_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: issue_reports issue_reports_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY issue_reports_read ON public.issue_reports FOR SELECT USING (((reporter_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) OR public.is_dept_staff(event_id)));

--
-- Name: jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: jobs jobs_app_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY jobs_app_insert ON public.jobs FOR INSERT TO nst_app WITH CHECK (((status = 'PENDING'::public."JobStatus") AND (kind = ANY (ARRAY['email.send'::text, 'payment.refund'::text, 'waitlist.promote'::text]))));

--
-- Name: jobs jobs_worker_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY jobs_worker_insert ON public.jobs FOR INSERT TO nst_worker WITH CHECK (((status = 'PENDING'::public."JobStatus") AND (((kind = 'waitlist.promote'::text) AND (((payload ->> 'eventId'::text) = public.worker_target('waitlist.promote'::text, 'eventId'::text)) OR ((current_setting('app.worker_claim'::text, true) = 'expiry'::text) AND (EXISTS ( SELECT
   FROM public.event_registrations r
  WHERE (((r.event_id)::text = (jobs.payload ->> 'eventId'::text)) AND (r.registration_status = 'EXPIRED'::public."RegistrationStatus") AND (r.hold_expires_at < now()))))))) OR ((kind = 'email.send'::text) AND (NOT (payload ?| ARRAY['recipientId'::text, 'staffUserId'::text])) AND ((((payload ->> 'category'::text) = 'WAITLIST_PROMOTED'::text) AND (NOT (payload ? 'paymentId'::text)) AND ((payload ->> 'eventId'::text) = public.worker_target('waitlist.promote'::text, 'eventId'::text)) AND (EXISTS ( SELECT
   FROM public.event_registrations r
  WHERE (((r.id)::text = (jobs.payload ->> 'registrationId'::text)) AND ((r.event_id)::text = (jobs.payload ->> 'eventId'::text)) AND (r.registration_status = ANY (ARRAY['REGISTERED'::public."RegistrationStatus", 'PENDING_PAYMENT'::public."RegistrationStatus"])))))) OR (((payload ->> 'category'::text) = 'CANCELLATION_REFUND'::text) AND ((payload ->> 'paymentId'::text) = public.worker_target('payment.refund'::text, 'paymentId'::text)) AND (EXISTS ( SELECT
   FROM public.payments p
  WHERE (((p.id)::text = (jobs.payload ->> 'paymentId'::text)) AND ((p.registration_id)::text = (jobs.payload ->> 'registrationId'::text)))))))))));

--
-- Name: jobs jobs_worker_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY jobs_worker_select ON public.jobs FOR SELECT TO nst_worker USING (((status = 'PENDING'::public."JobStatus") AND (kind = 'waitlist.promote'::text) AND ((payload ->> 'eventId'::text) = public.worker_target('waitlist.promote'::text, 'eventId'::text))));

--
-- Name: leadership_handover_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.leadership_handover_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: mobile_auth_codes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mobile_auth_codes ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notification_jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_preferences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_operations ops_create; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ops_create ON public.staff_operations FOR INSERT WITH CHECK (((author_id = public.current_user_id()) AND (state = 'OPEN'::text) AND (version = 1) AND public.tekron_ops_scope(fest_id, department_id, ((kind = ANY (ARRAY['NOTICE'::text, 'URGENT'::text, 'INVENTORY'::text, 'CHECKLIST'::text])) OR ((kind = 'HANDOVER'::text) AND (department_id IS NULL))))));

--
-- Name: staff_operations ops_manage; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ops_manage ON public.staff_operations FOR UPDATE USING ((public.tekron_ops_scope(fest_id, department_id, true) AND ((kind <> ALL (ARRAY['BREAK'::text, 'APPROVAL'::text, 'REPLACEMENT'::text])) OR (author_id <> public.current_user_id()))));

--
-- Name: staff_operations ops_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ops_read ON public.staff_operations FOR SELECT USING ((public.tekron_ops_scope(fest_id, department_id, false) AND ((kind <> ALL (ARRAY['BREAK'::text, 'APPROVAL'::text, 'HELP'::text, 'REPLACEMENT'::text])) OR (author_id = public.current_user_id()) OR public.tekron_ops_scope(fest_id, department_id, true))));

--
-- Name: staff_operation_reads ops_receipt_create; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ops_receipt_create ON public.staff_operation_reads FOR INSERT WITH CHECK (((user_id = public.current_user_id()) AND (EXISTS ( SELECT
   FROM public.staff_operations o
  WHERE ((o.id = staff_operation_reads.operation_id) AND (o.kind = ANY (ARRAY['NOTICE'::text, 'URGENT'::text])))))));

--
-- Name: staff_operation_reads ops_receipt_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ops_receipt_read ON public.staff_operation_reads FOR SELECT USING (((user_id = public.current_user_id()) OR (EXISTS ( SELECT
   FROM public.staff_operations o
  WHERE ((o.id = staff_operation_reads.operation_id) AND public.tekron_ops_scope(o.fest_id, o.department_id, true))))));

--
-- Name: organisations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.organisations ENABLE ROW LEVEL SECURITY;

--
-- Name: organisations organisations_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY organisations_read ON public.organisations FOR SELECT USING (((hidden = false) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text)));

--
-- Name: organiser_posts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.organiser_posts ENABLE ROW LEVEL SECURITY;

--
-- Name: organiser_posts organiser_posts_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY organiser_posts_read ON public.organiser_posts FOR SELECT USING (public.is_fest_member(fest_id));

--
-- Name: payment_order_reservations own_order_finish; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_order_finish ON public.payment_order_reservations FOR DELETE TO nst_app USING ((EXISTS ( SELECT
   FROM (public.payments p
     JOIN public.event_registrations r ON ((r.id = p.registration_id)))
  WHERE ((p.registration_id = payment_order_reservations.registration_id) AND (p.idempotency_key = payment_order_reservations.idempotency_key) AND (r.user_id = public.current_user_id())))));

--
-- Name: payment_order_reservations own_order_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_order_read ON public.payment_order_reservations FOR SELECT TO nst_app USING ((EXISTS ( SELECT
   FROM public.event_registrations r
  WHERE ((r.id = payment_order_reservations.registration_id) AND (r.user_id = public.current_user_id())))));

--
-- Name: payment_order_reservations own_order_reserve; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_order_reserve ON public.payment_order_reservations FOR INSERT TO nst_app WITH CHECK ((EXISTS ( SELECT
   FROM public.event_registrations r
  WHERE ((r.id = payment_order_reservations.registration_id) AND (r.user_id = public.current_user_id()) AND (r.registration_status = 'PENDING_PAYMENT'::public."RegistrationStatus") AND (r.deleted_at IS NULL) AND (r.price_quoted_paise = payment_order_reservations.amount_paise)))));

--
-- Name: participant_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.participant_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: participant_profiles participant_profiles_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY participant_profiles_owner ON public.participant_profiles USING (((user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text)));

--
-- Name: payment_order_reservations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_order_reservations ENABLE ROW LEVEL SECURITY;

--
-- Name: payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

--
-- Name: payments payments_fest_staff_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payments_fest_staff_read ON public.payments FOR SELECT USING (public.is_fest_staff_global_reader(NULL::uuid));

--
-- Name: payments payments_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payments_insert ON public.payments FOR INSERT WITH CHECK (((current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text) OR (EXISTS ( SELECT 1
   FROM public.event_registrations r
  WHERE ((r.id = payments.registration_id) AND (r.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid))))));

--
-- Name: payments payments_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payments_read ON public.payments FOR SELECT USING (((EXISTS ( SELECT 1
   FROM public.event_registrations r
  WHERE ((r.id = payments.registration_id) AND (r.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)))) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text)));

--
-- Name: payments payments_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payments_update ON public.payments FOR UPDATE USING (((current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text) OR (EXISTS ( SELECT 1
   FROM public.event_registrations r
  WHERE ((r.id = payments.registration_id) AND (r.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)))))) WITH CHECK (((current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text) OR (EXISTS ( SELECT 1
   FROM public.event_registrations r
  WHERE ((r.id = payments.registration_id) AND (r.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid))))));

--
-- Name: points_ledger; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.points_ledger ENABLE ROW LEVEL SECURITY;

--
-- Name: points_ledger points_ledger_checkin_participation_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY points_ledger_checkin_participation_delete ON public.points_ledger FOR DELETE USING (((source = 'PARTICIPATION'::public."PointsSource") AND (EXISTS ( SELECT 1
   FROM public.event_staff es
  WHERE ((es.event_id = points_ledger.event_id) AND (es.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (es.can_checkin = true) AND (es.active = true))))));

--
-- Name: points_ledger points_ledger_checkin_participation_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY points_ledger_checkin_participation_insert ON public.points_ledger FOR INSERT WITH CHECK (((source = 'PARTICIPATION'::public."PointsSource") AND (EXISTS ( SELECT 1
   FROM public.event_staff es
  WHERE ((es.event_id = points_ledger.event_id) AND (es.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (es.can_checkin = true) AND (es.active = true))))));

--
-- Name: points_ledger points_ledger_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY points_ledger_read ON public.points_ledger FOR SELECT USING (((user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text)));

--
-- Name: points_ledger points_ledger_src_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY points_ledger_src_write ON public.points_ledger USING ((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = points_ledger.event_id) AND public.is_src(e.fest_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = points_ledger.event_id) AND public.is_src(e.fest_id)))));

--
-- Name: project_contributors; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_contributors ENABLE ROW LEVEL SECURITY;

--
-- Name: project_likes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_likes ENABLE ROW LEVEL SECURITY;

--
-- Name: project_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_links ENABLE ROW LEVEL SECURITY;

--
-- Name: project_moderation_actions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_moderation_actions ENABLE ROW LEVEL SECURITY;

--
-- Name: project_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: project_slug_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_slug_history ENABLE ROW LEVEL SECURITY;

--
-- Name: projects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

--
-- Name: push_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: rate_limit_overrides; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rate_limit_overrides ENABLE ROW LEVEL SECURITY;

--
-- Name: rate_limit_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rate_limit_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: hackathon_appeals read_appeals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_appeals ON public.hackathon_appeals FOR SELECT TO nst_app USING ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'CAMPUS_REP'::text, 'FACULTY_COORDINATOR'::text])));

--
-- Name: hackathon_broadcasts read_broadcasts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_broadcasts ON public.hackathon_broadcasts FOR SELECT TO nst_app USING ((public.hackathon_ed_admin(edition_id) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text])));

--
-- Name: hackathon_campuses read_campuses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_campuses ON public.hackathon_campuses FOR SELECT TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_editions e
  WHERE (e.id = hackathon_campuses.edition_id))));

--
-- Name: hackathon_editions read_editions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_editions ON public.hackathon_editions FOR SELECT TO nst_app USING (((status = 'ACTIVE'::text) OR public.is_fest_member(fest_id)));

--
-- Name: hackathon_evaluation_changes read_evaluation_changes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_evaluation_changes ON public.hackathon_evaluation_changes FOR SELECT TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_evaluations e
  WHERE ((e.id = hackathon_evaluation_changes.evaluation_id) AND public.hackathon_scope(e.campus_id, ARRAY[]::text[])))));

--
-- Name: hackathon_evaluations read_evaluations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_evaluations ON public.hackathon_evaluations FOR SELECT TO nst_app USING ((public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'CAMPUS_REP'::text, 'FACULTY_COORDINATOR'::text]) OR ((judge_user_id = public.current_user_id()) AND public.hackathon_judges_team(team_id, round))));

--
-- Name: hackathon_judge_assignments read_judge_assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_judge_assignments ON public.hackathon_judge_assignments FOR SELECT TO nst_app USING (((user_id = public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'CAMPUS_REP'::text, 'FACULTY_COORDINATOR'::text])));

--
-- Name: hackathon_judge_team_assignments read_judge_team_assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_judge_team_assignments ON public.hackathon_judge_team_assignments FOR SELECT TO nst_app USING (((judge_user_id = public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'CAMPUS_REP'::text, 'FACULTY_COORDINATOR'::text])));

--
-- Name: hackathon_judging_panels read_judging_panels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_judging_panels ON public.hackathon_judging_panels FOR SELECT TO nst_app USING (public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'CAMPUS_REP'::text, 'FACULTY_COORDINATOR'::text]));

--
-- Name: hackathon_meal_claims read_meal_claims; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_meal_claims ON public.hackathon_meal_claims FOR SELECT TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_meal_slots s
  WHERE (s.id = hackathon_meal_claims.slot_id))));

--
-- Name: hackathon_meal_slots read_meal_slots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_meal_slots ON public.hackathon_meal_slots FOR SELECT TO nst_app USING (public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'VOLUNTEER'::text]));

--
-- Name: hackathon_mentor_requests read_mentor_requests; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_mentor_requests ON public.hackathon_mentor_requests FOR SELECT TO nst_app USING ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'MENTOR'::text])));

--
-- Name: hackathon_participants read_participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_participants ON public.hackathon_participants FOR SELECT TO nst_app USING (((user_id = public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text])));

--
-- Name: hackathon_problem_statements read_problem_statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_problem_statements ON public.hackathon_problem_statements FOR SELECT TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_editions e
  WHERE (e.id = hackathon_problem_statements.edition_id))));

--
-- Name: hackathon_rep_reports read_rep_reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_rep_reports ON public.hackathon_rep_reports FOR SELECT TO nst_app USING (public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'CAMPUS_REP'::text, 'FACULTY_COORDINATOR'::text]));

--
-- Name: hackathon_rubric_criteria read_rubric_criteria; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_rubric_criteria ON public.hackathon_rubric_criteria FOR SELECT TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_rubrics r
  WHERE (r.id = hackathon_rubric_criteria.rubric_id))));

--
-- Name: hackathon_rubrics read_rubrics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_rubrics ON public.hackathon_rubrics FOR SELECT TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_editions e
  WHERE (e.id = hackathon_rubrics.edition_id))));

--
-- Name: hackathon_submissions read_submissions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_submissions ON public.hackathon_submissions FOR SELECT TO nst_app USING ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'CAMPUS_REP'::text, 'FACULTY_COORDINATOR'::text]) OR public.hackathon_judges_team(team_id, round)));

--
-- Name: hackathon_team_meta read_team_meta; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_team_meta ON public.hackathon_team_meta FOR SELECT TO nst_app USING ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'CAMPUS_REP'::text, 'FACULTY_COORDINATOR'::text]) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'MENTOR'::text])));

--
-- Name: hackathon_twists read_twists; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_twists ON public.hackathon_twists FOR SELECT TO nst_app USING ((public.hackathon_scope(campus_id, ARRAY[]::text[]) OR ((release_at <= now()) AND (EXISTS ( SELECT
   FROM (public.hackathon_campuses c
     JOIN public.check_ins ci ON ((ci.event_id = c.event_id)))
  WHERE ((c.id = hackathon_twists.campus_id) AND (ci.user_id = public.current_user_id())))))));

--
-- Name: hackathon_winner_logistics read_winner_logistics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_winner_logistics ON public.hackathon_winner_logistics FOR SELECT TO nst_app USING (((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_ed_admin(edition_id)) AND (EXISTS ( SELECT
   FROM public.hackathon_team_meta m
  WHERE ((m.team_id = hackathon_winner_logistics.team_id) AND (m.track_status = 'WINNER'::text))))));

--
-- Name: hackathon_winner_member_docs read_winner_member_docs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY read_winner_member_docs ON public.hackathon_winner_member_docs FOR SELECT TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_winner_logistics l
  WHERE (l.id = hackathon_winner_member_docs.logistics_id))));

--
-- Name: refresh_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.refresh_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: registration_intents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.registration_intents ENABLE ROW LEVEL SECURITY;

--
-- Name: registration_intents registration_intents_claim; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY registration_intents_claim ON public.registration_intents FOR UPDATE USING (((user_id IS NULL) AND (status = 'AWAITING_AUTH'::text))) WITH CHECK (((user_id IS NOT NULL) AND (current_setting('app.user_id'::text, true) = (user_id)::text)));

--
-- Name: registration_intents registration_intents_guest_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY registration_intents_guest_insert ON public.registration_intents FOR INSERT WITH CHECK ((((user_id IS NULL) AND (status = 'AWAITING_AUTH'::text)) OR ((user_id IS NOT NULL) AND (current_setting('app.user_id'::text, true) = (user_id)::text))));

--
-- Name: registration_intents registration_intents_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY registration_intents_self ON public.registration_intents USING ((((user_id IS NOT NULL) AND (current_setting('app.user_id'::text, true) = (user_id)::text)) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text))) WITH CHECK ((((user_id IS NOT NULL) AND (current_setting('app.user_id'::text, true) = (user_id)::text)) OR (current_setting('app.global_role'::text, true) = 'PLATFORM_ADMIN'::text)));

--
-- Name: registration_intents registration_intents_unclaimed_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY registration_intents_unclaimed_select ON public.registration_intents FOR SELECT USING ((user_id IS NULL));

--
-- Name: result_audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.result_audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: result_audit_logs result_audit_logs_insert_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY result_audit_logs_insert_policy ON public.result_audit_logs FOR INSERT WITH CHECK ((actor_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid));

--
-- Name: result_audit_logs result_audit_logs_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY result_audit_logs_select_policy ON public.result_audit_logs FOR SELECT USING (public.is_event_results_manager(( SELECT event_result_sets.event_id
   FROM public.event_result_sets
  WHERE (event_result_sets.id = result_audit_logs.result_set_id))));

--
-- Name: fest_results result_lead_create; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY result_lead_create ON public.fest_results FOR INSERT TO nst_app WITH CHECK (((status = 'DRAFT'::public."FestResultStatus") AND public.tekron_event_lead(event_id)));

--
-- Name: fest_results result_lead_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY result_lead_read ON public.fest_results FOR SELECT TO nst_app USING (public.tekron_event_lead(event_id));

--
-- Name: fest_results result_lead_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY result_lead_update ON public.fest_results FOR UPDATE TO nst_app USING (public.tekron_event_lead(event_id)) WITH CHECK ((public.tekron_event_lead(event_id) AND ((status <> 'PUBLISHED'::public."FestResultStatus") OR (published_by = public.current_user_id()))));

--
-- Name: result_notification_outbox; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.result_notification_outbox ENABLE ROW LEVEL SECURITY;

--
-- Name: result_notification_outbox result_notification_outbox_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY result_notification_outbox_policy ON public.result_notification_outbox USING (public.is_event_results_manager(( SELECT event_result_sets.event_id
   FROM public.event_result_sets
  WHERE (event_result_sets.id = result_notification_outbox.result_set_id))));

--
-- Name: result_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.result_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: result_reports result_reports_insert_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY result_reports_insert_policy ON public.result_reports FOR INSERT WITH CHECK (((reporter_id IS NULL) OR (reporter_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)));

--
-- Name: result_reports result_reports_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY result_reports_select_policy ON public.result_reports FOR SELECT USING (((reporter_id IS NULL) OR ((NULLIF(current_setting('app.user_id'::text, true), ''::text) IS NOT NULL) AND (reporter_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)) OR public.is_event_results_manager(( SELECT event_result_sets.event_id
   FROM public.event_result_sets
  WHERE (event_result_sets.id = result_reports.result_set_id)))));

--
-- Name: result_reports result_reports_update_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY result_reports_update_policy ON public.result_reports FOR UPDATE USING (public.is_event_results_manager(( SELECT event_result_sets.event_id
   FROM public.event_result_sets
  WHERE (event_result_sets.id = result_reports.result_set_id))));

--
-- Name: schedule_items schedule_cms_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY schedule_cms_write ON public.schedule_items USING (public.is_cms_manager(fest_id)) WITH CHECK (public.is_cms_manager(fest_id));

--
-- Name: schedule_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.schedule_items ENABLE ROW LEVEL SECURITY;

--
-- Name: schedule_items schedule_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY schedule_read ON public.schedule_items FOR SELECT USING (((visible = true) OR public.is_cms_manager(fest_id)));

--
-- Name: sponsors; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sponsors ENABLE ROW LEVEL SECURITY;

--
-- Name: sponsors sponsors_cms_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sponsors_cms_write ON public.sponsors USING (public.is_cms_manager(fest_id)) WITH CHECK (public.is_cms_manager(fest_id));

--
-- Name: sponsors sponsors_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sponsors_read ON public.sponsors FOR SELECT USING (((visible = true) OR public.is_cms_manager(fest_id)));

--
-- Name: staff_incident_activity; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_incident_activity ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_incident_activity staff_incident_activity_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_incident_activity_insert ON public.staff_incident_activity FOR INSERT WITH CHECK (((actor_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (EXISTS ( SELECT 1
   FROM public.staff_incidents i
  WHERE ((i.id = staff_incident_activity.incident_id) AND public.can_view_staff_incident(i.fest_id, i.department_id, i.event_id, i.reported_by, i.assigned_to))))));

--
-- Name: staff_incident_activity staff_incident_activity_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_incident_activity_select ON public.staff_incident_activity FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.staff_incidents i
  WHERE ((i.id = staff_incident_activity.incident_id) AND public.can_view_staff_incident(i.fest_id, i.department_id, i.event_id, i.reported_by, i.assigned_to)))));

--
-- Name: staff_incidents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_incidents ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_incidents staff_incidents_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_incidents_insert ON public.staff_incidents FOR INSERT WITH CHECK (((reported_by = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND public.can_report_staff_incident(fest_id, department_id, event_id)));

--
-- Name: staff_incidents staff_incidents_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_incidents_select ON public.staff_incidents FOR SELECT USING (public.can_view_staff_incident(fest_id, department_id, event_id, reported_by, assigned_to));

--
-- Name: staff_incidents staff_incidents_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_incidents_update ON public.staff_incidents FOR UPDATE USING (public.can_manage_staff_incident(fest_id, department_id, event_id)) WITH CHECK (public.can_manage_staff_incident(fest_id, department_id, event_id));

--
-- Name: staff_operation_reads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_operation_reads ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_operations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_operations ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_shift_attendance; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_shift_attendance ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_shift_attendance staff_shift_attendance_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_shift_attendance_insert ON public.staff_shift_attendance FOR INSERT WITH CHECK (((recorded_by = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (EXISTS ( SELECT 1
   FROM public.staff_shifts s
  WHERE ((s.id = staff_shift_attendance.shift_id) AND public.can_manage_staff_shift(s.fest_id, s.department_id))))));

--
-- Name: staff_shift_attendance staff_shift_attendance_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_shift_attendance_select ON public.staff_shift_attendance FOR SELECT USING (((staff_user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) OR (EXISTS ( SELECT 1
   FROM public.staff_shifts s
  WHERE ((s.id = staff_shift_attendance.shift_id) AND public.can_manage_staff_shift(s.fest_id, s.department_id))))));

--
-- Name: staff_shift_attendance staff_shift_attendance_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_shift_attendance_update ON public.staff_shift_attendance FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.staff_shifts s
  WHERE ((s.id = staff_shift_attendance.shift_id) AND public.can_manage_staff_shift(s.fest_id, s.department_id))))) WITH CHECK (((recorded_by = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (EXISTS ( SELECT 1
   FROM public.staff_shifts s
  WHERE ((s.id = staff_shift_attendance.shift_id) AND public.can_manage_staff_shift(s.fest_id, s.department_id))))));

--
-- Name: staff_shift_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_shift_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_shift_audit staff_shift_audit_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_shift_audit_insert ON public.staff_shift_audit FOR INSERT WITH CHECK (((actor_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (EXISTS ( SELECT 1
   FROM public.staff_shifts s
  WHERE ((s.id = staff_shift_audit.shift_id) AND public.can_view_staff_shift(s.fest_id, s.department_id, s.assigned_to, s.created_by))))));

--
-- Name: staff_shift_audit staff_shift_audit_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_shift_audit_select ON public.staff_shift_audit FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.staff_shifts s
  WHERE ((s.id = staff_shift_audit.shift_id) AND public.can_view_staff_shift(s.fest_id, s.department_id, s.assigned_to, s.created_by)))));

--
-- Name: staff_shifts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_shifts ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_shifts staff_shifts_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_shifts_insert ON public.staff_shifts FOR INSERT WITH CHECK (((created_by = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND public.can_manage_staff_shift(fest_id, department_id)));

--
-- Name: staff_shifts staff_shifts_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_shifts_select ON public.staff_shifts FOR SELECT USING (public.can_view_staff_shift(fest_id, department_id, assigned_to, created_by));

--
-- Name: staff_shifts staff_shifts_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_shifts_update ON public.staff_shifts FOR UPDATE USING (public.can_manage_staff_shift(fest_id, department_id)) WITH CHECK (public.can_manage_staff_shift(fest_id, department_id));

--
-- Name: staff_task_activity; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_task_activity ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_task_activity staff_task_activity_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_task_activity_insert ON public.staff_task_activity FOR INSERT WITH CHECK (((actor_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (EXISTS ( SELECT 1
   FROM public.staff_tasks t
  WHERE ((t.id = staff_task_activity.task_id) AND public.can_view_staff_task(t.fest_id, t.department_id, t.assigned_to, t.created_by))))));

--
-- Name: staff_task_activity staff_task_activity_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_task_activity_select ON public.staff_task_activity FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.staff_tasks t
  WHERE ((t.id = staff_task_activity.task_id) AND public.can_view_staff_task(t.fest_id, t.department_id, t.assigned_to, t.created_by)))));

--
-- Name: staff_tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: staff_tasks staff_tasks_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_tasks_insert ON public.staff_tasks FOR INSERT WITH CHECK (((created_by = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (public.is_src(fest_id) OR (EXISTS ( SELECT 1
   FROM public.fest_members fm
  WHERE ((fm.fest_id = staff_tasks.fest_id) AND (fm.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (fm.active = true) AND (((fm.fest_role = 'HEAD'::public."FestRole") AND (fm.department_id = staff_tasks.department_id)) OR ((fm.fest_role = 'SUBHEAD'::public."FestRole") AND (fm.can_manage_volunteers = true) AND (fm.department_id = staff_tasks.department_id)))))))));

--
-- Name: staff_tasks staff_tasks_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_tasks_select ON public.staff_tasks FOR SELECT USING (public.can_view_staff_task(fest_id, department_id, assigned_to, created_by));

--
-- Name: staff_tasks staff_tasks_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_tasks_update ON public.staff_tasks FOR UPDATE USING (public.can_view_staff_task(fest_id, department_id, assigned_to, created_by)) WITH CHECK (public.can_view_staff_task(fest_id, department_id, assigned_to, created_by));

--
-- Name: student_achievements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.student_achievements ENABLE ROW LEVEL SECURITY;

--
-- Name: student_achievements student_achievements_modify_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY student_achievements_modify_policy ON public.student_achievements USING (public.is_event_results_manager(event_id));

--
-- Name: student_achievements student_achievements_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY student_achievements_select_policy ON public.student_achievements FOR SELECT USING ((((is_active = true) AND public.is_event_results_publicly_visible(event_id)) OR (user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) OR public.is_event_results_manager(event_id)));

--
-- Name: student_profile_curated_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.student_profile_curated_items ENABLE ROW LEVEL SECURITY;

--
-- Name: student_profile_curated_items student_profile_curated_items_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY student_profile_curated_items_select_policy ON public.student_profile_curated_items FOR SELECT USING (true);

--
-- Name: student_profile_values; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.student_profile_values ENABLE ROW LEVEL SECURITY;

--
-- Name: student_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: student_slug_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.student_slug_history ENABLE ROW LEVEL SECURITY;

--
-- Name: student_slug_history student_slug_history_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY student_slug_history_select_policy ON public.student_slug_history FOR SELECT USING ((((public.current_user_id() IS NOT NULL) AND (user_id = public.current_user_id())) OR (public.current_user_global_role() = ANY (ARRAY['PLATFORM_ADMIN'::text, 'FACULTY_ADMIN'::text]))));

--
-- Name: support_ticket_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: support_ticket_messages support_ticket_messages_receipt_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY support_ticket_messages_receipt_insert ON public.support_ticket_messages FOR INSERT TO nst_app WITH CHECK (((sender_type = 'PARTICIPANT'::text) AND (EXISTS ( SELECT 1
   FROM public.support_tickets t
  WHERE ((t.id = support_ticket_messages.ticket_id) AND (NULLIF(current_setting('app.support_receipt'::text, true), ''::text) IS NOT NULL) AND (t.access_token = current_setting('app.support_receipt'::text, true)))))));

--
-- Name: support_ticket_messages support_ticket_messages_receipt_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY support_ticket_messages_receipt_select ON public.support_ticket_messages FOR SELECT TO nst_app USING ((EXISTS ( SELECT 1
   FROM public.support_tickets t
  WHERE ((t.id = support_ticket_messages.ticket_id) AND (NULLIF(current_setting('app.support_receipt'::text, true), ''::text) IS NOT NULL) AND (t.access_token = current_setting('app.support_receipt'::text, true))))));

--
-- Name: support_ticket_messages support_ticket_messages_staff_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY support_ticket_messages_staff_insert ON public.support_ticket_messages FOR INSERT TO nst_app WITH CHECK (((sender_type = 'STAFF'::text) AND (sender_user_id = public.current_user_id()) AND (EXISTS ( SELECT 1
   FROM (public.support_tickets t
     JOIN public.fest_members fm ON ((fm.fest_id = t.fest_id)))
  WHERE ((t.id = support_ticket_messages.ticket_id) AND (fm.user_id = public.current_user_id()) AND (fm.active = true) AND ((fm.fest_role)::text = ANY (ARRAY['SRC'::text, 'SRC_2YR'::text, 'SRC_1YR'::text, 'HEAD'::text, 'SUBHEAD'::text])))))));

--
-- Name: support_ticket_messages support_ticket_messages_staff_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY support_ticket_messages_staff_select ON public.support_ticket_messages FOR SELECT TO nst_app USING ((EXISTS ( SELECT 1
   FROM (public.support_tickets t
     JOIN public.fest_members fm ON ((fm.fest_id = t.fest_id)))
  WHERE ((t.id = support_ticket_messages.ticket_id) AND (fm.user_id = public.current_user_id()) AND (fm.active = true) AND ((fm.fest_role)::text = ANY (ARRAY['SRC'::text, 'SRC_2YR'::text, 'SRC_1YR'::text, 'HEAD'::text, 'SUBHEAD'::text]))))));

--
-- Name: support_tickets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

--
-- Name: support_tickets support_tickets_create; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY support_tickets_create ON public.support_tickets FOR INSERT TO nst_app WITH CHECK (((access_token = NULLIF(current_setting('app.support_receipt'::text, true), ''::text)) AND (NOT (user_id IS DISTINCT FROM public.current_user_id())) AND (status = 'OPEN'::public."SupportTicketStatus") AND (assigned_to IS NULL) AND ((event_id IS NULL) OR (EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = support_tickets.event_id) AND (e.fest_id = support_tickets.fest_id) AND (e.deleted_at IS NULL)))))));

--
-- Name: support_tickets support_tickets_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY support_tickets_read ON public.support_tickets FOR SELECT USING (((user_id = public.current_user_id()) OR public.is_fest_staff_global_reader(fest_id)));

--
-- Name: support_tickets support_tickets_receipt; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY support_tickets_receipt ON public.support_tickets FOR SELECT TO nst_app USING ((access_token = NULLIF(current_setting('app.support_receipt'::text, true), ''::text)));

--
-- Name: support_tickets support_tickets_staff_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY support_tickets_staff_update ON public.support_tickets FOR UPDATE USING (public.is_fest_staff_global_reader(fest_id)) WITH CHECK (public.is_fest_staff_global_reader(fest_id));

--
-- Name: system_policies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.system_policies ENABLE ROW LEVEL SECURITY;

--
-- Name: teams; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

--
-- Name: tekron_auth_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tekron_auth_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: tekron_email_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tekron_email_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: tekron_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tekron_events ENABLE ROW LEVEL SECURITY;

--
-- Name: tekron_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tekron_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: tekron_registrations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tekron_registrations ENABLE ROW LEVEL SECURITY;

--
-- Name: consumed_sse_tickets ticket_conflict_key; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ticket_conflict_key ON public.consumed_sse_tickets FOR SELECT TO nst_app USING (true);

--
-- Name: hackathon_appeals update_appeals; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_appeals ON public.hackathon_appeals FOR UPDATE TO nst_app USING ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY[]::text[]))) WITH CHECK ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY[]::text[])));

--
-- Name: hackathon_campuses update_campuses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_campuses ON public.hackathon_campuses FOR UPDATE TO nst_app USING (public.hackathon_scope(id, ARRAY['HEAD'::text, 'SUBHEAD'::text])) WITH CHECK (public.hackathon_scope(id, ARRAY['HEAD'::text, 'SUBHEAD'::text]));

--
-- Name: hackathon_editions update_editions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_editions ON public.hackathon_editions FOR UPDATE TO nst_app USING (public.is_src(fest_id)) WITH CHECK (public.is_src(fest_id));

--
-- Name: hackathon_evaluations update_evaluations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_evaluations ON public.hackathon_evaluations FOR UPDATE TO nst_app USING ((public.hackathon_scope(campus_id, ARRAY['HEAD'::text]) OR ((judge_user_id = public.current_user_id()) AND public.hackathon_judges_team(team_id, round)))) WITH CHECK ((public.hackathon_scope(campus_id, ARRAY['HEAD'::text]) OR ((judge_user_id = public.current_user_id()) AND public.hackathon_judges_team(team_id, round))));

--
-- Name: hackathon_judge_assignments update_judge_assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_judge_assignments ON public.hackathon_judge_assignments FOR UPDATE TO nst_app USING ((public.hackathon_scope(campus_id, ARRAY['HEAD'::text]) OR (user_id = public.current_user_id()))) WITH CHECK ((public.hackathon_scope(campus_id, ARRAY['HEAD'::text]) OR (user_id = public.current_user_id())));

--
-- Name: hackathon_judge_team_assignments update_judge_team_assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_judge_team_assignments ON public.hackathon_judge_team_assignments FOR UPDATE TO nst_app USING (((judge_user_id = public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text]))) WITH CHECK (((judge_user_id = public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text])));

--
-- Name: hackathon_judging_panels update_judging_panels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_judging_panels ON public.hackathon_judging_panels FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id, ARRAY['HEAD'::text])) WITH CHECK (public.hackathon_scope(campus_id, ARRAY['HEAD'::text]));

--
-- Name: hackathon_meal_slots update_meal_slots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_meal_slots ON public.hackathon_meal_slots FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'VOLUNTEER'::text])) WITH CHECK (public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'VOLUNTEER'::text]));

--
-- Name: hackathon_mentor_requests update_mentor_requests; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_mentor_requests ON public.hackathon_mentor_requests FOR UPDATE TO nst_app USING ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'MENTOR'::text]))) WITH CHECK ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text, 'SUBHEAD'::text, 'MENTOR'::text])));

--
-- Name: hackathon_problem_statements update_problem_statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_problem_statements ON public.hackathon_problem_statements FOR UPDATE TO nst_app USING (public.hackathon_ed_admin(edition_id)) WITH CHECK (public.hackathon_ed_admin(edition_id));

--
-- Name: hackathon_rep_reports update_rep_reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_rep_reports ON public.hackathon_rep_reports FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id, ARRAY['CAMPUS_REP'::text])) WITH CHECK (public.hackathon_scope(campus_id, ARRAY['CAMPUS_REP'::text]));

--
-- Name: hackathon_rubric_criteria update_rubric_criteria; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_rubric_criteria ON public.hackathon_rubric_criteria FOR UPDATE TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_rubrics r
  WHERE ((r.id = hackathon_rubric_criteria.rubric_id) AND public.hackathon_ed_admin(r.edition_id))))) WITH CHECK ((EXISTS ( SELECT
   FROM public.hackathon_rubrics r
  WHERE ((r.id = hackathon_rubric_criteria.rubric_id) AND public.hackathon_ed_admin(r.edition_id)))));

--
-- Name: hackathon_rubrics update_rubrics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_rubrics ON public.hackathon_rubrics FOR UPDATE TO nst_app USING (public.hackathon_ed_admin(edition_id)) WITH CHECK (public.hackathon_ed_admin(edition_id));

--
-- Name: hackathon_submissions update_submissions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_submissions ON public.hackathon_submissions FOR UPDATE TO nst_app USING ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text]))) WITH CHECK ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text])));

--
-- Name: hackathon_team_meta update_team_meta; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_team_meta ON public.hackathon_team_meta FOR UPDATE TO nst_app USING ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text]))) WITH CHECK ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_scope(campus_id, ARRAY['HEAD'::text])));

--
-- Name: hackathon_twists update_twists; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_twists ON public.hackathon_twists FOR UPDATE TO nst_app USING (public.hackathon_scope(campus_id, ARRAY[]::text[])) WITH CHECK (public.hackathon_scope(campus_id, ARRAY[]::text[]));

--
-- Name: hackathon_winner_logistics update_winner_logistics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_winner_logistics ON public.hackathon_winner_logistics FOR UPDATE TO nst_app USING ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_ed_admin(edition_id))) WITH CHECK ((public.is_team_member(team_id, public.current_user_id()) OR public.hackathon_ed_admin(edition_id)));

--
-- Name: hackathon_winner_member_docs update_winner_member_docs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY update_winner_member_docs ON public.hackathon_winner_member_docs FOR UPDATE TO nst_app USING ((EXISTS ( SELECT
   FROM public.hackathon_winner_logistics l
  WHERE (l.id = hackathon_winner_member_docs.logistics_id)))) WITH CHECK ((EXISTS ( SELECT
   FROM public.hackathon_winner_logistics l
  WHERE (l.id = hackathon_winner_member_docs.logistics_id))));

--
-- Name: user_academic_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_academic_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs worker_audit_logs_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_audit_logs_insert ON public.audit_logs FOR INSERT TO nst_worker WITH CHECK (true);

--
-- Name: email_deliveries worker_email_deliveries_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_email_deliveries_all ON public.email_deliveries FOR SELECT TO nst_worker USING (true);

--
-- Name: email_deliveries worker_email_deliveries_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_email_deliveries_insert ON public.email_deliveries FOR INSERT TO nst_worker WITH CHECK (true);

--
-- Name: email_deliveries worker_email_deliveries_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_email_deliveries_update ON public.email_deliveries FOR UPDATE TO nst_worker USING (true) WITH CHECK (true);

--
-- Name: event_registrations worker_event_registrations_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_event_registrations_update ON public.event_registrations FOR UPDATE TO nst_worker USING (true) WITH CHECK (true);

--
-- Name: events worker_events_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_events_select ON public.events FOR SELECT TO nst_worker USING (true);

--
-- Name: hackathon_campuses worker_hack_campuses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_hack_campuses ON public.hackathon_campuses FOR SELECT TO nst_worker USING ((EXISTS ( SELECT e.id
   FROM public.hackathon_editions e
  WHERE (e.id = hackathon_campuses.edition_id))));

--
-- Name: hackathon_editions worker_hack_editions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_hack_editions ON public.hackathon_editions FOR SELECT TO nst_worker USING (((status = 'ACTIVE'::text) AND auto_advance));

--
-- Name: hackathon_submissions worker_hack_locks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_hack_locks ON public.hackathon_submissions FOR UPDATE TO nst_worker USING (((status = 'SUBMITTED'::text) AND (EXISTS ( SELECT c.id
   FROM public.hackathon_campuses c
  WHERE (c.id = hackathon_submissions.campus_id))))) WITH CHECK (((status = 'LOCKED'::text) AND (EXISTS ( SELECT c.id
   FROM public.hackathon_campuses c
  WHERE (c.id = hackathon_submissions.campus_id)))));

--
-- Name: events worker_hack_schedule; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_hack_schedule ON public.events FOR UPDATE TO nst_worker USING ((EXISTS ( SELECT c.id
   FROM public.hackathon_campuses c
  WHERE (c.event_id = events.id))));

--
-- Name: hackathon_submissions worker_hack_submissions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_hack_submissions ON public.hackathon_submissions FOR SELECT TO nst_worker USING ((EXISTS ( SELECT c.id
   FROM public.hackathon_campuses c
  WHERE (c.id = hackathon_submissions.campus_id))));

--
-- Name: hackathon_campuses worker_hack_timers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_hack_timers ON public.hackathon_campuses FOR UPDATE TO nst_worker USING ((EXISTS ( SELECT e.id
   FROM public.hackathon_editions e
  WHERE (e.id = hackathon_campuses.edition_id))));

--
-- Name: payments worker_payments_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_payments_select ON public.payments FOR SELECT TO nst_worker USING (true);

--
-- Name: payments worker_payments_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_payments_update ON public.payments FOR UPDATE TO nst_worker USING (true) WITH CHECK (true);

--
-- Name: teams worker_teams_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_teams_select ON public.teams FOR SELECT TO nst_worker USING (true);

--
-- Name: event_registrations worker_tekron_event_registrations_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY worker_tekron_event_registrations_select ON public.event_registrations FOR SELECT TO nst_worker USING ((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = event_registrations.event_id) AND (e.fest_id IS NOT NULL)))));

--
-- PostgreSQL database dump complete
--
