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
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/staffincidents"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/staffshifts"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/stafftasks"
)

// TestTekron15FullFestSimulation simulates operational flows and failure cases
// across Tekron 3.0's three-day window (Jan 29–31, 2027) using real nst_app RLS.
func TestTekron15FullFestSimulation(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	appRawPool := openPoolForEnv(t, "DATABASE_URL", pgx.QueryExecModeExec)
	ctx := context.Background()
	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	festID := uuid.New()
	festSlug := "m15-sim-" + uuid.NewString()[:8]
	deptOps, deptTech := uuid.New(), uuid.New()
	evDay1 := uuid.New()
	src2, headOps, headTech, subOps, vol1 := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	allUsers := []uuid.UUID{src2, headOps, headTech, subOps, vol1}

	day1Start := time.Date(2027, 1, 29, 4, 0, 0, 0, time.UTC)
	day1End := time.Date(2027, 1, 29, 8, 0, 0, 0, time.UTC)
	day3End := time.Date(2027, 1, 31, 16, 0, 0, 0, time.UTC)

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%'`, festID.String())
		_, _ = adminPool.Exec(cCtx, `DELETE FROM staff_incidents WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM staff_shifts WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM staff_tasks WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_staff WHERE event_id = $1`, evDay1)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, evDay1)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	for _, u := range allUsers {
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'Sim User','PARTICIPANT')`,
			u, "sub-m15-"+u.String()[:8], "m15-"+u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,'Tekron Sim', $3, $4, 'ADYPU Campus','PUBLISHED')`,
		festID, festSlug, day1Start, day3End); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$3,'Ops','ops'), ($2,$3,'Tech','tech')`,
		deptOps, deptTech, festID); err != nil {
		t.Fatalf("seed depts: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, title, slug, start_time, end_time, event_type, state, visibility, fest_id, department_id, created_by, updated_at)
		VALUES ($1,'Day 1 Opening Hackathon',$2,$3,$4,'HACKATHON','PUBLISHED','PUBLIC',$5,$6,$7,NOW())
	`, evDay1, "m15-d1-"+uuid.NewString()[:6], day1Start, day1End, festID, deptOps, src2); err != nil {
		t.Fatalf("seed event: %v", err)
	}
	seedM := func(u uuid.UUID, role string, dept *uuid.UUID, canVol bool) {
		if _, err := adminPool.Exec(ctx, `INSERT INTO fest_members (fest_id, email, user_id, fest_role, department_id, can_manage_volunteers, active) VALUES ($1,$2,$3,$4,$5,$6,true)`,
			festID, "m15-"+u.String()[:8]+"@example.com", u, role, dept, canVol); err != nil {
			t.Fatalf("seed member %s: %v", role, err)
		}
	}
	seedM(src2, "SRC_2YR", nil, false)
	seedM(headOps, "HEAD", &deptOps, false)
	seedM(headTech, "HEAD", &deptTech, false)
	seedM(subOps, "SUBHEAD", &deptOps, true)
	seedM(vol1, "VOLUNTEER", &deptOps, false)
	if _, err := adminPool.Exec(ctx, `INSERT INTO event_staff (event_id, user_id, can_checkin, active, added_by) VALUES ($1,$2,true,true,$3)`, evDay1, vol1, headOps); err != nil {
		t.Fatalf("seed event_staff: %v", err)
	}

	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	r.Route("/v1", func(sub chi.Router) {
		stafftasks.NewHandler(appPool).MountRoutes(sub, passAuth)
		staffshifts.NewHandler(appPool).MountRoutes(sub, passAuth)
		staffincidents.NewHandler(appPool).MountRoutes(sub, passAuth)
	})
	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// Pre-fest: delegated SUBHEAD creates task + shift for vol1.
	tRec := do(subOps, http.MethodPost, "/v1/staff/tasks", `{"festSlug":"`+festSlug+`","title":"Stage banners","priority":"HIGH","assignedTo":"`+vol1.String()+`"}`)
	if tRec.Code != http.StatusCreated {
		t.Fatalf("pre-fest task create expected 201, got %d %s", tRec.Code, tRec.Body.String())
	}
	var taskOut struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(tRec.Body.Bytes(), &taskOut)

	sRec := do(subOps, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"Gate 1 Day 1","departmentId":"`+deptOps.String()+`","assignedTo":"`+vol1.String()+`","eventId":"`+evDay1.String()+`","startsAt":"`+day1Start.Format(time.RFC3339)+`","endsAt":"`+day1End.Format(time.RFC3339)+`"}`)
	if sRec.Code != http.StatusCreated {
		t.Fatalf("pre-fest shift create expected 201, got %d %s", sRec.Code, sRec.Body.String())
	}
	var shiftOut struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(sRec.Body.Bytes(), &shiftOut)

	// Day 1: Task BLOCKED -> COMPLETED, stale version rejected.
	if rec := do(vol1, http.MethodPost, "/v1/staff/tasks/"+taskOut.ID+"/status", `{"status":"BLOCKED","note":"Waiting for zip ties"}`); rec.Code != http.StatusOK {
		t.Fatalf("task blocked expected 200, got %d", rec.Code)
	}
	if rec := do(vol1, http.MethodPost, "/v1/staff/tasks/"+taskOut.ID+"/status", `{"status":"COMPLETED","note":"Mounted"}`); rec.Code != http.StatusOK {
		t.Fatalf("task complete expected 200, got %d", rec.Code)
	}
	if rec := do(headOps, http.MethodPatch, "/v1/staff/tasks/"+taskOut.ID, `{"title":"Stale","version":1}`); rec.Code != http.StatusConflict {
		t.Fatalf("stale task update expected 409, got %d", rec.Code)
	}

	// Day 1: Shift overlap blocked, SRC_2YR override audited, duplicate check-in/out rejected.
	if rec := do(headOps, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"Overlap","departmentId":"`+deptOps.String()+`","assignedTo":"`+vol1.String()+`","startsAt":"`+day1Start.Add(time.Hour).Format(time.RFC3339)+`","endsAt":"`+day1End.Add(time.Hour).Format(time.RFC3339)+`"}`); rec.Code != http.StatusConflict {
		t.Fatalf("shift overlap expected 409, got %d", rec.Code)
	}
	if rec := do(src2, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"Backup","departmentId":"`+deptOps.String()+`","assignedTo":"`+vol1.String()+`","startsAt":"`+day1Start.Add(time.Hour).Format(time.RFC3339)+`","endsAt":"`+day1End.Add(time.Hour).Format(time.RFC3339)+`","overrideOverlap":true,"overrideReason":"Keynote surge"}`); rec.Code != http.StatusCreated {
		t.Fatalf("SRC_2YR overlap override expected 201, got %d", rec.Code)
	}
	if rec := do(headOps, http.MethodPost, "/v1/staff/shifts/"+shiftOut.ID+"/attendance", `{"action":"CHECK_IN"}`); rec.Code != http.StatusOK {
		t.Fatalf("shift check-in expected 200, got %d", rec.Code)
	}
	if rec := do(headOps, http.MethodPost, "/v1/staff/shifts/"+shiftOut.ID+"/attendance", `{"action":"CHECK_IN"}`); rec.Code != http.StatusConflict {
		t.Fatalf("dup check-in expected 409, got %d", rec.Code)
	}
	if rec := do(headOps, http.MethodPost, "/v1/staff/shifts/"+shiftOut.ID+"/attendance", `{"action":"CHECK_OUT"}`); rec.Code != http.StatusOK {
		t.Fatalf("shift check-out expected 200, got %d", rec.Code)
	}
	if rec := do(headOps, http.MethodPost, "/v1/staff/shifts/"+shiftOut.ID+"/attendance", `{"action":"CHECK_OUT"}`); rec.Code != http.StatusConflict {
		t.Fatalf("dup check-out expected 409, got %d", rec.Code)
	}

	// Day 2: CRITICAL incident by vol1 -> escalated + exactly 1 alert job, 0 duplicates on update.
	iRec := do(vol1, http.MethodPost, "/v1/staff/incidents", `{"festSlug":"`+festSlug+`","title":"Stage breaker trip","category":"SAFETY","severity":"CRITICAL","departmentId":"`+deptOps.String()+`","eventId":"`+evDay1.String()+`"}`)
	if iRec.Code != http.StatusCreated {
		t.Fatalf("vol1 CRITICAL incident expected 201, got %d %s", iRec.Code, iRec.Body.String())
	}
	var incOut struct {
		ID             string `json:"id"`
		CriticalQueued int    `json:"criticalNotificationsQueued"`
	}
	_ = json.Unmarshal(iRec.Body.Bytes(), &incOut)
	if incOut.CriticalQueued != 1 {
		t.Fatalf("expected 1 SRC critical alert job, got %d", incOut.CriticalQueued)
	}
	uRec := do(headOps, http.MethodPatch, "/v1/staff/incidents/"+incOut.ID, `{"status":"RESOLVED","resolutionNotes":"Breaker reset","version":1}`)
	if uRec.Code != http.StatusOK {
		t.Fatalf("resolve incident expected 200, got %d", uRec.Code)
	}
	var updOut struct {
		CriticalQueued int `json:"criticalNotificationsQueued"`
	}
	_ = json.Unmarshal(uRec.Body.Bytes(), &updOut)
	if updOut.CriticalQueued != 0 {
		t.Fatalf("expected 0 duplicate critical alerts, got %d", updOut.CriticalQueued)
	}

	// Cross-department isolation across all three systems.
	if rec := do(headTech, http.MethodGet, "/v1/staff/tasks/"+taskOut.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("headTech reading ops task expected 404, got %d", rec.Code)
	}
	if rec := do(headTech, http.MethodGet, "/v1/staff/shifts/"+shiftOut.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("headTech reading ops shift expected 404, got %d", rec.Code)
	}
	if rec := do(headTech, http.MethodGet, "/v1/staff/incidents/"+incOut.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("headTech reading ops incident expected 404, got %d", rec.Code)
	}

	// Mid-event revocation: deactivate vol1's event assignment -> immediate 403 on incident report.
	if _, err := adminPool.Exec(ctx, `UPDATE event_staff SET active = false WHERE event_id = $1 AND user_id = $2`, evDay1, vol1); err != nil {
		t.Fatalf("revoke event_staff: %v", err)
	}
	if rec := do(vol1, http.MethodPost, "/v1/staff/incidents", `{"festSlug":"`+festSlug+`","title":"After revoke","category":"OTHER","severity":"LOW","departmentId":"`+deptOps.String()+`","eventId":"`+evDay1.String()+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("revoked volunteer reporting incident expected 403, got %d", rec.Code)
	}

	// Delegation removal: revoke SUBHEAD can_manage_volunteers -> immediate 403 on task & shift creation.
	if _, err := adminPool.Exec(ctx, `UPDATE fest_members SET can_manage_volunteers = false WHERE fest_id = $1 AND user_id = $2`, festID, subOps); err != nil {
		t.Fatalf("revoke subhead delegation: %v", err)
	}
	if rec := do(subOps, http.MethodPost, "/v1/staff/tasks", `{"festSlug":"`+festSlug+`","title":"Should fail","assignedTo":"`+vol1.String()+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("revoked SUBHEAD task create expected 403, got %d", rec.Code)
	}
	if rec := do(subOps, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"Should fail","departmentId":"`+deptOps.String()+`","assignedTo":"`+vol1.String()+`","startsAt":"`+day1End.Add(2*time.Hour).Format(time.RFC3339)+`","endsAt":"`+day1End.Add(4*time.Hour).Format(time.RFC3339)+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("revoked SUBHEAD shift create expected 403, got %d", rec.Code)
	}

	// Day 3 final audit immutability checks under nst_app.
	denied := []string{
		`DELETE FROM staff_tasks WHERE fest_id = $1`,
		`DELETE FROM staff_shifts WHERE fest_id = $1`,
		`DELETE FROM staff_shift_attendance WHERE fest_id = $1`,
		`DELETE FROM staff_incidents WHERE fest_id = $1`,
		`UPDATE staff_task_activity SET note = 'x' WHERE task_id IN (SELECT id FROM staff_tasks WHERE fest_id = $1)`,
		`UPDATE staff_shift_audit SET note = 'x' WHERE shift_id IN (SELECT id FROM staff_shifts WHERE fest_id = $1)`,
		`UPDATE staff_incident_activity SET note = 'x' WHERE incident_id IN (SELECT id FROM staff_incidents WHERE fest_id = $1)`,
	}
	for _, stmt := range denied {
		if _, err := appRawPool.Exec(ctx, stmt, festID); err == nil {
			t.Fatalf("expected nst_app to be denied: %s", stmt)
		}
	}
}
