package checkin

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestStaticTicketQRIntegration(t *testing.T) {
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping checkin integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	adminPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("connect admin db: %v", err)
	}
	defer adminPool.Close()
	if err := adminPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping checkin integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	festID := uuid.New()
	eventA, eventB := uuid.New(), uuid.New()
	participant, pendingUser, staffUser, unauthUser := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	regConfirmed, regPending, regOtherEvent := uuid.New(), uuid.New(), uuid.New()

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = adminPool.Exec(cCtx, `DELETE FROM audit_logs WHERE actor_id IN ($1,$2,$3,$4)`, participant, pendingUser, staffUser, unauthUser)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM points_ledger WHERE event_id IN ($1,$2)`, eventA, eventB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM check_ins WHERE event_id IN ($1,$2)`, eventA, eventB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_registrations WHERE id IN ($1,$2,$3)`, regConfirmed, regPending, regOtherEvent)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM event_staff WHERE event_id IN ($1,$2)`, eventA, eventB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM events WHERE id IN ($1,$2)`, eventA, eventB)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM participant_profiles WHERE user_id IN ($1,$2,$3,$4)`, participant, pendingUser, staffUser, unauthUser)
		_, _ = adminPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1,$2,$3,$4)`, participant, pendingUser, staffUser, unauthUser)
	})

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := adminPool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("exec failed: %v\nquery: %s", err, q)
		}
	}

	mustExec(`INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status) VALUES ($1, $2, 'Tekron QA', NOW(), NOW()+INTERVAL '3 days', 'Campus', 'PUBLISHED')`, festID, "tekron-qr-"+festID.String()[:8])
	for _, u := range []struct {
		id   uuid.UUID
		name string
	}{
		{participant, "Riya Gate"},
		{pendingUser, "Pending User"},
		{staffUser, "Staff Scanner"},
		{unauthUser, "Random User"},
	} {
		mustExec(`INSERT INTO users (id, google_sub, email, full_name, global_role) VALUES ($1, $2, $3, $4, 'PARTICIPANT')`, u.id, "sub-"+u.id.String()[:8], u.id.String()[:8]+"@example.com", u.name)
	}
	now := time.Now().UTC()
	for _, ev := range []struct {
		id    uuid.UUID
		title string
	}{{eventA, "Event A"}, {eventB, "Event B"}} {
		mustExec(`
			INSERT INTO events (id, fest_id, title, slug, event_type, state, visibility, fest_visibility, registration_state, registration_type, max_capacity, start_time, end_time, created_by, updated_at)
			VALUES ($1, $2, $3, $4, 'WORKSHOP', 'PUBLISHED', 'PUBLIC', 'PUBLISHED', 'OPEN', 'INDIVIDUAL', 100, $5, $6, $7, NOW())
		`, ev.id, festID, ev.title, "ev-"+ev.id.String()[:8], now.Add(-10*time.Minute), now.Add(2*time.Hour), staffUser)
	}
	mustExec(`INSERT INTO participant_profiles (user_id, phone, photo_url, terms_version, terms_accepted_at) VALUES ($1, '9000000001', 'https://images.example.com/riya.png', 1, NOW())`, participant)
	mustExec(`INSERT INTO event_staff (event_id, user_id, can_checkin, active, added_by) VALUES ($1, $2, true, true, $2), ($3, $2, true, true, $2)`, eventA, staffUser, eventB)

	// Confirmed registration receives a unique opaque token; pending receives NULL (even if caller passes one).
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code) VALUES ($1,$2,$3,'REGISTERED','ATTENDEE','CODEAAA1')`, regConfirmed, eventA, participant)
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code, ticket_token) VALUES ($1,$2,$3,'PENDING_PAYMENT','ATTENDEE','CODEBBB2','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')`, regPending, eventA, pendingUser)
	mustExec(`INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code) VALUES ($1,$2,$3,'REGISTERED','ATTENDEE','CODECCC3')`, regOtherEvent, eventB, participant)

	var tokA, tokB string
	var pendingTok *string
	if err := adminPool.QueryRow(ctx, `SELECT ticket_token FROM event_registrations WHERE id = $1`, regConfirmed).Scan(&tokA); err != nil {
		t.Fatalf("read confirmed token: %v", err)
	}
	if err := adminPool.QueryRow(ctx, `SELECT ticket_token FROM event_registrations WHERE id = $1`, regPending).Scan(&pendingTok); err != nil {
		t.Fatalf("read pending token: %v", err)
	}
	if err := adminPool.QueryRow(ctx, `SELECT ticket_token FROM event_registrations WHERE id = $1`, regOtherEvent).Scan(&tokB); err != nil {
		t.Fatalf("read other event token: %v", err)
	}

	if !IsValidTicketToken(tokA) || !IsValidTicketToken(tokB) || tokA == tokB {
		t.Fatalf("expected distinct valid opaque tokens, got tokA=%q tokB=%q", tokA, tokB)
	}
	if strings.Contains(tokA, regConfirmed.String()) || strings.Contains(tokA, participant.String()) {
		t.Fatalf("token leaked internal identifier: %q", tokA)
	}
	if pendingTok != nil {
		t.Fatalf("expected PENDING_PAYMENT registration to have NULL ticket_token, got %q", *pendingTok)
	}

	// Token is immutable at DB level.
	if _, err := adminPool.Exec(ctx, `UPDATE event_registrations SET ticket_token = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' WHERE id = $1`, regConfirmed); err == nil {
		t.Fatal("expected ticket_token immutability trigger to reject UPDATE")
	}

	h := NewHandler(appPool)
	r := chi.NewRouter()
	authn := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if raw := req.Header.Get("X-Test-User"); raw != "" {
				uid := uuid.MustParse(raw)
				req = req.WithContext(middleware.WithAuthenticatedUserID(req.Context(), uid))
			}
			next.ServeHTTP(w, req)
		})
	}
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, authn) })

	doReq := func(method, path string, user uuid.UUID, body any) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequestWithContext(t.Context(), method, path, &buf)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Test-User", user.String())
		rr := httptest.NewRecorder()
		r.ServeHTTP(rr, req)
		return rr
	}

	// Repeated reads return the exact same static token with no refreshInMs or ticketSecret.
	for i := 0; i < 2; i++ {
		rr := doReq("GET", "/v1/me/tickets/"+regConfirmed.String()+"/secret?format=qr", participant, nil)
		if rr.Code != http.StatusOK {
			t.Fatalf("GET ticket failed: %d %s", rr.Code, rr.Body.String())
		}
		var body map[string]any
		_ = json.Unmarshal(rr.Body.Bytes(), &body)
		if body["token"] != tokA {
			t.Fatalf("token changed across reads: got %v want %s", body["token"], tokA)
		}
		if _, hasSecret := body["ticketSecret"]; hasSecret {
			t.Fatal("response must not expose ticketSecret")
		}
		if _, hasRefresh := body["refreshInMs"]; hasRefresh {
			t.Fatal("response must not include refreshInMs")
		}
	}

	// Unconfirmed registration cannot access ticket.
	if rr := doReq("GET", "/v1/me/tickets/"+regPending.String()+"/secret?format=qr", pendingUser, nil); rr.Code != http.StatusConflict {
		t.Fatalf("expected 409 for pending registration, got %d %s", rr.Code, rr.Body.String())
	}

	// Unauthorized staff cannot scan.
	if rr := doReq("POST", "/v1/events/"+eventA.String()+"/check-ins", unauthUser, map[string]any{"method": "QR", "token": tokA}); rr.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unauthorized staff, got %d %s", rr.Code, rr.Body.String())
	}

	// Cross-event token is rejected with no PII.
	cross := doReq("POST", "/v1/events/"+eventA.String()+"/check-ins", staffUser, map[string]any{"method": "QR", "token": tokB})
	if cross.Code != http.StatusConflict || strings.Contains(cross.Body.String(), "Riya Gate") {
		t.Fatalf("expected 409 WRONG_EVENT with no PII, got %d %s", cross.Code, cross.Body.String())
	}

	// Guessed and legacy rotating tokens are rejected.
	if rr := doReq("POST", "/v1/events/"+eventA.String()+"/check-ins", staffUser, map[string]any{"method": "QR", "token": "cccccccccccccccccccccccccccccccc"}); rr.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for guessed token, got %d %s", rr.Code, rr.Body.String())
	}
	if rr := doReq("POST", "/v1/events/"+eventA.String()+"/check-ins", staffUser, map[string]any{"method": "QR", "token": regConfirmed.String() + ".deadbeef01234567"}); rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for legacy rotating token, got %d %s", rr.Code, rr.Body.String())
	}

	// Concurrent scans: exactly one 201 and one 409 "Already Checked In.".
	var wg sync.WaitGroup
	results := make([]*httptest.ResponseRecorder, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			results[idx] = doReq("POST", "/v1/events/"+eventA.String()+"/check-ins", staffUser, map[string]any{"method": "QR", "token": tokA})
		}(i)
	}
	wg.Wait()

	okCount, dupCount := 0, 0
	for _, rr := range results {
		switch rr.Code {
		case http.StatusCreated:
			okCount++
			var body map[string]any
			_ = json.Unmarshal(rr.Body.Bytes(), &body)
			if body["name"] != "Riya Gate" || body["photoUrl"] != "https://images.example.com/riya.png" {
				t.Fatalf("unexpected success payload: %v", body)
			}
		case http.StatusConflict:
			dupCount++
			var body map[string]any
			_ = json.Unmarshal(rr.Body.Bytes(), &body)
			if body["detail"] != "Already Checked In." {
				t.Fatalf("expected exact detail 'Already Checked In.', got %v", body["detail"])
			}
		default:
			t.Fatalf("unexpected concurrent status %d: %s", rr.Code, rr.Body.String())
		}
	}
	if okCount != 1 || dupCount != 1 {
		t.Fatalf("expected 1 success and 1 duplicate, got ok=%d dup=%d", okCount, dupCount)
	}

	// Audit log recorded exactly one CHECK_IN_CREATED entry for staffUser.
	var auditCount int
	if err := adminPool.QueryRow(ctx, `SELECT count(*) FROM audit_logs WHERE actor_id = $1 AND action = 'CHECK_IN_CREATED'`, staffUser).Scan(&auditCount); err != nil {
		t.Fatalf("query audit_logs: %v", err)
	}
	if auditCount != 1 {
		t.Fatalf("expected 1 CHECK_IN_CREATED audit log, got %d", auditCount)
	}
}
