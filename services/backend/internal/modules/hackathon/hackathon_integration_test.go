package hackathon

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/judging"
)

// Run against a migrated test database. Fixture writes stay in one transaction.
// The fixture owner must be able to SET ROLE nst_app.
func TestHackathonRegistrationAndReviewsDB(t *testing.T) {
	dsn := os.Getenv("HACKATHON_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set HACKATHON_TEST_DATABASE_URL for the rollback-only PostgreSQL test")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, database.SanitizeDatabaseURL(dsn))
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := conn.Close(ctx); err != nil {
			t.Error(err)
		}
	}()
	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := tx.Rollback(ctx); err != nil {
			t.Error(err)
		}
	}()

	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
	}
	check := func(query string, args ...any) {
		t.Helper()
		var ok bool
		if err := tx.QueryRow(ctx, query, args...).Scan(&ok); err != nil || !ok {
			t.Fatalf("%s: got %t, err %v", query, ok, err)
		}
	}
	fest, dept, edition, team := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	src, leader, member, first, second, third := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	for _, u := range []uuid.UUID{src, leader, member, first, second, third} {
		exec(`INSERT INTO users(id,google_sub,email,full_name,global_role)
        VALUES($1,$2,$3,'Reviewer test','PARTICIPANT')`, u, u.String(), u.String()+"@example.com")
	}
	exec(`INSERT INTO fests(id,slug,name,starts_at,ends_at,venue,status)
       VALUES($1,$2,'Review test',now(),now()+interval '2 days','Campus','PUBLISHED')`, fest, "fest-"+fest.String())
	exec(`INSERT INTO departments(id,fest_id,name,slug) VALUES($1,$2,'Engineering','engineering')`, dept, fest)
	exec(`INSERT INTO fest_members(fest_id,email,user_id,fest_role) VALUES($1,$2,$3,'SRC')`, fest, src.String()+"@example.com", src)
	exec(`INSERT INTO hackathon_editions(id,fest_id,slug,name,status) VALUES($1,$2,$3,'Review test','ACTIVE')`, edition, fest, "hack-"+edition.String())
	campus, away, event, other := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	for cid, eid := range map[uuid.UUID]uuid.UUID{campus: event, away: other} {
		exec(`INSERT INTO events(id,fest_id,department_id,slug,title,start_time,end_time,state,visibility,event_type,fest_visibility,registration_type,created_by)
   VALUES($1,$2,$3,$4,'Demo day',now(),now()+interval '1 day','PUBLISHED','PUBLIC','COMPETITION','PUBLISHED','TEAM',$5)`, eid, fest, dept, "ev-"+eid.String(), src)
		exec(`INSERT INTO hackathon_campuses(id,edition_id,event_id,code,display_name,current_phase)
   VALUES($1,$2,$3,$4,'Demo day','REGISTRATION')`, cid, edition, eid, cid.String()[:8])
	}
	exec(`INSERT INTO teams(id,event_id,name,normalized_name,leader_id) VALUES($1,$2,'First','first',$3)`, team, event, leader)
	for _, u := range []uuid.UUID{leader, member} {
		exec(`INSERT INTO event_registrations(id,event_id,user_id,team_id) VALUES(gen_random_uuid(),$1,$2,$3)`, event, u, team)
	}
	otherTeam := uuid.New()
	exec(`INSERT INTO teams(id,event_id,name,normalized_name,leader_id) VALUES($1,$2,'Second','second',$3)`, otherTeam, other, member)
	exec("SAVEPOINT duplicate")
	join := `INSERT INTO event_registrations(id,event_id,user_id,team_id) VALUES(gen_random_uuid(),$1,$2,$3)`
	_, err = tx.Exec(ctx, join, other, member, otherTeam)
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "23505" || pgErr.ConstraintName != "hackathon_participants_pkey" {
		t.Fatalf("expected edition lock, got %v", err)
	}
	exec("ROLLBACK TO SAVEPOINT duplicate")
	exec("SAVEPOINT problem_cap")
	// The campus cap must include other teams hidden by row-level access.
	otherPitch, brief := uuid.New(), uuid.New()
	exec(`INSERT INTO teams(id,event_id,name,normalized_name,leader_id) VALUES($1,$2,'Other pitch','other pitch',$3)`, otherPitch, event, third)
	exec(`INSERT INTO hackathon_problem_statements(id,edition_id,code,domain,title,description,max_teams_per_campus) VALUES($1,$2,'T1','Testing','Test brief','Pick an idea',1)`, brief, edition)
	exec(`INSERT INTO hackathon_team_meta(team_id,edition_id,campus_id,problem_statement_id) VALUES($1,$2,$3,$4)`, otherPitch, edition, campus, brief)
	exec("SET LOCAL ROLE nst_app")
	exec("SELECT set_config('app.user_id',$1,true)", leader.String())
	check("SELECT count(*)=2 FROM public.hackathon_roster($1)", team)
	check("SELECT public.hackathon_problem_usage($1,$2,$3)=1", campus, brief, team)
	exec("SELECT set_config('app.user_id',$1,true)", first.String())
	check("SELECT count(*)=0 FROM public.hackathon_roster($1)", team)
	check("SELECT public.hackathon_problem_usage($1,$2,$3)=0", campus, brief, team)
	exec("RESET ROLE")
	exec("ROLLBACK TO SAVEPOINT problem_cap")
	exec(`UPDATE event_registrations SET registration_status='CANCELLED' WHERE team_id=$1 AND user_id=$2`, team, member)
	exec(join, other, member, otherTeam)
	exec("SELECT set_config('app.user_id',$1,true)", src.String())
	exec("UPDATE hackathon_campuses SET current_phase='CHECKIN' WHERE id=$1", campus)
	exec("INSERT INTO hackathon_team_meta(team_id,edition_id,campus_id,track_status) VALUES($1,$2,$3,'BYPASSED_DIRECT')", team, edition, campus)
	check("SELECT NOT public.hackathon_entry_allowed(event_id,id) FROM event_registrations WHERE team_id=$1 AND user_id=$2", team, leader)
	exec("UPDATE hackathon_team_meta SET track_status='R2_CONFIRMED' WHERE team_id=$1", team)
	check("SELECT public.hackathon_entry_allowed(event_id,id) FROM event_registrations WHERE team_id=$1 AND user_id=$2", team, leader)
	exec("UPDATE hackathon_campuses SET current_phase='R1_EVAL' WHERE edition_id=$1", edition)
	check("SELECT NOT public.hackathon_entry_allowed(event_id,id) FROM event_registrations WHERE team_id=$1 AND user_id=$2", team, leader)
	exec("UPDATE hackathon_team_meta SET track_status='R1_SUBMITTED' WHERE team_id=$1", team)
	if err := judging.SeedRubrics(ctx, tx, edition); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO hackathon_submissions(team_id,edition_id,campus_id,round,status) VALUES($1,$2,$3,'ROUND_1_PPT','SUBMITTED')`, team, edition, campus)
	for idx, judge := range []uuid.UUID{first, second, third} {
		assignment := uuid.New()
		exec(`INSERT INTO fest_members(fest_id,user_id,email,fest_role,department_id) VALUES($1,$2,$3,'JUDGE',$4)`, fest, judge, judge.String()+"@example.com", dept)
		exec(`INSERT INTO hackathon_judge_assignments(id,edition_id,campus_id,round,user_id,coi_declared)
   VALUES($1,$2,$3,'ROUND_1_PPT',$4,true)`, assignment, edition, away, judge)
		exec(`INSERT INTO hackathon_judge_team_assignments(assignment_id,campus_id,round,judge_user_id,team_id,status)
   VALUES($1,$2,'ROUND_1_PPT',$3,$4,'SUBMITTED')`, assignment, campus, judge, team)
		exec(`INSERT INTO hackathon_evaluations(rubric_id,campus_id,team_id,round,judge_user_id,status,weighted_total,eligibility_pass)
   SELECT id,$1,$2,round,$3,'SUBMITTED',$4,true FROM hackathon_rubrics WHERE edition_id=$5 AND round='ROUND_1_PPT'`, campus, team, judge, []int{45, 90, 80}[idx], edition)
		check("SELECT public.hackathon_ready($1,'ROUND_1_PPT')=$2", campus, idx == 2)
	}
	check("SELECT public.hackathon_team_eligible($1,'ROUND_1_PPT')", team)
	exec("UPDATE hackathon_evaluations SET eligibility_pass=false WHERE team_id=$1 AND judge_user_id=$2", team, third)
	check("SELECT NOT public.hackathon_team_eligible($1,'ROUND_1_PPT')", team)
	exec("UPDATE fest_members SET active=false WHERE fest_id=$1 AND user_id=$2", fest, third)
	check("SELECT NOT public.hackathon_ready($1,'ROUND_1_PPT')", campus)

	// One team member cancelled. Only the remaining member is eligible without a check-in.
	exec("UPDATE events SET cert_enabled=true,start_time=now()-interval '2 hours',end_time=now()-interval '1 hour' WHERE id=$1", event)
	exec("SET LOCAL ROLE nst_app")
	exec("SELECT set_config('app.user_id',$1,true)", leader.String())
	check("SELECT NOT EXISTS(SELECT FROM public.tekron_staff_event_totals($1))", event)
	check("SELECT public.tekron_participation_preview($1) IS NULL", event)
	exec("SELECT set_config('app.user_id',$1,true)", src.String())
	check("SELECT confirmed=1 AND teams=1 AND checked_in=0 FROM public.tekron_staff_event_totals($1)", event)
	message := broadcastRequest{Edition: edition, Sender: src, Campus: &campus, Audience: "ALL_REGISTERED", Subject: "Test message", Message: "Hello team"}
	requestID := uuid.New()
	for range 2 {
		delivery := broadcastDelivery{ID: requestID}
		if err := delivery.enqueue(ctx, tx, message); err != nil {
			t.Fatal(err)
		}
		if delivery.Recipients != 1 {
			t.Fatalf("broadcast recipients %d", delivery.Recipients)
		}
	}
	message.Message = "Changed content"
	if err := (&broadcastDelivery{ID: requestID}).enqueue(ctx, tx, message); err == nil {
		t.Fatal("reused key allowed a different message")
	}
	exec("RESET ROLE")
	check("SELECT count(*)=1 FROM notifications WHERE idempotency_key=$1", "hackb:"+requestID.String()+":"+leader.String())
	check("SELECT count(*)=1 FROM jobs WHERE payload->>'idempotencyKey'=$1", "hackb:"+requestID.String()+":"+leader.String())
	exec("SET LOCAL ROLE nst_app")
	check("SELECT public.tekron_participation_preview($1)=1", event)
	check("SELECT public.tekron_issue_participation_certificates($1,$2)=1", event, src)
	check("SELECT public.tekron_participation_preview($1)=0", event)
	check("SELECT public.tekron_issue_participation_certificates($1,$2)=0", event, src)
	exec("RESET ROLE")
	const revisionSQL = "SELECT public.tekron_schedule_revision(start_time,end_time,registration_start_time,registration_end_time) FROM events WHERE id=$1"
	var revision string
	if err := tx.QueryRow(ctx, revisionSQL, event).Scan(&revision); err != nil {
		t.Fatal(err)
	}
	exec("UPDATE events SET registration_count=registration_count+1 WHERE id=$1", event)
	check("SELECT ("+revisionSQL+")=$2", event, revision)
	exec("UPDATE events SET end_time=end_time+interval '1 minute' WHERE id=$1", event)
	check("SELECT ("+revisionSQL+")<>$2", event, revision)
}
