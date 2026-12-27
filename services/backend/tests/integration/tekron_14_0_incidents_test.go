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
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/support"
)

func TestTekron14StaffIncidentsEscalationNotificationsAndRLS(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	appRawPool := openPoolForEnv(t, "DATABASE_URL", pgx.QueryExecModeExec)
	ctx := context.Background()
	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	festID := uuid.New()
	festSlug := "m14-fest-" + uuid.NewString()[:8]
	deptA, deptB := uuid.New(), uuid.New()
	evA, evB := uuid.New(), uuid.New()
	src1, headA, headB, subA, volA, volB := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	allUsers := []uuid.UUID{src1, headA, headB, subA, volA, volB}

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%'`, festID.String())
		_, _ = adminPool.Exec(cCtx, `DELETE FROM staff_incidents WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_staff WHERE event_id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1, $2)`, evA, evB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	for _, u := range allUsers {
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'M14 User','PARTICIPANT')`,
			u, "sub-m14-"+u.String()[:8], "m14-"+u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,'M14 Fest',NOW(),NOW()+INTERVAL '3 days','Campus','PUBLISHED')`,
		festID, festSlug); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$3,'Dept A','da'), ($2,$3,'Dept B','db')`,
		deptA, deptB, festID); err != nil {
		t.Fatalf("seed depts: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, title, slug, start_time, end_time, event_type, state, visibility, fest_id, department_id, created_by, updated_at)
		VALUES
		  ($1, 'Event A', $3, NOW(), NOW()+INTERVAL '2 hours', 'WORKSHOP', 'PUBLISHED', 'PUBLIC', $5, $6, $8, NOW()),
		  ($2, 'Event B', $4, NOW(), NOW()+INTERVAL '2 hours', 'WORKSHOP', 'PUBLISHED', 'PUBLIC', $5, $7, $8, NOW())
	`, evA, evB, "m14-eva-"+uuid.NewString()[:6], "m14-evb-"+uuid.NewString()[:6], festID, deptA, deptB, src1); err != nil {
		t.Fatalf("seed events: %v", err)
	}
	seedM := func(u uuid.UUID, role string, dept *uuid.UUID) {
		if _, err := adminPool.Exec(ctx, `INSERT INTO fest_members (fest_id, email, user_id, fest_role, department_id, active) VALUES ($1,$2,$3,$4,$5,true)`,
			festID, "m14-"+u.String()[:8]+"@example.com", u, role, dept); err != nil {
			t.Fatalf("seed member %s: %v", role, err)
		}
	}
	seedM(src1, "SRC_1YR", nil)
	seedM(headA, "HEAD", &deptA)
	seedM(headB, "HEAD", &deptB)
	seedM(subA, "SUBHEAD", &deptA)
	seedM(volA, "VOLUNTEER", &deptA)
	seedM(volB, "VOLUNTEER", &deptB)
	if _, err := adminPool.Exec(ctx, `INSERT INTO event_staff (event_id, user_id, can_checkin, active, added_by) VALUES ($1, $2, true, true, $3)`, evA, volA, headA); err != nil {
		t.Fatalf("seed event_staff: %v", err)
	}

	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	h := staffincidents.NewHandler(appPool)
	r.Route("/v1", func(sub chi.Router) {
		h.MountRoutes(sub, passAuth)
		support.NewHandler(appPool).MountRoutes(sub, passAuth, passAuth)
	})

	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	t.Run("support identifiers and assignment", func(t *testing.T) {
		defer func() {
			if _, err := adminPool.Exec(ctx, "DELETE FROM support_tickets WHERE fest_id=$1", festID); err != nil {
				t.Error(err)
			}
		}()
		create := func(event string) *httptest.ResponseRecorder {
			return do(volA, http.MethodPost, "/v1/support/tickets", `{"festSlug":"`+festSlug+`","eventId":"`+event+`","email":"ticket@example.org","body":"Need venue info","category":"QUERY","subject":"Location"}`)
		}
		for _, invalid := range []string{"bad-id", uuid.NewString()} {
			if rec := create(invalid); rec.Code != 400 {
				t.Fatalf("invalid event: %d %s", rec.Code, rec.Body.String())
			}
		}
		rec := create(evA.String())
		var ticket struct {
			ID      string
			Receipt string `json:"access_token"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &ticket); err != nil || rec.Code != 201 || ticket.ID == "" {
			t.Fatalf("support create: %v %d %s", err, rec.Code, rec.Body.String())
		}
		if len(ticket.Receipt) != 32 {
			t.Fatal("missing receipt")
		}
		lookup := httptest.NewRequestWithContext(ctx, http.MethodGet, "/v1/support/tickets/"+ticket.Receipt, nil)
		result := httptest.NewRecorder()
		r.ServeHTTP(result, lookup)
		if result.Code != 200 || !bytes.Contains(result.Body.Bytes(), []byte(ticket.ID)) {
			t.Fatalf("ticket receipt lookup failed: %d", result.Code)
		}
		for _, tc := range []struct {
			actor string
			code  int
		}{{"invalid", 400}, {uuid.NewString(), 400}, {headA.String(), 200}, {"", 200}} {
			rec := do(src1, http.MethodPatch, "/v1/staff/support/tickets/"+ticket.ID, `{"assignedTo":"`+tc.actor+`"}`)
			if rec.Code != tc.code {
				t.Fatalf("assignment: %d %s", rec.Code, rec.Body.String())
			}
			var actual *uuid.UUID
			if err := adminPool.QueryRow(ctx, "SELECT assigned_to FROM support_tickets WHERE id=$1", ticket.ID).Scan(&actual); err != nil {
				t.Fatal(err)
			}
			if tc.actor == headA.String() {
				if actual == nil || *actual != headA {
					t.Fatal("assignment not persisted")
				}
			} else if actual != nil {
				t.Fatal("unexpected assignment")
			}
		}
	})

	// 1. Volunteer CANNOT report for unassigned event -> 403.
	if rec := do(volA, http.MethodPost, "/v1/staff/incidents", `{"festSlug":"`+festSlug+`","title":"Wrong Event Issue","category":"SAFETY","severity":"LOW","departmentId":"`+deptB.String()+`","eventId":"`+evB.String()+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("volA unassigned event report expected 403, got %d %s", rec.Code, rec.Body.String())
	}

	// 2. Volunteer CAN report CRITICAL incident for assigned event -> 201 + auto-escalated to SRC + 1 job enqueued.
	cRec := do(volA, http.MethodPost, "/v1/staff/incidents", `{"festSlug":"`+festSlug+`","title":"Power outage at Hall A","category":"SAFETY","severity":"CRITICAL","departmentId":"`+deptA.String()+`","eventId":"`+evA.String()+`","location":"Hall A Main Panel"}`)
	if cRec.Code != http.StatusCreated {
		t.Fatalf("volA assigned CRITICAL report expected 201, got %d %s", cRec.Code, cRec.Body.String())
	}
	var created struct {
		ID              string  `json:"id"`
		EscalatedToRole *string `json:"escalatedToRole"`
		CriticalQueued  int     `json:"criticalNotificationsQueued"`
		Version         int     `json:"version"`
	}
	_ = json.Unmarshal(cRec.Body.Bytes(), &created)

	if rec := do(headA, http.MethodPost, "/v1/staff/incidents/"+created.ID+"/assign", `{"assignedTo":"`+headA.String()+`","version":99}`); rec.Code != http.StatusConflict || !bytes.Contains(rec.Body.Bytes(), []byte("VERSION_CONFLICT")) {
		t.Fatalf("expected a stale incident assignment to conflict, got %d %s", rec.Code, rec.Body.String())
	}
	if created.EscalatedToRole == nil || *created.EscalatedToRole != "SRC" {
		t.Fatalf("expected CRITICAL escalation to SRC, got %v", created.EscalatedToRole)
	}
	if created.CriticalQueued != 1 {
		t.Fatalf("expected 1 critical notification job for SRC_1YR, got %d", created.CriticalQueued)
	}

	// 3. Cross-dept RLS isolation: headB and volB get 404.
	if rec := do(headB, http.MethodGet, "/v1/staff/incidents/"+created.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("headB reading deptA incident expected 404 via RLS, got %d", rec.Code)
	}
	if rec := do(volB, http.MethodGet, "/v1/staff/incidents/"+created.ID, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("volB reading volA incident expected 404 via RLS, got %d", rec.Code)
	}

	// 4. Volunteer CANNOT resolve or assign -> 403.
	if rec := do(volA, http.MethodPatch, "/v1/staff/incidents/"+created.ID, `{"status":"RESOLVED"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("volA resolving incident expected 403, got %d", rec.Code)
	}
	if rec := do(volA, http.MethodPost, "/v1/staff/incidents/"+created.ID+"/assign", `{"assignedTo":"`+headA.String()+`"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("volA assigning incident expected 403, got %d", rec.Code)
	}

	// 5. Manager acknowledge + duplicate critical notification prevention.
	uRec := do(headA, http.MethodPatch, "/v1/staff/incidents/"+created.ID, `{"status":"ACKNOWLEDGED","version":1}`)
	if uRec.Code != http.StatusOK {
		t.Fatalf("headA acknowledge expected 200, got %d %s", uRec.Code, uRec.Body.String())
	}
	var updated struct {
		CriticalQueued int `json:"criticalNotificationsQueued"`
	}
	_ = json.Unmarshal(uRec.Body.Bytes(), &updated)
	if updated.CriticalQueued != 0 {
		t.Fatalf("expected 0 duplicate critical notifications on subsequent update, got %d", updated.CriticalQueued)
	}

	// 6. HIGH incident escalates to SUPERVISOR.
	hRec := do(subA, http.MethodPost, "/v1/staff/incidents", `{"festSlug":"`+festSlug+`","title":"Crowd bottleneck at gate","category":"CROWD","severity":"HIGH","departmentId":"`+deptA.String()+`"}`)
	if hRec.Code != http.StatusCreated {
		t.Fatalf("subA HIGH report expected 201, got %d %s", hRec.Code, hRec.Body.String())
	}
	var highCreated struct {
		EscalatedToRole *string `json:"escalatedToRole"`
	}
	_ = json.Unmarshal(hRec.Body.Bytes(), &highCreated)
	if highCreated.EscalatedToRole == nil || *highCreated.EscalatedToRole != "SUPERVISOR" {
		t.Fatalf("expected HIGH escalation to SUPERVISOR, got %v", highCreated.EscalatedToRole)
	}

	// 7. Append-only immutability enforced at PostgreSQL GRANT level for nst_app.
	if _, err := appRawPool.Exec(ctx, `UPDATE staff_incident_activity SET note = 'tampered' WHERE incident_id = $1`, created.ID); err == nil {
		t.Fatalf("expected nst_app UPDATE on staff_incident_activity to be denied")
	}
	if _, err := appRawPool.Exec(ctx, `DELETE FROM staff_incidents WHERE id = $1`, created.ID); err == nil {
		t.Fatalf("expected nst_app DELETE on staff_incidents to be denied")
	}
}
