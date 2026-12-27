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
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/staffshifts"
)

func TestTekron13StaffShiftsAuthorizationAttendanceAndRLS(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	appRawPool := openPoolForEnv(t, "DATABASE_URL", pgx.QueryExecModeExec)
	ctx := context.Background()
	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	festID := uuid.New()
	festSlug := "m13-fest-" + uuid.NewString()[:8]
	deptA, deptB := uuid.New(), uuid.New()
	src1, headA, headB, subA, subADel, volA, volA2, volB := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	allUsers := []uuid.UUID{src1, headA, headB, subA, subADel, volA, volA2, volB}

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM staff_shifts WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	for _, u := range allUsers {
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'M13 User','PARTICIPANT')`,
			u, "sub-m13-"+u.String()[:8], "m13-"+u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,'M13 Fest',NOW(),NOW()+INTERVAL '3 days','Campus','PUBLISHED')`,
		festID, festSlug); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$3,'Dept A','da'), ($2,$3,'Dept B','db')`,
		deptA, deptB, festID); err != nil {
		t.Fatalf("seed depts: %v", err)
	}
	seedM := func(u uuid.UUID, role string, dept *uuid.UUID, canVol bool) {
		if _, err := adminPool.Exec(ctx, `INSERT INTO fest_members (fest_id, email, user_id, fest_role, department_id, can_manage_volunteers, active) VALUES ($1,$2,$3,$4,$5,$6,true)`,
			festID, "m13-"+u.String()[:8]+"@example.com", u, role, dept, canVol); err != nil {
			t.Fatalf("seed member %s: %v", role, err)
		}
	}
	seedM(src1, "SRC_1YR", nil, false)
	seedM(headA, "HEAD", &deptA, false)
	seedM(headB, "HEAD", &deptB, false)
	seedM(subA, "SUBHEAD", &deptA, false)
	seedM(subADel, "SUBHEAD", &deptA, true)
	seedM(volA, "VOLUNTEER", &deptA, false)
	seedM(volA2, "VOLUNTEER", &deptA, false)
	seedM(volB, "VOLUNTEER", &deptB, false)

	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	h := staffshifts.NewHandler(appPool)
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, passAuth) })

	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	tStart := time.Now().UTC().Add(1 * time.Hour).Format(time.RFC3339)
	tEnd := time.Now().UTC().Add(3 * time.Hour).Format(time.RFC3339)
	tMidStart := time.Now().UTC().Add(2 * time.Hour).Format(time.RFC3339)
	tMidEnd := time.Now().UTC().Add(4 * time.Hour).Format(time.RFC3339)

	// 1. HEAD deptA creates shift for volA -> 201.
	cRec := do(headA, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"Main Gate Check","departmentId":"`+deptA.String()+`","assignedTo":"`+volA.String()+`","venue":"Gate 1","startsAt":"`+tStart+`","endsAt":"`+tEnd+`"}`)
	if cRec.Code != http.StatusCreated {
		t.Fatalf("HEAD deptA create shift expected 201, got %d %s", cRec.Code, cRec.Body.String())
	}
	var created struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(cRec.Body.Bytes(), &created)

	if rec := do(headA, http.MethodPost, "/v1/staff/shifts/"+created.ID+"/assign", `{"assignedTo":"`+volA2.String()+`","version":99}`); rec.Code != http.StatusConflict || !bytes.Contains(rec.Body.Bytes(), []byte("VERSION_CONFLICT")) {
		t.Fatalf("expected a stale shift assignment to conflict, got %d %s", rec.Code, rec.Body.String())
	}

	// 2. Overlapping shift for volA rejected -> 409.
	if rec := do(headA, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"Overlap Attempt","departmentId":"`+deptA.String()+`","assignedTo":"`+volA.String()+`","startsAt":"`+tMidStart+`","endsAt":"`+tMidEnd+`"}`); rec.Code != http.StatusConflict {
		t.Fatalf("overlapping shift expected 409, got %d %s", rec.Code, rec.Body.String())
	}

	// 3. SRC_1YR CAN override overlap with reason -> 201.
	if rec := do(src1, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"Emergency Backup","departmentId":"`+deptA.String()+`","assignedTo":"`+volA.String()+`","startsAt":"`+tMidStart+`","endsAt":"`+tMidEnd+`","overrideOverlap":true,"overrideReason":"Short staffed"}`); rec.Code != http.StatusCreated {
		t.Fatalf("SRC override overlap expected 201, got %d %s", rec.Code, rec.Body.String())
	}

	// 4. Cross-dept assignment denied -> 403.
	if rec := do(headA, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"Cross Dept","departmentId":"`+deptA.String()+`","assignedTo":"`+volB.String()+`","startsAt":"`+tStart+`","endsAt":"`+tEnd+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("cross-dept shift assignment expected 403, got %d", rec.Code)
	}

	// 5. SUBHEAD without delegation denied; with delegation allowed for VOLUNTEER.
	if rec := do(subA, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"No Del Shift","departmentId":"`+deptA.String()+`","assignedTo":"`+volA2.String()+`","startsAt":"`+tStart+`","endsAt":"`+tEnd+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("SUBHEAD without delegation expected 403, got %d", rec.Code)
	}
	if rec := do(subADel, http.MethodPost, "/v1/staff/shifts", `{"festSlug":"`+festSlug+`","title":"Delegated Shift","departmentId":"`+deptA.String()+`","assignedTo":"`+volA2.String()+`","startsAt":"`+tStart+`","endsAt":"`+tEnd+`"}`); rec.Code != http.StatusCreated {
		t.Fatalf("delegated SUBHEAD create shift expected 201, got %d %s", rec.Code, rec.Body.String())
	}

	// 6. Volunteer privacy & RLS isolation.
	if rec := do(volB, http.MethodGet, "/v1/staff/shifts/"+created.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("volB reading volA shift expected 404 via RLS, got %d", rec.Code)
	}
	if rec := do(headB, http.MethodGet, "/v1/staff/shifts/"+created.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("headB reading deptA shift expected 404 via RLS, got %d", rec.Code)
	}
	if rec := do(volA, http.MethodPost, "/v1/staff/shifts/"+created.ID+"/attendance", `{"action":"CHECK_IN"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("volunteer altering own attendance expected 403, got %d", rec.Code)
	}

	path := "/v1/staff/shifts/" + created.ID + "/attendance"
	if rec := do(headA, "POST", path, `{"action":"CHECK_IN","staffUserId":"`+volB.String()+`"}`); rec.Code != 403 {
		t.Errorf("other assignee returned %d", rec.Code)
	}
	if rec := do(headA, "POST", path, `{"action":"CHECK_IN","staffUserId":"bad"}`); rec.Code != 400 {
		t.Errorf("bad staff id returned %d", rec.Code)
	}
	// 7. Attendance rules: no checkout before checkin, checkin ok, dup checkin 409, checkout ok, dup checkout 409, correction ok.
	if rec := do(headA, http.MethodPost, "/v1/staff/shifts/"+created.ID+"/attendance", `{"action":"CHECK_OUT"}`); rec.Code != http.StatusConflict {
		t.Fatalf("checkout before checkin expected 409, got %d", rec.Code)
	}
	results := make(chan int, 8)
	for range cap(results) {
		go func() { results <- do(headA, "POST", path, `{"action":"CHECK_IN"}`).Code }()
	}
	counts := map[int]int{}
	for range cap(results) {
		counts[<-results]++
	}
	if counts[200] != 1 || counts[409] != 7 {
		t.Fatalf("attendance responses %v", counts)
	}
	if rec := do(headA, http.MethodPost, "/v1/staff/shifts/"+created.ID+"/attendance", `{"action":"CHECK_IN"}`); rec.Code != http.StatusConflict {
		t.Fatalf("duplicate check-in expected 409, got %d", rec.Code)
	}
	if rec := do(headA, http.MethodPost, "/v1/staff/shifts/"+created.ID+"/attendance", `{"action":"CHECK_OUT"}`); rec.Code != http.StatusOK {
		t.Fatalf("check-out expected 200, got %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(headA, http.MethodPost, "/v1/staff/shifts/"+created.ID+"/attendance", `{"action":"CHECK_OUT"}`); rec.Code != http.StatusConflict {
		t.Fatalf("duplicate check-out expected 409, got %d", rec.Code)
	}
	if rec := do(headA, http.MethodPost, "/v1/staff/shifts/"+created.ID+"/attendance", `{"action":"CORRECT","status":"LATE","notes":"Arrived 20m late"}`); rec.Code != http.StatusOK {
		t.Fatalf("attendance correction expected 200, got %d %s", rec.Code, rec.Body.String())
	}

	// 8. Reassignment preserves previous attendance history.
	if rec := do(headA, http.MethodPost, "/v1/staff/shifts/"+created.ID+"/assign", `{"assignedTo":"`+volA2.String()+`","note":"Shift handoff"}`); rec.Code != http.StatusConflict {
		// volA2 already has an overlapping shift in deptA -> expected 409!
		t.Fatalf("reassign to overlapping volA2 expected 409, got %d", rec.Code)
	}
	var attCount int
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM staff_shift_attendance WHERE shift_id = $1`, created.ID).Scan(&attCount); err != nil || attCount != 1 {
		t.Fatalf("expected 1 preserved attendance row, got %d (err=%v)", attCount, err)
	}

	// 9. Audit immutability enforced at PostgreSQL GRANT level for nst_app.
	if _, err := appRawPool.Exec(ctx, `UPDATE staff_shift_audit SET note = 'tampered' WHERE shift_id = $1`, created.ID); err == nil {
		t.Fatalf("expected nst_app UPDATE on staff_shift_audit to be denied")
	}
	if _, err := appRawPool.Exec(ctx, `DELETE FROM staff_shifts WHERE id = $1`, created.ID); err == nil {
		t.Fatalf("expected nst_app DELETE on staff_shifts to be denied")
	}
}
