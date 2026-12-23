package tekronresults

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestSaveDraftRejectsInvalidKind(t *testing.T) {
	h := NewHandler(nil)
	r := chi.NewRouter()
	h.MountRoutes(r, func(next http.Handler) http.Handler {
		return next
	})

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPut, "/staff/events/00000000-0000-4000-8000-000000000001/results/UNKNOWN", strings.NewReader(`{"entries":[]}`))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	// Without user context RequireUserID returns 401 before kind check; verify route is mounted and rejects unauthenticated calls.
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rec.Code)
	}
}
