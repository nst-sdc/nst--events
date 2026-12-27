package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/fest"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/payment"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/support"
)

func TestTekron70StaffAuthorizationIntegration(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	appDBCfg := database.DefaultConfig(os.Getenv("DATABASE_URL"), "")
	ctx := context.Background()
	appPool, err := database.NewAppPool(ctx, appDBCfg)
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	festID := uuid.New()
	festSlug := "m7-fest-" + uuid.NewString()[:8]
	deptA, deptB := uuid.New(), uuid.New()
	evA, evB := uuid.New(), uuid.New()
	src2, src1, headA, subA, vol := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	allUsers := []uuid.UUID{src2, src1, headA, subA, vol}

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE entity_id IN ($1,$2) OR actor_id = ANY($3)`, evA, evB, allUsers)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM support_tickets WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_staff WHERE event_id IN ($1,$2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1,$2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	for _, u := range allUsers {
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'M7 User','PARTICIPANT')`,
			u, "sub-m7-"+u.String()[:8], "m7-"+u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,'M7 Fest',NOW(),NOW()+INTERVAL '3 days','Campus','PUBLISHED')`,
		festID, festSlug); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$3,'Dept A','dept-a'), ($2,$3,'Dept B','dept-b')`,
		deptA, deptB, festID); err != nil {
		t.Fatalf("seed depts: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, fest_id, department_id, slug, title, start_time, end_time, registration_start_time, registration_end_time, event_type, state, visibility, fest_visibility, registration_state, registration_type, created_by)
		VALUES ($1,$3,$4,$6,'Event A',NOW()+INTERVAL '1 day',NOW()+INTERVAL '1 day 2 hours',NOW(),NOW()+INTERVAL '12 hours','COMPETITION','PUBLISHED','PUBLIC','PUBLISHED','OPEN','INDIVIDUAL',$8),
		       ($2,$3,$5,$7,'Event B',NOW()+INTERVAL '2 day',NOW()+INTERVAL '2 day 2 hours',NOW(),NOW()+INTERVAL '24 hours','COMPETITION','PUBLISHED','PUBLIC','PUBLISHED','OPEN','INDIVIDUAL',$8)
	`, evA, evB, festID, deptA, deptB, "m7-eva-"+uuid.NewString()[:6], "m7-evb-"+uuid.NewString()[:6], src2); err != nil {
		t.Fatalf("seed events: %v", err)
	}
	seedMember := func(u uuid.UUID, role string, dept *uuid.UUID) {
		if _, err := adminPool.Exec(ctx, `INSERT INTO fest_members (fest_id, email, user_id, fest_role, department_id, active) VALUES ($1,$2,$3,$4,$5,true)`,
			festID, "m7-"+u.String()[:8]+"@example.com", u, role, dept); err != nil {
			t.Fatalf("seed member %s: %v", role, err)
		}
	}
	seedMember(src2, "SRC_2YR", nil)
	seedMember(src1, "SRC_1YR", nil)
	seedMember(headA, "HEAD", &deptA)
	seedMember(subA, "SUBHEAD", &deptA)
	seedMember(vol, "VOLUNTEER", nil)

	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	festH := fest.NewHandler(appPool, config.Config{})
	payH := payment.NewHandler(appPool, config.Config{PaymentsMode: "test"}, payment.FakeGateway{})
	supH := support.NewHandler(appPool)
	r.Route("/v1", func(sub chi.Router) {
		festH.MountStaffRoutes(sub, passAuth)
		payH.MountRoutes(sub, passAuth)
		supH.MountRoutes(sub, passAuth, passAuth)
	})

	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. Hard-blocked event CRUD & staff refund initiation even for SRC_2YR.
	for _, tc := range []struct{ m, p, b string }{
		{http.MethodPost, "/v1/staff/events", `{}`},
		{http.MethodPatch, "/v1/staff/events/" + evA.String(), `{}`},
		{http.MethodPost, "/v1/staff/events/" + evA.String() + "/publish", `{}`},
		{http.MethodPost, "/v1/staff/payments/" + uuid.New().String() + "/refund", `{}`},
	} {
		if rec := do(src2, tc.m, tc.p, tc.b); rec.Code != http.StatusForbidden {
			t.Fatalf("SRC_2YR %s %s expected 403, got %d %s", tc.m, tc.p, rec.Code, rec.Body.String())
		}
	}

	// 2. Staff appointment hierarchy.
	if rec := do(src1, http.MethodPost, "/v1/staff/roster", `{"festId":"`+festID.String()+`","email":"new-src@example.com","festRole":"SRC_1YR"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("SRC_1YR appointing SRC_1YR expected 403, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(src1, http.MethodPost, "/v1/staff/roster", `{"festId":"`+festID.String()+`","email":"new-head@example.com","festRole":"HEAD","departmentId":"`+deptA.String()+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("SRC_1YR appointing HEAD expected 403, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(src1, http.MethodPost, "/v1/staff/roster", `{"festId":"`+festID.String()+`","email":"new-vol@example.com","festRole":"VOLUNTEER"}`); rec.Code != http.StatusOK {
		t.Fatalf("SRC_1YR appointing VOLUNTEER expected 200, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(src2, http.MethodPost, "/v1/staff/roster", `{"festId":"`+festID.String()+`","email":"new-head2@example.com","festRole":"HEAD","departmentId":"`+deptB.String()+`"}`); rec.Code != http.StatusOK {
		t.Fatalf("SRC_2YR appointing HEAD expected 200, got %d %s", rec.Code, rec.Body.String())
	}

	// 3. Timing-only update scoping + client tampering protection + participant & active-staff notifications.
	regNotifyID := uuid.New()
	if _, err := adminPool.Exec(ctx, `INSERT INTO event_registrations (id, event_id, user_id, registration_status, registered_at) VALUES ($1,$2,$3,'REGISTERED',NOW())`,
		regNotifyID, evA, vol); err != nil {
		t.Fatalf("seed notify reg: %v", err)
	}
	// Active assigned staff (subA) -> MUST be notified. Inactive/revoked staff (src1) -> MUST NOT be notified.
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO event_staff (event_id, user_id, added_by, can_checkin, active)
		VALUES ($1, $2, $4, true, true), ($1, $3, $4, true, false)
	`, evA, subA, src1, src2); err != nil {
		t.Fatalf("seed event_staff: %v", err)
	}
	t.Cleanup(func() {
		_, _ = adminPool.Exec(context.Background(), `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%' OR payload::text LIKE '%' || $2 || '%'`, regNotifyID.String(), evA.String())
		_, _ = adminPool.Exec(context.Background(), `DELETE FROM event_registrations WHERE id = $1`, regNotifyID)
	})

	newStart := time.Now().Add(48 * time.Hour).UTC().Format(time.RFC3339)
	newEnd := time.Now().Add(50 * time.Hour).UTC().Format(time.RFC3339)
	timingBody := `{"startTime":"` + newStart + `","endTime":"` + newEnd + `","departmentId":"` + deptA.String() + `","reason":"Hall rescheduled"}`
	if rec := do(headA, http.MethodPatch, "/v1/staff/events/"+evA.String()+"/timings", timingBody); rec.Code != http.StatusOK {
		t.Fatalf("HEAD deptA timings on evA expected 200, got %d %s", rec.Code, rec.Body.String())
	}
	// Retry identical timing change -> must succeed with 0 duplicate notification jobs.
	if rec := do(headA, http.MethodPatch, "/v1/staff/events/"+evA.String()+"/timings", timingBody); rec.Code != http.StatusOK {
		t.Fatalf("HEAD retry identical timings expected 200, got %d %s", rec.Code, rec.Body.String())
	}
	var enqueuedNotify, enqueuedActiveStaff, enqueuedInactiveStaff, auditCount int
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'email.send' AND payload::text LIKE '%SCHEDULE_VENUE_CHANGE%' AND payload::text LIKE '%' || $1 || '%'`, regNotifyID.String()).Scan(&enqueuedNotify)
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'email.send' AND payload::text LIKE '%SCHEDULE_VENUE_CHANGE%' AND payload::text LIKE '%' || $1 || '%' AND payload::text LIKE '%staffUserId%'`, subA.String()).Scan(&enqueuedActiveStaff)
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM jobs WHERE kind = 'email.send' AND payload::text LIKE '%SCHEDULE_VENUE_CHANGE%' AND payload::text LIKE '%' || $1 || '%' AND payload::text LIKE '%staffUserId%'`, src1.String()).Scan(&enqueuedInactiveStaff)
	_ = adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE entity_id = $1 AND action = 'EVENT_TIMINGS_CHANGED'`, evA).Scan(&auditCount)
	if enqueuedNotify != 1 {
		t.Fatalf("expected 1 SCHEDULE_VENUE_CHANGE job for registered participant (no dupes on retry), got %d", enqueuedNotify)
	}
	if enqueuedActiveStaff != 1 {
		t.Fatalf("expected 1 SCHEDULE_VENUE_CHANGE job for active assigned staff, got %d", enqueuedActiveStaff)
	}
	if enqueuedInactiveStaff != 0 {
		t.Fatalf("expected 0 SCHEDULE_VENUE_CHANGE jobs for inactive/revoked staff, got %d", enqueuedInactiveStaff)
	}
	if auditCount < 1 {
		t.Fatalf("expected EVENT_TIMINGS_CHANGED audit log row, got %d", auditCount)
	}
	if rec := do(headA, http.MethodPatch, "/v1/staff/events/"+evB.String()+"/timings", timingBody); rec.Code != http.StatusForbidden {
		t.Fatalf("HEAD deptA timings on evB (tampered deptId) expected 403, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(subA, http.MethodPatch, "/v1/staff/events/"+evA.String()+"/timings", timingBody); rec.Code != http.StatusForbidden {
		t.Fatalf("SUBHEAD timings expected 403, got %d %s", rec.Code, rec.Body.String())
	}

	// 4. Global exceptions: audit logs, refund history, support tickets, CMS.
	for _, tc := range []struct {
		name string
		u    uuid.UUID
		path string
		want int
	}{
		{"HEAD audit global", headA, "/v1/staff/audit-logs", 200},
		{"SUBHEAD audit global", subA, "/v1/staff/audit-logs", 200},
		{"VOLUNTEER audit denied", vol, "/v1/staff/audit-logs", 403},
		{"HEAD refunds global", headA, "/v1/staff/refunds", 200},
		{"SUBHEAD refunds global", subA, "/v1/staff/refunds", 200},
		{"VOLUNTEER refunds denied", vol, "/v1/staff/refunds", 403},
		{"HEAD support global", headA, "/v1/staff/support/tickets?festId=" + festID.String(), 200},
		{"SUBHEAD support global", subA, "/v1/staff/support/tickets?festId=" + festID.String(), 200},
		{"VOLUNTEER support denied", vol, "/v1/staff/support/tickets?festId=" + festID.String(), 403},
		{"HEAD CMS global", headA, "/v1/staff/fests/" + festSlug + "/cms", 200},
		{"SUBHEAD CMS denied", subA, "/v1/staff/fests/" + festSlug + "/cms", 403},
		{"HEAD payments allowed", headA, "/v1/staff/payments", 200},
		{"SUBHEAD payments denied", subA, "/v1/staff/payments", 403},
		{"VOLUNTEER payments denied", vol, "/v1/staff/payments", 403},
		{"SRC_2YR overview allowed", src2, "/v1/staff/src/overview?festSlug=" + festSlug, 200},
		{"SRC_1YR overview allowed", src1, "/v1/staff/src/overview?festSlug=" + festSlug, 200},
		{"HEAD overview denied", headA, "/v1/staff/src/overview?festSlug=" + festSlug, 403},
		{"SUBHEAD overview denied", subA, "/v1/staff/src/overview?festSlug=" + festSlug, 403},
		{"VOLUNTEER overview denied", vol, "/v1/staff/src/overview?festSlug=" + festSlug, 403},
		{"HEAD console allowed", headA, "/v1/staff/head/overview?festSlug=" + festSlug + "&departmentId=" + deptB.String(), 200},
		{"SUBHEAD console denied", subA, "/v1/staff/head/overview?festSlug=" + festSlug, 403},
		{"VOLUNTEER console denied", vol, "/v1/staff/head/overview?festSlug=" + festSlug, 403},
		{"SUBHEAD workbench allowed", subA, "/v1/staff/subhead/overview?festSlug=" + festSlug, 200},
		{"SRC_2YR workbench denied", src2, "/v1/staff/subhead/overview?festSlug=" + festSlug, 403},
		{"HEAD workbench denied", headA, "/v1/staff/subhead/overview?festSlug=" + festSlug, 403},
		{"VOLUNTEER workbench denied", vol, "/v1/staff/subhead/overview?festSlug=" + festSlug, 403},
		{"VOLUNTEER workspace allowed", vol, "/v1/staff/volunteer/overview?festSlug=" + festSlug, 200},
		{"SRC_2YR workspace denied", src2, "/v1/staff/volunteer/overview?festSlug=" + festSlug, 403},
		{"HEAD workspace denied", headA, "/v1/staff/volunteer/overview?festSlug=" + festSlug, 403},
		{"SUBHEAD workspace denied", subA, "/v1/staff/volunteer/overview?festSlug=" + festSlug, 403},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := do(tc.u, http.MethodGet, tc.path, "")
			if rec.Code != tc.want {
				t.Fatalf("%s: got %d, want %d (body=%s)", tc.name, rec.Code, tc.want, rec.Body.String())
			}
		})
	}

	// Department A check-in access must not spill into a kit-only assignment in B.
	if _, err := adminPool.Exec(ctx, `UPDATE fest_members SET can_checkin_dept = true
		WHERE fest_id = $1 AND user_id = $2 AND department_id = $3`, festID, subA, deptA); err != nil {
		t.Fatalf("delegate check-in: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO event_staff (event_id, user_id, added_by, can_swag)
		VALUES ($1, $2, $3, true)`, evB, subA, src2); err != nil {
		t.Fatalf("assign kit distribution: %v", err)
	}
	overview := do(subA, http.MethodGet, "/v1/staff/subhead/overview?festSlug="+festSlug, "")
	var workbench struct {
		Events []struct {
			ID         uuid.UUID `json:"id"`
			CanCheckin bool      `json:"canCheckin"`
			CanSwag    bool      `json:"canSwag"`
		} `json:"events"`
	}
	if err := json.NewDecoder(overview.Body).Decode(&workbench); err != nil {
		t.Fatalf("decode workbench: %v", err)
	}
	if overview.Code != http.StatusOK || len(workbench.Events) != 2 {
		t.Fatalf("workbench returned %d with %d events", overview.Code, len(workbench.Events))
	}
	for _, event := range workbench.Events {
		if event.CanCheckin != (event.ID == evA) || event.CanSwag != (event.ID == evB) {
			t.Fatalf("unexpected gate permissions: %+v", event)
		}
	}

	// 5. Immediate revocation: deactivating SUBHEAD immediately denies audit-logs.
	if _, err := adminPool.Exec(ctx, `UPDATE fest_members SET active = false WHERE fest_id = $1 AND user_id = $2`, festID, subA); err != nil {
		t.Fatalf("deactivate subA: %v", err)
	}
	if rec := do(subA, http.MethodGet, "/v1/staff/audit-logs", ""); rec.Code != http.StatusForbidden {
		t.Fatalf("revoked SUBHEAD audit-logs expected 403, got %d", rec.Code)
	}
}
