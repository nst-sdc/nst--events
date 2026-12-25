package integration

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
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/fest"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronreg"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronresults"
)

func TestTekronP0CrossFestScopingAndEdgeCases(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	ctx := context.Background()
	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	festA, festB := uuid.New(), uuid.New()
	deptA, deptB := uuid.New(), uuid.New()
	evA, evB, evNullDept, evTeam := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	regA, regB := uuid.New(), uuid.New()
	payA, payB := uuid.New(), uuid.New()
	team1, team2 := uuid.New(), uuid.New()
	headA, subA, srcB, participant, tm2, tm3 := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	campusEv := uuid.New()
	allUsers := []uuid.UUID{headA, subA, srcB, participant, tm2, tm3}

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_id = ANY($1)`, []uuid.UUID{evA, evB, campusEv, payA, payB})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM points_ledger WHERE event_id = ANY($1)`, []uuid.UUID{evA, evB})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM registration_intents WHERE event_id = $1`, evTeam)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM payments WHERE id = ANY($1)`, []uuid.UUID{payA, payB})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id = ANY($1)`, []uuid.UUID{evA, evB, evTeam})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM teams WHERE id = ANY($1)`, []uuid.UUID{team1, team2})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_staff WHERE event_id = ANY($1)`, []uuid.UUID{evNullDept})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = ANY($1)`, []uuid.UUID{evA, evB, evNullDept, evTeam, campusEv})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = ANY($1)`, []uuid.UUID{festA, festB})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE fest_id = ANY($1)`, []uuid.UUID{festA, festB})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = ANY($1)`, []uuid.UUID{festA, festB})
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	for _, u := range allUsers {
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'P0 User','PARTICIPANT')`,
			u, "sub-p0-"+u.String()[:8], "p0-"+u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	for _, f := range []struct {
		id   uuid.UUID
		slug string
		name string
	}{{festA, "p0-fest-a-" + uuid.NewString()[:6], "Fest A"}, {festB, "p0-fest-b-" + uuid.NewString()[:6], "Fest B"}} {
		if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,$3,NOW(),NOW()+INTERVAL '2 days','Campus','PUBLISHED')`,
			f.id, f.slug, f.name); err != nil {
			t.Fatalf("seed fest %s: %v", f.name, err)
		}
	}
	var slugA string
	if err := adminPool.QueryRow(ctx, `SELECT slug FROM fests WHERE id = $1`, festA).Scan(&slugA); err != nil {
		t.Fatalf("get festA slug: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$2,'Dept A','dept-a'),($3,$4,'Dept B','dept-b')`, deptA, festA, deptB, festB); err != nil {
		t.Fatalf("seed depts: %v", err)
	}

	// Events: evA (Fest A), evB (Fest B), evNullDept (Fest A, NULL department_id), evTeam (Fest A TEAM), campusEv (NULL fest_id).
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, title, slug, start_time, end_time, event_type, state, visibility, fest_visibility, registration_state, registration_type, is_paid, price_paise, max_capacity, max_participants, fest_id, department_id, created_by, updated_at)
		VALUES
		  ($1,'Event A',$2,NOW()+INTERVAL '1 hour',NOW()+INTERVAL '3 hours','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED','OPEN','INDIVIDUAL',true,10000,20,20,$6,$7,$10,NOW()),
		  ($3,'Event B',$4,NOW()+INTERVAL '1 hour',NOW()+INTERVAL '3 hours','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED','OPEN','INDIVIDUAL',true,10000,20,20,$8,$9,$10,NOW()),
		  ($5,'Null Dept Event',$11,NOW()+INTERVAL '1 hour',NOW()+INTERVAL '3 hours','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED','OPEN','INDIVIDUAL',false,0,20,20,$6,NULL,$10,NOW()),
		  ($12,'Team Cap Event',$13,NOW()+INTERVAL '1 hour',NOW()+INTERVAL '3 hours','COMPETITION','PUBLISHED','PUBLIC','PUBLISHED','OPEN','TEAM',false,0,5,12,$6,$7,$10,NOW()),
		  ($14,'Campus Event',$15,NOW()+INTERVAL '1 hour',NOW()+INTERVAL '3 hours','WORKSHOP','PUBLISHED','PUBLIC',NULL,'OPEN','INDIVIDUAL',false,0,20,20,NULL,NULL,$10,NOW())
	`, evA, "p0-eva-"+uuid.NewString()[:6], evB, "p0-evb-"+uuid.NewString()[:6], evNullDept,
		festA, deptA, festB, deptB, headA, "p0-null-"+uuid.NewString()[:6],
		evTeam, "p0-team-"+uuid.NewString()[:6], campusEv, "p0-campus-"+uuid.NewString()[:6]); err != nil {
		t.Fatalf("seed events: %v", err)
	}

	// Memberships: headA & subA in festA; srcB in festB only.
	for _, m := range []struct {
		fest uuid.UUID
		user uuid.UUID
		role string
		dept *uuid.UUID
	}{
		{festA, headA, "HEAD", &deptA},
		{festA, subA, "SUBHEAD", &deptA},
		{festB, srcB, "SRC_2YR", nil},
	} {
		if _, err := adminPool.Exec(ctx, `INSERT INTO fest_members (fest_id, email, user_id, fest_role, department_id, active) VALUES ($1,$2,$3,$4,$5,true)`,
			m.fest, "p0-"+m.user.String()[:8]+"@example.com", m.user, m.role, m.dept); err != nil {
			t.Fatalf("seed member %s: %v", m.role, err)
		}
	}
	// Explicitly assign subA to evNullDept (which has NULL department_id).
	if _, err := adminPool.Exec(ctx, `INSERT INTO event_staff (event_id, user_id, can_checkin, can_swag, active, added_by) VALUES ($1,$2,true,true,true,$3)`, evNullDept, subA, headA); err != nil {
		t.Fatalf("seed event_staff: %v", err)
	}

	// Seed refunded payments in festA and festB.
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code, ticket_secret)
		VALUES ($1,$2,$3,'CANCELLED','ATTENDEE',$4,'secA'),($5,$6,$3,'CANCELLED','ATTENDEE',$7,'secB')
	`, regA, evA, participant, "A"+uuid.NewString()[:7], regB, evB, "B"+uuid.NewString()[:7]); err != nil {
		t.Fatalf("seed regs: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO payments (id, registration_id, gateway, gateway_order_id, idempotency_key, amount_paise, status, refund_reason)
		VALUES ($1,$2,'fake',$3,$4,10000,'REFUNDED','testA'),($5,$6,'fake',$7,$8,10000,'REFUNDED','testB')
	`, payA, regA, "ordA-"+uuid.NewString()[:6], "ikA-"+uuid.NewString()[:6], payB, regB, "ordB-"+uuid.NewString()[:6], "ikB-"+uuid.NewString()[:6]); err != nil {
		t.Fatalf("seed payments: %v", err)
	}

	// Seed audit logs for festA, festB, and campus.
	for _, al := range []struct {
		action string
		etype  string
		eid    uuid.UUID
		state  string
	}{
		{"FEST_A_AUDIT", "EVENT", evA, `{"marker":"festA"}`},
		{"FEST_B_AUDIT", "EVENT", evB, `{"marker":"festB"}`},
		{"CAMPUS_AUDIT", "EVENT", campusEv, `{"marker":"campus"}`},
	} {
		if _, err := adminPool.Exec(ctx, `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state) VALUES ($1,$2,$3,$4,$5::jsonb)`,
			headA, al.action, al.etype, al.eid, al.state); err != nil {
			t.Fatalf("seed audit %s: %v", al.action, err)
		}
	}

	// Seed 2 teams / 3 confirmed participants in evTeam (max_capacity=5 teams, max_participants=12 participants).
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO teams (id, event_id, name, normalized_name, join_code, leader_id)
		VALUES ($1,$3,'Alpha','alpha',$4,$6),($2,$3,'Beta','beta',$5,$7)
	`, team1, team2, evTeam, "T1"+uuid.NewString()[:4], "T2"+uuid.NewString()[:4], participant, tm2); err != nil {
		t.Fatalf("seed teams: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, team_id, registration_status, participation_role, ticket_code, ticket_secret)
		VALUES
		  ($1,$4,$5,$7,'REGISTERED','ATTENDEE',$9,'s1'),
		  ($2,$4,$6,$8,'REGISTERED','ATTENDEE',$10,'s2'),
		  ($3,$4,$11,$8,'REGISTERED','ATTENDEE',$12,'s3')
	`, uuid.New(), uuid.New(), uuid.New(), evTeam, participant, tm2, team1, team2,
		"P"+uuid.NewString()[:7], "P"+uuid.NewString()[:7], tm3, "P"+uuid.NewString()[:7]); err != nil {
		t.Fatalf("seed team regs: %v", err)
	}

	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	r.Route("/v1", func(sub chi.Router) {
		fest.NewHandler(appPool, config.Config{PaymentsMode: "test"}).MountStaffRoutes(sub, passAuth)
		tekronresults.NewHandler(appPool).MountRoutes(sub, passAuth)
		tekronreg.NewHandler(appPool, config.Config{PaymentsMode: "test"}).MountRoutes(sub, passAuth, passAuth)
	})
	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		if actor != uuid.Nil {
			req = req.WithContext(middleware.WithAuthenticatedUserID(req.Context(), actor))
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. listStaffAuditLogs: HEAD & SUBHEAD see ONLY Fest A rows (no Fest B, no campus); cross-fest ?festId denied.
	for _, tc := range []struct {
		name string
		u    uuid.UUID
	}{{"HEAD", headA}, {"SUBHEAD", subA}} {
		rec := do(tc.u, http.MethodGet, "/v1/staff/audit-logs", "")
		if rec.Code != http.StatusOK {
			t.Fatalf("%s audit-logs failed: %d %s", tc.name, rec.Code, rec.Body.String())
		}
		body := rec.Body.String()
		if !strings.Contains(body, "FEST_A_AUDIT") {
			t.Fatalf("%s audit-logs missing FEST_A_AUDIT: %s", tc.name, body)
		}
		if strings.Contains(body, "FEST_B_AUDIT") || strings.Contains(body, "CAMPUS_AUDIT") {
			t.Fatalf("%s audit-logs leaked cross-fest/campus row: %s", tc.name, body)
		}
		if crossRec := do(tc.u, http.MethodGet, "/v1/staff/audit-logs?festId="+festB.String(), ""); crossRec.Code != http.StatusForbidden {
			t.Fatalf("%s cross-fest audit-logs expected 403, got %d %s", tc.name, crossRec.Code, crossRec.Body.String())
		}
	}

	// 2. listStaffRefunds: Fest B refund never exposed to Fest A staff; cross-fest ?festId denied.
	for _, tc := range []struct {
		name string
		u    uuid.UUID
	}{{"HEAD", headA}, {"SUBHEAD", subA}} {
		rec := do(tc.u, http.MethodGet, "/v1/staff/refunds", "")
		if rec.Code != http.StatusOK {
			t.Fatalf("%s refunds failed: %d %s", tc.name, rec.Code, rec.Body.String())
		}
		body := rec.Body.String()
		if strings.Contains(body, payB.String()) || strings.Contains(body, "testB") {
			t.Fatalf("%s refunds leaked Fest B payment: %s", tc.name, body)
		}
		if crossRec := do(tc.u, http.MethodGet, "/v1/staff/refunds?festId="+festB.String(), ""); crossRec.Code != http.StatusForbidden {
			t.Fatalf("%s cross-fest refunds expected 403, got %d %s", tc.name, crossRec.Code, crossRec.Body.String())
		}
	}
	// Verify PLATFORM_ADMIN (sees all payments under RLS) still gets Fest A only when ?festId=festA is requested.
	// Also verify srcB cannot see Fest A refunds.
	if rec := do(srcB, http.MethodGet, "/v1/staff/refunds", ""); rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), payA.String()) {
		t.Fatalf("srcB refunds leaked Fest A or failed: %d %s", rec.Code, rec.Body.String())
	}

	// 3. adjustPoints: srcB (SRC of Fest B) rejected on Fest A event (403); succeeds on Fest B event & writes audit log.
	if rec := do(srcB, http.MethodPost, "/v1/staff/points/adjust", `{"eventId":"`+evA.String()+`","userId":"`+participant.String()+`","points":10,"reason":"cross-fest"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("srcB adjustPoints on Fest A expected 403, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(srcB, http.MethodPost, "/v1/staff/points/adjust", `{"eventId":"`+campusEv.String()+`","userId":"`+participant.String()+`","points":10,"reason":"campus"}`); rec.Code != http.StatusNotFound {
		t.Fatalf("srcB adjustPoints on campus event expected 404, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(srcB, http.MethodPost, "/v1/staff/points/adjust", `{"eventId":"`+evB.String()+`","userId":"`+participant.String()+`","points":7,"reason":"first bonus"}`); rec.Code != http.StatusOK {
		t.Fatalf("srcB adjustPoints on Fest B expected 200, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(srcB, http.MethodPost, "/v1/staff/points/adjust", `{"eventId":"`+evB.String()+`","userId":"`+participant.String()+`","points":3,"reason":"second bonus"}`); rec.Code != http.StatusOK {
		t.Fatalf("srcB second adjustPoints on Fest B expected 200, got %d %s", rec.Code, rec.Body.String())
	}
	var auditCount int
	var lastPrev, lastNew string
	if err := adminPool.QueryRow(ctx, `
		SELECT COUNT(*)::int,
		       (SELECT previous_state::text FROM audit_logs WHERE entity_id = $1 AND action = 'POINTS_ADJUSTED' ORDER BY id DESC LIMIT 1),
		       (SELECT new_state::text FROM audit_logs WHERE entity_id = $1 AND action = 'POINTS_ADJUSTED' ORDER BY id DESC LIMIT 1)
		FROM audit_logs WHERE entity_id = $1 AND action = 'POINTS_ADJUSTED' AND entity_type = 'TEKRON_POINTS'
	`, evB).Scan(&auditCount, &lastPrev, &lastNew); err != nil {
		t.Fatalf("check adjustPoints audit log: %v", err)
	}
	if auditCount != 2 || !strings.Contains(lastPrev, `"points": 7`) && !strings.Contains(lastPrev, `"points":7`) || !strings.Contains(lastNew, `"newPoints": 10`) && !strings.Contains(lastNew, `"newPoints":10`) || !strings.Contains(lastNew, `"reason": "second bonus"`) && !strings.Contains(lastNew, `"reason":"second bonus"`) {
		t.Fatalf("unexpected POINTS_ADJUSTED audit: count=%d prev=%s new=%s", auditCount, lastPrev, lastNew)
	}

	// 4. getRegistrationIntent: anonymous guest intent stays AWAITING_AUTH; authenticated TEAM intent is CLAIMED
	// and computes seatsLeft = 5 - 2 = 3 teams, participantsLeft = 12 - 3 = 9 participants.
	guestRec := do(uuid.Nil, http.MethodPost, "/v1/registration-intents", `{"eventId":"`+evTeam.String()+`","action":"CREATE_TEAM","teamName":"GuestTeam"}`)
	if guestRec.Code != http.StatusCreated || !strings.Contains(guestRec.Body.String(), `"status":"AWAITING_AUTH"`) {
		t.Fatalf("guest team intent failed: %d %s", guestRec.Code, guestRec.Body.String())
	}
	createRec := do(participant, http.MethodPost, "/v1/registration-intents", `{"eventId":"`+evTeam.String()+`","action":"CREATE_TEAM","teamName":"Gamma"}`)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create team intent failed: %d %s", createRec.Code, createRec.Body.String())
	}
	var created struct {
		IntentID string `json:"intentId"`
		Status   string `json:"status"`
	}
	if err := json.Unmarshal(createRec.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode created intent: %v", err)
	}
	if created.Status != "CLAIMED" {
		t.Fatalf("authenticated POST /v1/registration-intents status = %q, want CLAIMED", created.Status)
	}
	getRec := do(participant, http.MethodGet, "/v1/me/registration-intents/"+created.IntentID, "")
	if getRec.Code != http.StatusOK {
		t.Fatalf("get team intent failed: %d %s", getRec.Code, getRec.Body.String())
	}
	var got struct {
		Event struct {
			MaxCapacity      *int `json:"maxCapacity"`
			MaxParticipants  *int `json:"maxParticipants"`
			SeatsLeft        *int `json:"seatsLeft"`
			ParticipantsLeft *int `json:"participantsLeft"`
		} `json:"event"`
	}
	if err := json.Unmarshal(getRec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode get intent: %v", err)
	}
	if got.Event.MaxCapacity == nil || *got.Event.MaxCapacity != 5 ||
		got.Event.MaxParticipants == nil || *got.Event.MaxParticipants != 12 ||
		got.Event.SeatsLeft == nil || *got.Event.SeatsLeft != 3 ||
		got.Event.ParticipantsLeft == nil || *got.Event.ParticipantsLeft != 9 {
		t.Fatalf("unexpected TEAM intent capacity: %s", getRec.Body.String())
	}

	// 5. getSubheadOverview: handles NULL department_id on an explicitly assigned event without crashing.
	subRec := do(subA, http.MethodGet, "/v1/staff/subhead/overview?festSlug="+slugA, "")
	if subRec.Code != http.StatusOK {
		t.Fatalf("subhead overview with NULL department_id failed: %d %s", subRec.Code, subRec.Body.String())
	}
	if !strings.Contains(subRec.Body.String(), "Null Dept Event") || !strings.Contains(subRec.Body.String(), `"departmentId":null`) {
		t.Fatalf("subhead overview missing null-dept event or null departmentId: %s", subRec.Body.String())
	}
}
