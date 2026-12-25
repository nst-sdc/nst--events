package tekronreg

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
)

func TestGenerateCode(t *testing.T) {
	code, err := generateCode(6)
	if err != nil {
		t.Fatalf("generateCode(6) failed: %v", err)
	}
	if len(code) != 6 {
		t.Fatalf("len(code) = %d, want 6", len(code))
	}
	for _, ch := range code {
		if !strings.ContainsRune(joinCodeAlphabet, ch) {
			t.Fatalf("unexpected char %q in join code %q", ch, code)
		}
	}

	secret, err := generateSecretHex(32)
	if err != nil {
		t.Fatalf("generateSecretHex(32) failed: %v", err)
	}
	if len(secret) != 64 {
		t.Fatalf("len(secret) = %d, want 64", len(secret))
	}
}

func TestComputeIntentCapacity(t *testing.T) {
	intPtr := func(v int) *int { return &v }

	// TEAM event: seatsLeft tracks teams (maxCap - activeTeams), NOT participant headcount.
	seatsLeft, participantsLeft := computeIntentCapacity("TEAM", intPtr(10), intPtr(30), 3, 12)
	if seatsLeft == nil || *seatsLeft != 7 {
		t.Fatalf("TEAM seatsLeft = %v, want 7", seatsLeft)
	}
	if participantsLeft == nil || *participantsLeft != 18 {
		t.Fatalf("TEAM participantsLeft = %v, want 18", participantsLeft)
	}

	// Clamps at zero when over capacity.
	seatsLeft, participantsLeft = computeIntentCapacity("TEAM", intPtr(2), intPtr(5), 4, 8)
	if seatsLeft == nil || *seatsLeft != 0 || participantsLeft == nil || *participantsLeft != 0 {
		t.Fatalf("expected clamped zeros, got seats=%v participants=%v", seatsLeft, participantsLeft)
	}

	// INDIVIDUAL event: seatsLeft tracks participant seats; participantsLeft is nil.
	seatsLeft, participantsLeft = computeIntentCapacity("INDIVIDUAL", intPtr(20), nil, 0, 7)
	if seatsLeft == nil || *seatsLeft != 13 {
		t.Fatalf("INDIVIDUAL seatsLeft = %v, want 13", seatsLeft)
	}
	if participantsLeft != nil {
		t.Fatalf("expected nil participantsLeft for INDIVIDUAL, got %v", *participantsLeft)
	}

	// INDIVIDUAL event with maxParticipants only still computes seatsLeft.
	seatsLeft, participantsLeft = computeIntentCapacity("INDIVIDUAL", nil, intPtr(15), 0, 4)
	if seatsLeft == nil || *seatsLeft != 11 || participantsLeft != nil {
		t.Fatalf("expected seatsLeft=11 participantsLeft=nil, got seats=%v participants=%v", seatsLeft, participantsLeft)
	}
}

func TestMountRoutesUsesOptAuthnForRegistrationIntents(t *testing.T) {
	var optCalled, authnCalled bool
	optAuthn := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			optCalled = true
			// Attach user when header present to verify optional auth context flows into handler.
			if r.Header.Get("X-Test-User") == "1" {
				r = r.WithContext(middleware.WithAuthenticatedUserID(r.Context(), uuid.New()))
			}
			next.ServeHTTP(w, r)
		})
	}
	authn := func(_ http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			authnCalled = true
			w.WriteHeader(http.StatusUnauthorized)
		})
	}

	h := NewHandler(nil, config.Config{})
	r := chi.NewRouter()
	h.MountRoutes(r, authn, optAuthn)

	// Invalid body ensures handler returns 400 before hitting nil DB pool.
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/registration-intents", strings.NewReader(`{"eventId":"bad"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if !optCalled {
		t.Fatal("expected optAuthn middleware to run on POST /registration-intents")
	}
	if authnCalled {
		t.Fatal("expected required authn NOT to run on public POST /registration-intents")
	}
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid eventId, got %d", rec.Code)
	}

	// /me/registration-intents/{id} must still use required authn.
	meReq := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/me/registration-intents/"+uuid.NewString(), nil)
	meRec := httptest.NewRecorder()
	r.ServeHTTP(meRec, meReq)
	if !authnCalled || meRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected required authn (401) on GET /me/registration-intents/{id}, authnCalled=%v code=%d", authnCalled, meRec.Code)
	}
}
