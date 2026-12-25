package tekronreg

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestValidateTeamBoundsAndErrorHelpers(t *testing.T) {
	int4 := func(v int32) pgtype.Int4 { return pgtype.Int4{Int32: v, Valid: true} }

	if err := validateTeamBounds(int4(2), int4(4)); err != nil {
		t.Fatalf("expected valid bounds 2..4, got %v", err)
	}
	if err := validateTeamBounds(pgtype.Int4{}, int4(4)); err != nil {
		t.Fatalf("expected valid nil..4, got %v", err)
	}
	if err := validateTeamBounds(int4(0), int4(4)); err == nil {
		t.Fatal("expected error for team_min=0")
	}
	if err := validateTeamBounds(int4(2), int4(0)); err == nil {
		t.Fatal("expected error for team_max=0")
	}
	if err := validateTeamBounds(int4(5), int4(3)); err == nil {
		t.Fatal("expected error for team_min > team_max")
	}

	if !isActiveTeamStatus("FORMING") || !isActiveTeamStatus("REGISTERED") {
		t.Fatal("expected FORMING and REGISTERED to be active")
	}
	if isActiveTeamStatus("CANCELLED") || isActiveTeamStatus("WAITLISTED") || isActiveTeamStatus("") {
		t.Fatal("expected CANCELLED/WAITLISTED/empty to be inactive")
	}

	dupNameErr := &pgconn.PgError{Code: "23505", ConstraintName: "teams_event_id_normalized_name_key"}
	if !isUniqueViolation(dupNameErr, "normalized_name") {
		t.Fatal("expected normalized_name unique violation match")
	}
	if isUniqueViolation(dupNameErr, "join_code") {
		t.Fatal("unexpected join_code match for normalized_name error")
	}
	if isUniqueViolation(errors.New("connection reset"), "") {
		t.Fatal("non-pg unique error must not match isUniqueViolation")
	}
}

func TestTeamRegistrationReliabilityIntegration(t *testing.T) {
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping team reliability integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping team reliability integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	h := NewHandler(appPool, config.Config{PaymentsMode: "test"})
	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	h.MountRoutes(r, passAuth, passAuth)

	suffix := uuid.NewString()[:8]
	festID := uuid.New()
	u1, u2, u3 := uuid.New(), uuid.New(), uuid.New()
	evValid := uuid.New()
	evBadBounds := uuid.New()

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload->>'eventId' IN ($1, $2)`, evValid.String(), evBadBounds.String())
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id IN ($1, $2)`, evValid, evBadBounds)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM teams WHERE event_id IN ($1, $2)`, evValid, evBadBounds)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1, $2)`, evValid, evBadBounds)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM participant_profiles WHERE user_id = ANY($1)`, []uuid.UUID{u1, u2, u3})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, []uuid.UUID{u1, u2, u3})
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'Rel Fest', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "rel-"+suffix)
	for _, uid := range []uuid.UUID{u1, u2, u3} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, 'Rel User', 'PARTICIPANT')`, uid, "rel-sub-"+uid.String(), uid.String()+"@rel.local")
		mustExec(`INSERT INTO participant_profiles (user_id, organisation_raw, phone, terms_version, terms_accepted_at, is_internal) VALUES ($1, 'Test College', '+919876543210', 1, NOW(), false)`, uid)
	}
	mustExec(`INSERT INTO events (id, fest_id, title, slug, event_type, state, visibility, fest_visibility, registration_state, registration_type, is_paid, price_paise, max_capacity, max_participants, team_min, team_max, start_time, end_time, created_by, updated_at) VALUES
		($1, $3, 'Rel Valid Team Event', $4, 'HACKATHON', 'PUBLISHED', 'PUBLIC', 'PUBLISHED', 'OPEN', 'TEAM', false, 0, 2, 10, 2, 2, NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', $6, NOW()),
		($2, $3, 'Rel Bad Bounds Event', $5, 'HACKATHON', 'PUBLISHED', 'PUBLIC', 'PUBLISHED', 'OPEN', 'TEAM', false, 0, 2, 10, 4, 2, NOW()+INTERVAL '2 days', NOW()+INTERVAL '3 days', $6, NOW())`,
		evValid, evBadBounds, festID, "rel-ev-ok-"+suffix, "rel-ev-bad-"+suffix, u1)

	doReq := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(middleware.WithAuthenticatedUserID(req.Context(), actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}
	parseCode := func(rec *httptest.ResponseRecorder) string {
		var body struct {
			Code string `json:"code"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		return body.Code
	}

	// 1. Misconfigured team_min > team_max rejects team creation with INVALID_TEAM_CONFIG.
	badRec := doReq(u1, http.MethodPost, "/tekron/events/"+evBadBounds.String()+"/teams", `{"teamName":"BadConfig"}`)
	if badRec.Code != http.StatusConflict || parseCode(badRec) != "INVALID_TEAM_CONFIG" {
		t.Fatalf("expected 409 INVALID_TEAM_CONFIG, got %d (%s)", badRec.Code, badRec.Body.String())
	}

	// 2. Unknown event returns 404 (not 500).
	missingEvRec := doReq(u1, http.MethodPost, "/tekron/events/"+uuid.NewString()+"/teams", `{"teamName":"GhostEvent"}`)
	if missingEvRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for missing event, got %d (%s)", missingEvRec.Code, missingEvRec.Body.String())
	}

	// 3. Leader creates team A (forming, allowed even with team_min=2).
	createRec := doReq(u1, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams", `{"teamName":"Nebula"}`)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create team = %d: %s", createRec.Code, createRec.Body.String())
	}
	var created struct {
		TeamID         string `json:"teamId"`
		TeamStatus     string `json:"teamStatus"`
		JoinCode       string `json:"joinCode"`
		RegistrationID string `json:"registrationId"`
		Duplicate      bool   `json:"duplicate"`
	}
	if err := json.Unmarshal(createRec.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode create response: %v", err)
	}
	if created.TeamStatus != "FORMING" {
		t.Fatalf("expected teamStatus=FORMING below team_min=2, got %q", created.TeamStatus)
	}
	var dbTeamStatus string
	if err := adminPool.QueryRow(ctx, `SELECT status::text FROM teams WHERE id = $1`, created.TeamID).Scan(&dbTeamStatus); err != nil {
		t.Fatalf("query team status after create: %v", err)
	}
	if dbTeamStatus != "FORMING" {
		t.Fatalf("expected DB teams.status=FORMING after create, got %q", dbTeamStatus)
	}

	// 4. Retrying create with same team name (case-insensitive) is idempotent.
	retryCreateRec := doReq(u1, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams", `{"teamName":"nebula"}`)
	if retryCreateRec.Code != http.StatusCreated {
		t.Fatalf("idempotent retry create = %d: %s", retryCreateRec.Code, retryCreateRec.Body.String())
	}
	var retryCreated struct {
		TeamID         string `json:"teamId"`
		JoinCode       string `json:"joinCode"`
		RegistrationID string `json:"registrationId"`
		Duplicate      bool   `json:"duplicate"`
	}
	if err := json.Unmarshal(retryCreateRec.Body.Bytes(), &retryCreated); err != nil {
		t.Fatalf("decode retry create response: %v", err)
	}
	if !retryCreated.Duplicate || retryCreated.TeamID != created.TeamID || retryCreated.RegistrationID != created.RegistrationID || retryCreated.JoinCode != created.JoinCode {
		t.Fatalf("expected idempotent create match, got %+v vs %+v", retryCreated, created)
	}

	// 5. Same leader creating a different team name returns ALREADY_REGISTERED.
	diffTeamRec := doReq(u1, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams", `{"teamName":"OtherName"}`)
	if diffTeamRec.Code != http.StatusConflict || parseCode(diffTeamRec) != "ALREADY_REGISTERED" {
		t.Fatalf("expected 409 ALREADY_REGISTERED, got %d (%s)", diffTeamRec.Code, diffTeamRec.Body.String())
	}

	// 6. Different user using the same team name returns TEAM_NAME_TAKEN.
	dupNameRec := doReq(u2, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams", `{"teamName":"NEBULA"}`)
	if dupNameRec.Code != http.StatusConflict || parseCode(dupNameRec) != "TEAM_NAME_TAKEN" {
		t.Fatalf("expected 409 TEAM_NAME_TAKEN, got %d (%s)", dupNameRec.Code, dupNameRec.Body.String())
	}

	// 7. u2 joins Nebula (now 2/2 = full).
	joinRec := doReq(u2, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams/join-by-code", `{"joinCode":"`+created.JoinCode+`"}`)
	if joinRec.Code != http.StatusCreated {
		t.Fatalf("u2 join = %d: %s", joinRec.Code, joinRec.Body.String())
	}
	var joined struct {
		RegistrationID string `json:"registrationId"`
		TeamID         string `json:"teamId"`
		TeamStatus     string `json:"teamStatus"`
		Duplicate      bool   `json:"duplicate"`
	}
	_ = json.Unmarshal(joinRec.Body.Bytes(), &joined)
	if joined.TeamStatus != "REGISTERED" {
		t.Fatalf("expected teamStatus=REGISTERED once team_min=2 met, got %q", joined.TeamStatus)
	}
	if err := adminPool.QueryRow(ctx, `SELECT status::text FROM teams WHERE id = $1`, created.TeamID).Scan(&dbTeamStatus); err != nil {
		t.Fatalf("query team status after join: %v", err)
	}
	if dbTeamStatus != "REGISTERED" {
		t.Fatalf("expected DB teams.status=REGISTERED after join, got %q", dbTeamStatus)
	}

	// 8. Retrying join-by-code by u2 succeeds idempotently even though the team is now full.
	retryJoinRec := doReq(u2, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams/join-by-code", `{"joinCode":"`+created.JoinCode+`"}`)
	if retryJoinRec.Code != http.StatusCreated {
		t.Fatalf("u2 idempotent retry join = %d: %s", retryJoinRec.Code, retryJoinRec.Body.String())
	}
	var retryJoined struct {
		RegistrationID string `json:"registrationId"`
		TeamID         string `json:"teamId"`
		Duplicate      bool   `json:"duplicate"`
	}
	_ = json.Unmarshal(retryJoinRec.Body.Bytes(), &retryJoined)
	if !retryJoined.Duplicate || retryJoined.RegistrationID != joined.RegistrationID || retryJoined.TeamID != joined.TeamID {
		t.Fatalf("expected idempotent join match, got %+v vs %+v", retryJoined, joined)
	}

	// 9. u3 joining full team gets distinct TEAM_FULL error.
	fullTeamRec := doReq(u3, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams/join-by-code", `{"joinCode":"`+created.JoinCode+`"}`)
	if fullTeamRec.Code != http.StatusConflict || parseCode(fullTeamRec) != "TEAM_FULL" {
		t.Fatalf("expected 409 TEAM_FULL, got %d (%s)", fullTeamRec.Code, fullTeamRec.Body.String())
	}

	// 10. Inactive (CANCELLED with deleted_at NULL) team rejects join with TEAM_INACTIVE.
	cancelledTeamID := uuid.New()
	cancelledCode := "CX" + strings.ToUpper(uuid.NewString()[:4])
	mustExec(`INSERT INTO teams (id, event_id, name, normalized_name, leader_id, join_code, status) VALUES ($1, $2, 'CancelledTeam', 'cancelledteam', $3, $4, 'CANCELLED')`, cancelledTeamID, evValid, u1, cancelledCode)
	inactiveRec := doReq(u3, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams/join-by-code", `{"joinCode":"`+cancelledCode+`"}`)
	if inactiveRec.Code != http.StatusConflict || parseCode(inactiveRec) != "TEAM_INACTIVE" {
		t.Fatalf("expected 409 TEAM_INACTIVE for cancelled team, got %d (%s)", inactiveRec.Code, inactiveRec.Body.String())
	}

	// 11. Waitlisted team rejects join with TEAM_INACTIVE.
	wlTeamID := uuid.New()
	wlCode := "WL" + strings.ToUpper(uuid.NewString()[:4])
	mustExec(`INSERT INTO teams (id, event_id, name, normalized_name, leader_id, join_code, status) VALUES ($1, $2, 'WaitlistedTeam', 'waitlistedteam', $3, $4, 'WAITLISTED')`, wlTeamID, evValid, u1, wlCode)
	wlRec := doReq(u3, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams/join-by-code", `{"joinCode":"`+wlCode+`"}`)
	if wlRec.Code != http.StatusConflict || parseCode(wlRec) != "TEAM_INACTIVE" {
		t.Fatalf("expected 409 TEAM_INACTIVE for waitlisted team, got %d (%s)", wlRec.Code, wlRec.Body.String())
	}

	// 12. Deleted team rejects join and lookup with 409 TEAM_INACTIVE (no team data leaked).
	delTeamID := uuid.New()
	delCode := "DL" + strings.ToUpper(uuid.NewString()[:4])
	mustExec(`INSERT INTO teams (id, event_id, name, normalized_name, leader_id, join_code, status, deleted_at) VALUES ($1, $2, 'DeletedTeam', 'deletedteam', $3, $4, 'CANCELLED', NOW())`, delTeamID, evValid, u1, delCode)
	delRec := doReq(u3, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams/join-by-code", `{"joinCode":"`+delCode+`"}`)
	if delRec.Code != http.StatusConflict || parseCode(delRec) != "TEAM_INACTIVE" {
		t.Fatalf("expected 409 TEAM_INACTIVE for deleted team join, got %d (%s)", delRec.Code, delRec.Body.String())
	}

	// 12b. Join-code lookup excludes cancelled/waitlisted/deleted teams with 409 TEAM_INACTIVE; unknown returns 404; active returns 200.
	activeLookup := doReq(u3, http.MethodGet, "/tekron/events/"+evValid.String()+"/teams/lookup?code="+created.JoinCode, "")
	if activeLookup.Code != http.StatusOK {
		t.Fatalf("expected 200 for active team lookup, got %d (%s)", activeLookup.Code, activeLookup.Body.String())
	}
	for _, tc := range []struct {
		label string
		code  string
	}{
		{"cancelled", cancelledCode},
		{"waitlisted", wlCode},
		{"deleted", delCode},
	} {
		rec := doReq(u3, http.MethodGet, "/tekron/events/"+evValid.String()+"/teams/lookup?code="+tc.code, "")
		if rec.Code != http.StatusConflict || parseCode(rec) != "TEAM_INACTIVE" {
			t.Fatalf("expected 409 TEAM_INACTIVE for %s team lookup, got %d (%s)", tc.label, rec.Code, rec.Body.String())
		}
		if strings.Contains(rec.Body.String(), "CancelledTeam") || strings.Contains(rec.Body.String(), "DeletedTeam") || strings.Contains(rec.Body.String(), "WaitlistedTeam") {
			t.Fatalf("lookup leaked inactive team name for %s: %s", tc.label, rec.Body.String())
		}
	}
	unknownLookup := doReq(u3, http.MethodGet, "/tekron/events/"+evValid.String()+"/teams/lookup?code=NOPE99", "")
	if unknownLookup.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown team code lookup, got %d (%s)", unknownLookup.Code, unknownLookup.Body.String())
	}

	// 13. u2 trying to join a DIFFERENT active team gets ALREADY_REGISTERED.
	otherTeamID := uuid.New()
	otherCode := "OT" + strings.ToUpper(uuid.NewString()[:4])
	otherRegID := uuid.New()
	mustExec(`INSERT INTO teams (id, event_id, name, normalized_name, leader_id, join_code, status) VALUES ($1, $2, 'OtherActive', 'otheractive', $3, $4, 'FORMING')`, otherTeamID, evValid, u3, otherCode)
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, participation_role, ticket_code) VALUES ($1, $2, $3, $4, 'REGISTERED', 'ATTENDEE', $5)`, otherRegID, evValid, u3, otherTeamID, strings.ToUpper(uuid.NewString()[:8]))
	dupJoinRec := doReq(u2, http.MethodPost, "/tekron/events/"+evValid.String()+"/teams/join-by-code", `{"joinCode":"`+otherCode+`"}`)
	if dupJoinRec.Code != http.StatusConflict || parseCode(dupJoinRec) != "ALREADY_REGISTERED" {
		t.Fatalf("expected 409 ALREADY_REGISTERED for joining different team, got %d (%s)", dupJoinRec.Code, dupJoinRec.Body.String())
	}

	// 14. Confirm no duplicate teams or registrations were created for u1/u2.
	var teamCount, regCount int
	if err := adminPool.QueryRow(ctx, `SELECT count(*) FROM teams WHERE event_id = $1 AND normalized_name = 'nebula'`, evValid).Scan(&teamCount); err != nil {
		t.Fatalf("count teams: %v", err)
	}
	if err := adminPool.QueryRow(ctx, `SELECT count(*) FROM event_registrations WHERE event_id = $1 AND user_id IN ($2, $3) AND deleted_at IS NULL`, evValid, u1, u2).Scan(&regCount); err != nil {
		t.Fatalf("count regs: %v", err)
	}
	if teamCount != 1 || regCount != 2 {
		t.Fatalf("expected 1 nebula team and 2 active regs, got teams=%d regs=%d", teamCount, regCount)
	}

	// 15. When u2 cancels and Nebula drops below team_min=2, teams.status demotes back to FORMING.
	cancelU2Rec := doReq(u2, http.MethodDelete, "/tekron/registrations/"+joined.RegistrationID, "")
	if cancelU2Rec.Code != http.StatusOK {
		t.Fatalf("cancel u2 = %d: %s", cancelU2Rec.Code, cancelU2Rec.Body.String())
	}
	if err := adminPool.QueryRow(ctx, `SELECT status::text FROM teams WHERE id = $1`, created.TeamID).Scan(&dbTeamStatus); err != nil {
		t.Fatalf("query team status after u2 cancel: %v", err)
	}
	if dbTeamStatus != "FORMING" {
		t.Fatalf("expected DB teams.status=FORMING after dropping below team_min=2, got %q", dbTeamStatus)
	}
}
