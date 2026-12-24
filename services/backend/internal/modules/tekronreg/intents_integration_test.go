package tekronreg

import (
	"bytes"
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
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestRegistrationIntentLifecycleAndSecurity(t *testing.T) {
	// Fixture setup uses the direct pool. Requests always use the runtime role.
	dbURL := strings.TrimSpace(os.Getenv("DIRECT_DATABASE_URL"))
	if dbURL == "" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("DIRECT_DATABASE_URL or DATABASE_URL not set; skipping registration intent integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	rawPool, err := pgxpool.New(ctx, database.SanitizeDatabaseURL(dbURL))
	if err != nil {
		t.Fatalf("connect db: %v", err)
	}
	defer rawPool.Close()
	if err := rawPool.Ping(ctx); err != nil {
		t.Skipf("postgres unreachable (%v); skipping integration test", err)
	}

	appPool, err := database.NewAppPool(ctx, database.DefaultConfig(os.Getenv("DATABASE_URL"), ""))
	if err != nil {
		t.Fatalf("NewAppPool: %v", err)
	}
	defer appPool.Close()

	u1 := uuid.New()
	u2 := uuid.New()
	festID := uuid.New()
	evID := uuid.New()

	t.Cleanup(func() {
		cCtx, cCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cCancel()
		_, _ = rawPool.Exec(cCtx, `DELETE FROM registration_intents WHERE event_id = $1`, evID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM event_registrations WHERE event_id = $1`, evID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM events WHERE id = $1`, evID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM fests WHERE id = $1`, festID)
		_, _ = rawPool.Exec(cCtx, `DELETE FROM users WHERE id IN ($1, $2)`, u1, u2)
	})

	for _, u := range []uuid.UUID{u1, u2} {
		if _, err := rawPool.Exec(ctx, `
			INSERT INTO users (id, google_sub, email, full_name, global_role)
			VALUES ($1, $2, $3, 'Intent User', 'PARTICIPANT')
		`, u, "sub-"+u.String()[:8], u.String()[:8]+"@example.com"); err != nil {
			t.Fatalf("insert user: %v", err)
		}
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO fests (id, slug, name, starts_at, ends_at, venue, status)
		VALUES ($1, $2, 'Intent Fest', NOW(), NOW() + INTERVAL '2 days', 'Campus', 'PUBLISHED')
	`, festID, "intent-fest-"+uuid.NewString()[:8]); err != nil {
		t.Fatalf("insert fest: %v", err)
	}
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO events (id, fest_id, slug, title, start_time, end_time, state, visibility, event_type, fest_visibility, registration_state, registration_type, is_paid, price_paise, max_capacity, created_by)
		VALUES ($1, $2, $3, 'Solo Event', NOW() + INTERVAL '1 day', NOW() + INTERVAL '2 days', 'PUBLISHED','PUBLIC','COMPETITION', 'PUBLISHED', 'OPEN', 'INDIVIDUAL', false, 0, 5, $4)
	`, evID, festID, "solo-"+uuid.NewString()[:8], u1); err != nil {
		t.Fatalf("insert event: %v", err)
	}

	h := NewHandler(appPool, config.Config{PaymentsMode: "test"})
	r := chi.NewRouter()
	passAuth := func(next http.Handler) http.Handler { return next }
	r.Route("/v1", func(sub chi.Router) { h.MountRoutes(sub, passAuth, passAuth) })

	do := func(actor uuid.UUID, method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(ctx, method, path, bytes.NewBufferString(body))
		if actor != uuid.Nil {
			req = req.WithContext(middleware.WithAuthenticatedUserID(ctx, actor))
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. Mismatched action/registration_type rejected (400).
	if rec := do(uuid.Nil, http.MethodPost, "/v1/registration-intents", `{"eventId":"`+evID.String()+`","action":"CREATE_TEAM"}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on action mismatch, got %d (%s)", rec.Code, rec.Body.String())
	}

	// 2. Guest creates INDIVIDUAL intent -> ZERO event_registrations rows created!
	createRec := do(uuid.Nil, http.MethodPost, "/v1/registration-intents", `{"eventId":"`+evID.String()+`","action":"INDIVIDUAL"}`)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create intent failed: %d %s", createRec.Code, createRec.Body.String())
	}
	var created struct {
		IntentID string `json:"intentId"`
	}
	_ = json.Unmarshal(createRec.Body.Bytes(), &created)

	var regCount int
	_ = rawPool.QueryRow(ctx, `SELECT COUNT(*)::int FROM event_registrations WHERE event_id = $1`, evID).Scan(&regCount)
	if regCount != 0 {
		t.Fatalf("expected ZERO premature seat reservations, got %d", regCount)
	}

	// 3. u1 claims intent twice (idempotent 200).
	if rec := do(u1, http.MethodPost, "/v1/me/registration-intents/"+created.IntentID+"/claim", ``); rec.Code != http.StatusOK {
		t.Fatalf("claim failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(u1, http.MethodPost, "/v1/me/registration-intents/"+created.IntentID+"/claim", ``); rec.Code != http.StatusOK {
		t.Fatalf("idempotent claim retry failed: %d %s", rec.Code, rec.Body.String())
	}

	// 4. u2 cannot read, claim, or cancel u1's intent (hidden by RLS).
	if rec := do(u2, http.MethodGet, "/v1/me/registration-intents/"+created.IntentID, ``); rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for cross-user GET, got %d", rec.Code)
	}
	if rec := do(u2, http.MethodPost, "/v1/me/registration-intents/"+created.IntentID+"/claim", ``); rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for cross-user claim, got %d", rec.Code)
	}
	if rec := do(u2, http.MethodDelete, "/v1/me/registration-intents/"+created.IntentID, ``); rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for cross-user delete, got %d", rec.Code)
	}

	// 5. Lost-response recovery: existing registration is surfaced on GET even before /complete.
	regID := uuid.New()
	if _, err := rawPool.Exec(ctx, `
		INSERT INTO event_registrations (id, event_id, user_id, registration_status, participation_role, ticket_code, ticket_secret)
		VALUES ($1, $2, $3, 'REGISTERED', 'ATTENDEE', $4, 'sec1')
	`, regID, evID, u1, "I"+uuid.NewString()[:7]); err != nil {
		t.Fatalf("insert reg: %v", err)
	}
	recoverRec := do(u1, http.MethodGet, "/v1/me/registration-intents/"+created.IntentID, ``)
	if recoverRec.Code != http.StatusOK || !strings.Contains(recoverRec.Body.String(), regID.String()) {
		t.Fatalf("expected lost-response recovery to include %s, got %d %s", regID, recoverRec.Code, recoverRec.Body.String())
	}

	// 6. Complete is idempotent for same registrationId (200) and rejects different registrationId (409).
	if rec := do(u1, http.MethodPost, "/v1/me/registration-intents/"+created.IntentID+"/complete", `{"registrationId":"`+regID.String()+`"}`); rec.Code != http.StatusOK {
		t.Fatalf("complete failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(u1, http.MethodPost, "/v1/me/registration-intents/"+created.IntentID+"/complete", `{"registrationId":"`+regID.String()+`"}`); rec.Code != http.StatusOK {
		t.Fatalf("idempotent complete retry failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := do(u1, http.MethodPost, "/v1/me/registration-intents/"+created.IntentID+"/complete", `{"registrationId":"`+uuid.NewString()+`"}`); rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 on mismatched registrationId replay, got %d", rec.Code)
	}
}
