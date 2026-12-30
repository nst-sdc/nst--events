package fest

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestEventStaffAuthorizationAndRLSIntegration(t *testing.T) {
	// Fixture setup uses the direct pool. Requests always use the runtime role.
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping DB-backed RLS integration test")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	poolCfg, err := pgxpool.ParseConfig(database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("parse DATABASE_URL: %v", err)
	}
	poolCfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	rawPool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		t.Fatalf("connect db: %v", err)
	}
	defer rawPool.Close()

	if err := rawPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("new app pool: %v", err)
	}
	defer appPool.Close()
	h := NewHandler(appPool, config.Config{})
	r := chi.NewRouter()
	h.MountStaffRoutes(r, func(next http.Handler) http.Handler { return next })

	// Create disposable fest, departments, users, and events.
	suffix := uuid.NewString()[:8]
	festID := uuid.New()
	deptA := uuid.New()
	deptB := uuid.New()
	evA := uuid.New()
	evB := uuid.New()

	srcID := uuid.New()
	headAID := uuid.New()
	subheadAID := uuid.New()
	volID := uuid.New()
	vol2ID := uuid.New()
	inactiveID := uuid.New()
	participantID := uuid.New()

	defer func() {
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM event_staff WHERE event_id IN ($1, $2)`, evA, evB)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM events WHERE id IN ($1, $2)`, evA, evB)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM departments WHERE fest_id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = rawPool.Exec(context.Background(), `DELETE FROM users WHERE id = ANY($1)`, []uuid.UUID{srcID, headAID, subheadAID, volID, vol2ID, inactiveID, participantID})
	}()

	// Seed users
	for _, u := range []struct {
		id   uuid.UUID
		role string
		name string
	}{
		{srcID, "STUDENT", "SRC User"},
		{headAID, "STUDENT", "Head A"},
		{subheadAID, "STUDENT", "Subhead A"},
		{volID, "STUDENT", "Volunteer 1"},
		{vol2ID, "STUDENT", "Volunteer 2"},
		{inactiveID, "STUDENT", "Inactive Member"},
		{participantID, "PARTICIPANT", "External Participant"},
	} {
		if _, err := rawPool.Exec(ctx, `
			INSERT INTO users (id, google_sub, email, full_name, global_role)
			VALUES ($1, $2, $3, $4, $5::"GlobalRole")
		`, u.id, "sub-"+u.id.String(), u.id.String()+"@test.local", u.name, u.role); err != nil {
			t.Fatalf("seed user %s: %v", u.name, err)
		}
	}

	if _, err := rawPool.Exec(ctx, `
		INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status)
		VALUES ($1, $2, 'Tekron Int Test', NOW(), NOW() + INTERVAL '2 days', 'Campus', 'PUBLISHED')
	`, festID, "tekron-int-"+suffix); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO departments (id, fest_id, name, slug) VALUES
		($1, $3, 'Dept A', 'dept-a'),
		($2, $3, 'Dept B', 'dept-b')
	`, deptA, deptB, festID); err != nil {
		t.Fatalf("seed depts: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO events (id, title, start_time, end_time, state, visibility, event_type, created_by, fest_id, department_id, fest_visibility, registration_type) VALUES
		($1, 'Event A', NOW() + INTERVAL '1 hour', NOW() + INTERVAL '3 hours', 'PUBLISHED','PUBLIC','COMPETITION', $6, $3, $4, 'PUBLISHED', 'INDIVIDUAL'),
		($2, 'Event B', NOW() + INTERVAL '1 hour', NOW() + INTERVAL '3 hours', 'PUBLISHED','PUBLIC','COMPETITION', $6, $3, $5, 'PUBLISHED', 'INDIVIDUAL')
	`, evA, evB, festID, deptA, deptB, srcID); err != nil {
		t.Fatalf("seed events: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO fest_members (id, fest_id, email, user_id, fest_role, department_id, active) VALUES
		(gen_random_uuid(), $1, $2, $3, 'SRC', NULL, true),
		(gen_random_uuid(), $1, $4, $5, 'HEAD', $6, true),
		(gen_random_uuid(), $1, $7, $8, 'SUBHEAD', $6, true),
		(gen_random_uuid(), $1, $9, $10, 'VOLUNTEER', $6, true),
		(gen_random_uuid(), $1, $11, $12, 'VOLUNTEER', $6, true),
		(gen_random_uuid(), $1, $13, $14, 'VOLUNTEER', $6, false)
	`, festID,
		srcID.String()+"@test.local", srcID,
		headAID.String()+"@test.local", headAID, deptA,
		subheadAID.String()+"@test.local", subheadAID,
		volID.String()+"@test.local", volID,
		vol2ID.String()+"@test.local", vol2ID,
		inactiveID.String()+"@test.local", inactiveID,
	); err != nil {
		t.Fatalf("seed fest_members: %v", err)
	}

	callAssign := func(actor, eventID, target uuid.UUID, canCheckin bool) int {
		body, _ := json.Marshal(map[string]any{"userId": target.String(), "canCheckin": canCheckin})
		req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/staff/events/"+eventID.String()+"/staff", strings.NewReader(string(body)))
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code >= 500 {
			t.Logf("callAssign 500 body: %s", rec.Body.String())
		}
		return rec.Code
	}
	callRevoke := func(actor, eventID, target uuid.UUID) int {
		req := httptest.NewRequestWithContext(ctx, http.MethodDelete, "/staff/events/"+eventID.String()+"/staff/"+target.String(), nil)
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec.Code
	}
	listEvents := func(actor uuid.UUID) []uuid.UUID {
		req := httptest.NewRequestWithContext(ctx, http.MethodGet, "/staff/events?festId="+festID.String(), nil)
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET /staff/events status = %d: %s", rec.Code, rec.Body.String())
		}
		var parsed struct {
			Events []struct {
				ID uuid.UUID `json:"id"`
			} `json:"events"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
			t.Fatalf("unmarshal events: %v", err)
		}
		ids := make([]uuid.UUID, 0, len(parsed.Events))
		for _, ev := range parsed.Events {
			ids = append(ids, ev.ID)
		}
		return ids
	}

	// 1. SRC assigns volunteer to Event B
	if code := callAssign(srcID, evB, volID, true); code != http.StatusOK {
		t.Fatalf("SRC assign vol to evB = %d, want 200", code)
	}
	// 2. HEAD assigns volunteer in their department (Event A)
	if code := callAssign(headAID, evA, volID, true); code != http.StatusOK {
		t.Fatalf("HEAD assign vol to evA = %d, want 200", code)
	}
	if code := callAssign(subheadAID, evA, vol2ID, true); code != 403 {
		t.Fatalf("undelegated assignment %d", code)
	}
	if _, err := rawPool.Exec(ctx, "UPDATE fest_members SET can_manage_volunteers=true WHERE fest_id=$1 AND user_id=$2", festID, subheadAID); err != nil {
		t.Fatal(err)
	}
	// 3. Delegated SUBHEAD assigns volunteer in their department (Event A)
	if code := callAssign(subheadAID, evA, vol2ID, true); code != http.StatusOK {
		t.Fatalf("SUBHEAD assign vol2 to evA = %d, want 200", code)
	}
	// 4. HEAD cross-department assignment (Event B) -> 403
	if code := callAssign(headAID, evB, vol2ID, true); code != http.StatusForbidden {
		t.Fatalf("HEAD cross-dept assign = %d, want 403", code)
	}
	// 5. SUBHEAD cross-department assignment (Event B) -> 403
	if code := callAssign(subheadAID, evB, vol2ID, true); code != http.StatusForbidden {
		t.Fatalf("SUBHEAD cross-dept assign = %d, want 403", code)
	}
	// 6. VOLUNTEER attempting to assign another volunteer -> 403
	if code := callAssign(volID, evA, vol2ID, true); code != http.StatusForbidden {
		t.Fatalf("VOLUNTEER assign vol2 = %d, want 403", code)
	}
	// 7. Inactive fest member rejected -> 409
	if code := callAssign(srcID, evA, inactiveID, true); code != http.StatusConflict {
		t.Fatalf("assign inactive fest member = %d, want 409", code)
	}
	// 8. External PARTICIPANT rejected -> 403
	if code := callAssign(participantID, evA, vol2ID, true); code != http.StatusForbidden {
		t.Fatalf("PARTICIPANT assign = %d, want 403", code)
	}
	if ids := listEvents(participantID); len(ids) != 0 {
		t.Fatalf("PARTICIPANT saw %d events, want 0", len(ids))
	}

	checkRLSCanCheckin := func(userID, eventID uuid.UUID) bool {
		var allowed bool
		if err := database.WithUserContextTx(ctx, appPool, userID, func(tx pgx.Tx, _ *sqlc.Queries) error {
			return tx.QueryRow(ctx, "SELECT COALESCE(public.can_checkin($1), false)", eventID).Scan(&allowed)
		}); err != nil {
			t.Fatalf("query public.can_checkin: %v", err)
		}
		return allowed
	}

	// Verify assigned volunteer sees evA and evB, and RLS can_checkin(evA) is true.
	if ids := listEvents(volID); len(ids) != 2 {
		t.Fatalf("assigned volunteer saw %d events, want 2", len(ids))
	}
	if !checkRLSCanCheckin(volID, evA) {
		t.Fatal("expected RLS public.can_checkin=true for assigned volunteer")
	}

	// 9. Revoke volunteer on evA -> immediately loses access in API & RLS.
	if code := callRevoke(subheadAID, evA, volID); code != http.StatusOK {
		t.Fatalf("SUBHEAD revoke vol on evA = %d, want 200", code)
	}
	if ids := listEvents(volID); len(ids) != 1 || ids[0] != evB {
		t.Fatalf("revoked volunteer on evA saw %v, want only [%s]", ids, evB)
	}
	if checkRLSCanCheckin(volID, evA) {
		t.Fatal("expected RLS public.can_checkin=false after revoke")
	}

	// 10. Role-aware GET /v1/staff/roster & phone_visible privacy checks
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO participant_profiles (user_id, organisation_raw, phone, terms_version, terms_accepted_at, is_internal)
		VALUES ($1, 'NST', '+919999988888', 1, NOW(), true),
		       ($2, 'NST', '+919999977777', 1, NOW(), true)
		ON CONFLICT (user_id) DO NOTHING
	`, volID, vol2ID); err != nil {
		t.Fatalf("seed phones: %v", err)
	}
	// Hide vol2 phone
	_, _ = rawPool.Exec(ctx, `UPDATE fest_members SET phone_visible = false WHERE fest_id = $1 AND user_id = $2`, festID, vol2ID)

	getRoster := func(actor uuid.UUID) (int, struct {
		Scope     string `json:"scope"`
		CanManage bool   `json:"canManage"`
		Members   []struct {
			Email        string  `json:"email"`
			FestRole     string  `json:"festRole"`
			DepartmentID *string `json:"departmentId"`
			Phone        *string `json:"phone"`
			Active       bool    `json:"active"`
		} `json:"members"`
	}) {
		req := httptest.NewRequestWithContext(ctx, http.MethodGet, "/staff/roster?festId="+festID.String(), nil)
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		var parsed struct {
			Scope     string `json:"scope"`
			CanManage bool   `json:"canManage"`
			Members   []struct {
				Email        string  `json:"email"`
				FestRole     string  `json:"festRole"`
				DepartmentID *string `json:"departmentId"`
				Phone        *string `json:"phone"`
				Active       bool    `json:"active"`
			} `json:"members"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &parsed)
		return rec.Code, parsed
	}

	// SRC sees fest-wide roster (including SRC, Dept A, inactive)
	if code, res := getRoster(srcID); code != http.StatusOK || res.Scope != "FEST" || !res.CanManage || len(res.Members) < 5 {
		t.Fatalf("SRC roster failed: code=%d scope=%s canManage=%v count=%d", code, res.Scope, res.CanManage, len(res.Members))
	}
	// HEAD A sees only Dept A active members, canManage=false, no SRC, no inactive, phone hidden for vol2
	code, headRes := getRoster(headAID)
	if code != http.StatusOK || headRes.Scope != "DEPARTMENT" || headRes.CanManage {
		t.Fatalf("HEAD roster failed: code=%d scope=%s canManage=%v", code, headRes.Scope, headRes.CanManage)
	}
	for _, m := range headRes.Members {
		if m.FestRole == "SRC" || !m.Active || (m.DepartmentID != nil && *m.DepartmentID != deptA.String()) {
			t.Fatalf("HEAD roster leaked unauthorized member: %+v", m)
		}
		if m.Email == vol2ID.String()+"@test.local" && m.Phone != nil {
			t.Fatalf("phone_visible=false leaked phone: %v", *m.Phone)
		}
		if m.Email == volID.String()+"@test.local" && (m.Phone == nil || *m.Phone != "+919999988888") {
			t.Fatalf("expected phone_visible=true phone, got %v", m.Phone)
		}
	}
	// SUBHEAD A sees Dept A only, canManage=false
	if code, subRes := getRoster(subheadAID); code != http.StatusOK || subRes.Scope != "DEPARTMENT" || subRes.CanManage || len(subRes.Members) != 4 {
		t.Fatalf("SUBHEAD roster failed: code=%d scope=%s count=%d", code, subRes.Scope, len(subRes.Members))
	}
	// VOLUNTEER & PARTICIPANT get 403 on GET /staff/roster
	if code, _ := getRoster(volID); code != http.StatusForbidden {
		t.Fatalf("VOLUNTEER roster = %d, want 403", code)
	}
	if code, _ := getRoster(participantID); code != http.StatusForbidden {
		t.Fatalf("PARTICIPANT roster = %d, want 403", code)
	}
	// Reactivation links the existing private account in the same write, even
	// though an organiser has no general permission to query user profiles.
	email := participantID.String() + "@test.local"
	if _, err := rawPool.Exec(ctx, `INSERT INTO fest_members(fest_id,email,fest_role,active) VALUES($1,$2,'VOLUNTEER',false)`, festID, email); err != nil {
		t.Fatal(err)
	}
	reactivate := httptest.NewRequestWithContext(ctx, http.MethodPost, "/staff/roster", strings.NewReader(`{"festId":"`+festID.String()+`","email":"`+email+`","festRole":"VOLUNTEER","phoneVisible":false}`))
	reactivate = reactivate.WithContext(middleware.WithAuthenticatedUserID(ctx, srcID))
	reply := httptest.NewRecorder()
	r.ServeHTTP(reply, reactivate)
	var linked sqlc.UpsertFestMemberRow
	if reply.Code != http.StatusOK {
		t.Fatalf("reactivation: %d %s", reply.Code, reply.Body.String())
	}
	if err := json.Unmarshal(reply.Body.Bytes(), &linked); err != nil {
		t.Fatal(err)
	}
	if !linked.Active || !linked.UserID.Valid || uuid.UUID(linked.UserID.Bytes) != participantID || linked.PhoneVisible {
		t.Fatal("reactivation did not return linked private member")
	}
	// HEAD cannot write to POST /staff/roster -> 403
	writeReq := httptest.NewRequestWithContext(ctx, http.MethodPost, "/staff/roster", strings.NewReader(`{"festId":"`+festID.String()+`","email":"new@test.local","festRole":"VOLUNTEER"}`))
	writeReq = writeReq.WithContext(middleware.WithAuthenticatedUserID(writeReq.Context(), headAID))
	writeRec := httptest.NewRecorder()
	r.ServeHTTP(writeRec, writeReq)
	if writeRec.Code != http.StatusForbidden {
		t.Fatalf("HEAD POST /staff/roster = %d, want 403", writeRec.Code)
	}
}
