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
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/stafftasks"
)

func TestTekron12StaffTasksAuthorizationAndRLS(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	ctx := context.Background()
	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	festID := uuid.New()
	festSlug := "m12-fest-" + uuid.NewString()[:8]
	deptA, deptB := uuid.New(), uuid.New()
	src1, headA, headB, subA, subADel, volA, volB := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	allUsers := []uuid.UUID{src1, headA, headB, subA, subADel, volA, volB}

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM staff_tasks WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	for _, u := range allUsers {
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'M12 User','PARTICIPANT')`,
			u, "sub-m12-"+u.String()[:8], "m12-"+u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,'M12 Fest',NOW(),NOW()+INTERVAL '3 days','Campus','PUBLISHED')`,
		festID, festSlug); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$3,'Dept A','da'), ($2,$3,'Dept B','db')`,
		deptA, deptB, festID); err != nil {
		t.Fatalf("seed depts: %v", err)
	}
	seedM := func(u uuid.UUID, role string, dept *uuid.UUID, canVol bool) {
		if _, err := adminPool.Exec(ctx, `INSERT INTO fest_members (fest_id, email, user_id, fest_role, department_id, can_manage_volunteers, active) VALUES ($1,$2,$3,$4,$5,$6,true)`,
			festID, "m12-"+u.String()[:8]+"@example.com", u, role, dept, canVol); err != nil {
			t.Fatalf("seed member %s: %v", role, err)
		}
	}
	seedM(src1, "SRC_1YR", nil, false)
	seedM(headA, "HEAD", &deptA, false)
	seedM(headB, "HEAD", &deptB, false)
	seedM(subA, "SUBHEAD", &deptA, false)
	seedM(subADel, "SUBHEAD", &deptA, true)
	seedM(volA, "VOLUNTEER", &deptA, false)
	seedM(volB, "VOLUNTEER", &deptB, false)

	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	h := stafftasks.NewHandler(appPool)
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, passAuth) })

	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. HEAD deptA creates task for volA -> 201.
	cRec := do(headA, http.MethodPost, "/v1/staff/tasks", `{"festSlug":"`+festSlug+`","title":"Set up stage banner","priority":"HIGH","assignedTo":"`+volA.String()+`"}`)
	if cRec.Code != http.StatusCreated {
		t.Fatalf("HEAD deptA create task for volA expected 201, got %d %s", cRec.Code, cRec.Body.String())
	}
	var created struct {
		ID      string `json:"id"`
		Version int    `json:"version"`
	}
	_ = json.Unmarshal(cRec.Body.Bytes(), &created)

	// 2. HEAD deptA CANNOT assign to volB (dept B) -> 403.
	if rec := do(headA, http.MethodPost, "/v1/staff/tasks", `{"festSlug":"`+festSlug+`","title":"Cross dept task","assignedTo":"`+volB.String()+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("HEAD deptA cross-dept assign expected 403, got %d %s", rec.Code, rec.Body.String())
	}

	// 3. SUBHEAD without delegation CANNOT create tasks -> 403.
	if rec := do(subA, http.MethodPost, "/v1/staff/tasks", `{"festSlug":"`+festSlug+`","title":"No delegation task","assignedTo":"`+volA.String()+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("SUBHEAD without can_manage_volunteers expected 403, got %d %s", rec.Code, rec.Body.String())
	}

	// 4. SUBHEAD WITH can_manage_volunteers CAN assign volunteer task in own dept -> 201.
	if rec := do(subADel, http.MethodPost, "/v1/staff/tasks", `{"festSlug":"`+festSlug+`","title":"Check mic cables","assignedTo":"`+volA.String()+`"}`); rec.Code != http.StatusCreated {
		t.Fatalf("delegated SUBHEAD create volunteer task expected 201, got %d %s", rec.Code, rec.Body.String())
	}

	// 5. RLS isolation: headB and volB CANNOT see deptA's task -> 404.
	if rec := do(headB, http.MethodGet, "/v1/staff/tasks/"+created.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("HEAD deptB reading deptA task expected 404 via RLS, got %d", rec.Code)
	}
	if rec := do(volB, http.MethodGet, "/v1/staff/tasks/"+created.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("volB reading volA task expected 404 via RLS, got %d", rec.Code)
	}

	// 6. volA CANNOT edit priority/deadline, CANNOT cancel, CAN mark IN_PROGRESS/COMPLETED.
	if rec := do(volA, http.MethodPatch, "/v1/staff/tasks/"+created.ID, `{"priority":"LOW"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("volA editing priority expected 403, got %d", rec.Code)
	}
	if rec := do(volA, http.MethodPost, "/v1/staff/tasks/"+created.ID+"/status", `{"status":"CANCELLED"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("volA cancelling task expected 403, got %d", rec.Code)
	}
	if rec := do(volA, http.MethodPost, "/v1/staff/tasks/"+created.ID+"/status", `{"status":"COMPLETED","note":"Done"}`); rec.Code != http.StatusOK {
		t.Fatalf("volA completing own task expected 200, got %d %s", rec.Code, rec.Body.String())
	}

	// 7. Optimistic concurrency conflict check.
	if rec := do(headA, http.MethodPatch, "/v1/staff/tasks/"+created.ID, `{"title":"Stale update","version":1}`); rec.Code != http.StatusConflict {
		t.Fatalf("stale version update expected 409, got %d %s", rec.Code, rec.Body.String())
	}

	path := "/v1/staff/tasks/" + created.ID
	if rec := do(headA, "PATCH", path, `{"title":"  x  ","version":2}`); rec.Code != 400 {
		t.Errorf("short title returned %d", rec.Code)
	}
	if rec := do(volA, "POST", path+"/status", `{"status":"OPEN","version":1}`); rec.Code != 409 {
		t.Errorf("stale status returned %d", rec.Code)
	}
	results := make(chan int, 8)
	for range cap(results) {
		go func() { results <- do(headA, "PATCH", path, `{"title":"New stage banner","version":2}`).Code }()
	}
	counts := map[int]int{}
	for range cap(results) {
		counts[<-results]++
	}
	if counts[200] != 1 || counts[409] != 7 {
		t.Errorf("task edit responses %v", counts)
	}
	var edits int
	if err := adminPool.QueryRow(ctx, `SELECT count(*) FROM staff_task_activity WHERE task_id=$1 AND action='TASK_UPDATED'`, created.ID).Scan(&edits); err != nil || edits != 1 {
		t.Errorf("task edit audit %d: %v", edits, err)
	}
	// 8. Activity history immutable (UPDATE denied by nst_app grant) and populated.
	var actCount int
	if err := adminPool.QueryRow(ctx, `SELECT COUNT(*) FROM staff_task_activity WHERE task_id = $1`, created.ID).Scan(&actCount); err != nil {
		t.Fatalf("count activity: %v", err)
	}
	if actCount < 2 {
		t.Fatalf("expected >=2 activity rows (created + status changed), got %d", actCount)
	}
	appRawPool := openPoolForEnv(t, "DATABASE_URL", pgx.QueryExecModeExec)
	if _, err := appRawPool.Exec(ctx, `UPDATE staff_task_activity SET note = 'tampered' WHERE task_id = $1`, created.ID); err == nil {
		t.Fatalf("expected nst_app UPDATE on staff_task_activity to be denied")
	}
	if rec := do(src1, http.MethodGet, "/v1/staff/tasks/"+created.ID+"/activity", ""); rec.Code != http.StatusOK {
		t.Fatalf("SRC_1YR reading task activity expected 200, got %d", rec.Code)
	}
}
