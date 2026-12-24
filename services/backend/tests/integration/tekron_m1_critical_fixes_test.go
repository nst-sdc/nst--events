package integration

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/checkin"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/mailer"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/tekronresults"
	"github.com/nst-sdc/nst--events/services/backend/internal/worker"
)

func TestTekronM1CriticalBugFixes(t *testing.T) {
	adminPool := openTekronFixturePool(t)
	ctx := context.Background()
	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()
	workerPool := openPoolForEnv(t, "WORKER_DATABASE_URL", pgx.QueryExecModeExec)

	festID := uuid.New()
	deptID := uuid.New()
	eventID := uuid.New()
	incidentID := uuid.New()
	src1, src2, participant := uuid.New(), uuid.New(), uuid.New()
	allUsers := []uuid.UUID{src1, src2, participant}

	t.Cleanup(func() {
		cCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM email_deliveries WHERE event_id = $1 OR recipient_email LIKE 'm1-fix-%'`, eventID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM jobs WHERE payload::text LIKE '%' || $1 || '%' OR payload::text LIKE '%' || $2 || '%'`, eventID.String(), incidentID.String())
		_, _ = adminPool.Exec(cCtx, `DELETE FROM points_ledger WHERE event_id = $1`, eventID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM staff_incidents WHERE id = $1`, incidentID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, eventID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fest_members WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM departments WHERE fest_id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id = ANY($1)`, allUsers)
	})

	for _, u := range allUsers {
		email := "m1-fix-" + u.String()[:8] + "@example.com"
		if _, err := adminPool.Exec(ctx, `INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1,$2,$3,'M1 Fix User','PARTICIPANT')`,
			u, "sub-m1-"+u.String()[:8], email); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1,$2,'M1 Fest',NOW(),NOW()+INTERVAL '3 days','Campus','PUBLISHED')`,
		festID, "m1-fest-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("seed fest: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO departments (id, fest_id, name, slug) VALUES ($1,$2,'Ops','ops')`, deptID, festID); err != nil {
		t.Fatalf("seed dept: %v", err)
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO events (id, title, slug, start_time, end_time, event_type, state, visibility, fest_visibility, award_participation_points, fest_id, department_id, created_by, updated_at)
		VALUES ($1,'M1 Event',$2,NOW()-INTERVAL '10 minutes',NOW()+INTERVAL '2 hours','WORKSHOP','PUBLISHED','PUBLIC','PUBLISHED',true,$3,$4,$5,NOW())
	`, eventID, "m1-ev-"+uuid.NewString()[:6], festID, deptID, src2); err != nil {
		t.Fatalf("seed event: %v", err)
	}
	for _, pair := range []struct {
		id   uuid.UUID
		role string
	}{{src1, "SRC_1YR"}, {src2, "SRC_2YR"}} {
		if _, err := adminPool.Exec(ctx, `INSERT INTO fest_members (fest_id, email, user_id, fest_role, active) VALUES ($1,$2,$3,$4,true)`,
			festID, "m1-fix-"+pair.id.String()[:8]+"@example.com", pair.id, pair.role); err != nil {
			t.Fatalf("seed member %s: %v", pair.role, err)
		}
	}
	if _, err := adminPool.Exec(ctx, `
		INSERT INTO staff_incidents (id, fest_id, department_id, event_id, reported_by, title, description, category, severity, location)
		VALUES ($1,$2,$3,$4,$5,'Generator failure','Main stage','SAFETY','CRITICAL','Main Stage')
	`, incidentID, festID, deptID, eventID, src1); err != nil {
		t.Fatalf("seed incident: %v", err)
	}

	// B1 & B2: worker processes staff SCHEDULE_VENUE_CHANGE (nil registrationId) & INCIDENT_CRITICAL without panicking or dead-lettering.
	staffPayload, _ := json.Marshal(map[string]any{
		"category":       mailer.CategoryScheduleVenueChange,
		"staffUserId":    src1.String(),
		"eventId":        eventID.String(),
		"idempotencyKey": "m1-staff-sched-" + uuid.NewString()[:8],
	})
	critPayload, _ := json.Marshal(map[string]any{
		"category":       mailer.CategoryIncidentCritical,
		"incidentId":     incidentID.String(),
		"recipientId":    src2.String(),
		"title":          "Generator failure",
		"incidentType":   "SAFETY",
		"idempotencyKey": "m1-crit-" + uuid.NewString()[:8],
	})
	if _, err := adminPool.Exec(ctx, `INSERT INTO jobs (kind, payload, status, run_at) VALUES ('email.send',$1::jsonb,'PENDING',NOW()-INTERVAL '1 second'),('email.send',$2::jsonb,'PENDING',NOW()-INTERVAL '1 second')`,
		string(staffPayload), string(critPayload)); err != nil {
		t.Fatalf("seed email jobs: %v", err)
	}
	fakeMail := &mailer.FakeMailer{}
	w := worker.New(config.WorkerConfig{WorkerMaxRetries: 4}, workerPool, slog.New(slog.NewTextHandler(io.Discard, nil)))
	w.ProcessTekronJobsWithDeps(ctx, nil, fakeMail)

	var doneCount int
	if err := adminPool.QueryRow(ctx, `
		SELECT COUNT(*) FROM jobs
		WHERE status = 'DONE' AND (payload::text LIKE '%' || $1 || '%' OR payload::text LIKE '%' || $2 || '%')
	`, eventID.String(), incidentID.String()).Scan(&doneCount); err != nil {
		t.Fatalf("count done jobs: %v", err)
	}
	if doneCount != 2 {
		t.Fatalf("expected 2 DONE email jobs (B1 staff + B2 critical), got %d (sent=%d)", doneCount, len(fakeMail.Sent))
	}

	// A second worker must not submit while a delivery lease is active.
	var key string
	if err := adminPool.QueryRow(ctx, `UPDATE email_deliveries SET status='SENDING',updated_at=now() WHERE event_id=$1 AND category='SCHEDULE_VENUE_CHANGE' RETURNING idempotency_key`, eventID).Scan(&key); err != nil {
		t.Fatal(err)
	}
	if _, err := adminPool.Exec(ctx, `INSERT INTO jobs(kind,payload,run_at) VALUES ('email.send',$1::jsonb,NOW())`, string(staffPayload)); err != nil {
		t.Fatal(err)
	}
	sent := len(fakeMail.Sent)
	w.ProcessTekronJobsWithDeps(ctx, nil, fakeMail)
	if len(fakeMail.Sent) != sent {
		t.Error("duplicate sent during active delivery")
	}
	if _, err := adminPool.Exec(ctx, `UPDATE email_deliveries SET updated_at=now()-interval '6 minutes' WHERE idempotency_key=$1`, key); err != nil {
		t.Fatal(err)
	}
	if _, err := adminPool.Exec(ctx, `UPDATE jobs SET run_at=now() WHERE payload->>'idempotencyKey'=$1 AND status='PENDING'`, key); err != nil {
		t.Fatal(err)
	}
	w.ProcessTekronJobsWithDeps(ctx, nil, fakeMail)
	if len(fakeMail.Sent) != sent {
		t.Fatal("expired lease must not replay an uncertain message")
	}
	var deliveryState string
	if err := adminPool.QueryRow(ctx, "SELECT status FROM email_deliveries WHERE idempotency_key=$1", key).Scan(&deliveryState); err != nil || deliveryState != "UNCERTAIN" {
		t.Fatalf("expired lease state=%q err=%v", deliveryState, err)
	}

	// B3: SRC_1YR and SRC_2YR can read check-in stats AND adjust points without manual event_staff rows.
	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	r.Route("/v1", func(sub chi.Router) {
		checkin.NewHandler(appPool).MountRoutes(sub, passAuth)
		tekronresults.NewHandler(appPool).MountRoutes(sub, passAuth)
	})
	reg := uuid.New()
	if _, err := adminPool.Exec(ctx, `INSERT INTO event_registrations(id,event_id,user_id,registration_status,ticket_secret,ticket_code)
        VALUES ($1,$2,$3,'REGISTERED',$4,$5)`, reg, eventID, participant, reg.String(), "M1_"+reg.String()[:8]); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := adminPool.Exec(ctx, "DELETE FROM check_ins WHERE registration_id=$1", reg); err != nil {
			t.Error(err)
		}
		if _, err := adminPool.Exec(ctx, "DELETE FROM event_registrations WHERE id=$1", reg); err != nil {
			t.Error(err)
		}
	})
	do := func(method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req.WithContext(middleware.WithAuthenticatedUserID(ctx, src1)))
		return rec
	}
	route := "/v1/events/" + eventID.String()
	claim := func() int { return do("POST", route+"/swag-claim", `{"registrationId":"`+reg.String()+`"}`).Code }
	if code := claim(); code != 409 {
		t.Errorf("pre-scan claim: %d", code)
	}
	ticketPath := "/v1/me/tickets/" + reg.String() + "/secret?format=qr"
	if rec := do("GET", ticketPath, ""); rec.Code == 200 {
		t.Fatal("staff received participant QR")
	}
	ticketRequest := httptest.NewRequestWithContext(ctx, http.MethodGet, ticketPath, nil)
	ticket := httptest.NewRecorder()
	r.ServeHTTP(ticket, ticketRequest.WithContext(middleware.WithAuthenticatedUserID(ticketRequest.Context(), participant)))
	var pass struct {
		Token        string
		RefreshInMS  int64
		TicketSecret string
	}
	if err := json.Unmarshal(ticket.Body.Bytes(), &pass); err != nil || ticket.Code != 200 || pass.TicketSecret != "" || pass.Token == "" || pass.RefreshInMS != 0 || strings.Contains(pass.Token, reg.String()) || !strings.Contains(ticket.Header().Get("Cache-Control"), "no-store") {
		t.Fatalf("invalid static ticket response, HTTP %d body=%s", ticket.Code, ticket.Body.String())
	}
	body := `{"method":"QR","token":"` + pass.Token + `"}`
	scans := make(chan int, 8)
	for range cap(scans) {
		go func() { scans <- do("POST", route+"/check-ins", body).Code }()
	}
	counts := map[int]int{}
	for range cap(scans) {
		counts[<-scans]++
	}
	if counts[201] != 1 || counts[409] != 7 {
		t.Fatalf("scan responses %v", counts)
	}
	for _, query := range []string{"%25%25", "__", "%5C%5C", "%27%27", "%E2%98%83%E2%98%83", "M1_"} {
		rec := do("GET", route+"/check-ins/search?q="+query, "")
		if rec.Code != 200 || strings.Contains(rec.Body.String(), reg.String()) != (query == "M1_") {
			t.Errorf("literal lookup %q status %d", query, rec.Code)
		}
	}
	if claim() != 200 || claim() != 409 {
		t.Fatal("claim must succeed only once")
	}
	var scanID uuid.UUID
	if err := adminPool.QueryRow(ctx, "SELECT id FROM check_ins WHERE registration_id=$1", reg).Scan(&scanID); err != nil {
		t.Fatal(err)
	}
	undo := "/v1/check-ins/" + scanID.String() + "?reason="
	if do("DELETE", undo+"x", "").Code != 400 || do("DELETE", undo+"wrong+person", "").Code != 200 {
		t.Fatal("undo reason handling")
	}
	var audits int
	if err := adminPool.QueryRow(ctx, `SELECT count(*) FROM audit_logs WHERE entity_id=$1 AND action='CHECK_IN_UNDONE' AND new_state->>'reason'='wrong person'`, scanID).Scan(&audits); err != nil || audits != 1 {
		t.Fatalf("undo audit %d: %v", audits, err)
	}
	for _, actor := range []struct {
		id   uuid.UUID
		name string
	}{{src1, "SRC_1YR"}, {src2, "SRC_2YR"}} {
		req := httptest.NewRequestWithContext(ctx, http.MethodGet, "/v1/events/"+eventID.String()+"/check-in-stats", nil)
		req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor.id))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("B3: %s expected 200 on check-in-stats, got %d %s", actor.name, rec.Code, rec.Body.String())
		}

		pReq := httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/staff/points/adjust",
			strings.NewReader(`{"eventId":"`+eventID.String()+`","userId":"`+participant.String()+`","points":5,"reason":"M1 test"}`))
		pReq.Header.Set("Content-Type", "application/json")
		pReq = pReq.WithContext(middleware.WithAuthenticatedUserID(pReq.Context(), actor.id))
		pRec := httptest.NewRecorder()
		r.ServeHTTP(pRec, pReq)
		if pRec.Code != http.StatusOK {
			t.Fatalf("B3: %s expected 200 on adjustPoints, got %d %s", actor.name, pRec.Code, pRec.Body.String())
		}
	}
}
