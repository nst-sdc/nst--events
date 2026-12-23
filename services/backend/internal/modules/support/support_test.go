package support

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestSupportRejectsInvalidInputsAndUnauthenticatedStaff(t *testing.T) {
	t.Parallel()
	h := NewHandler(nil)
	r := chi.NewRouter()
	denyAuth := func(_ http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
		})
	}
	noAuth := func(next http.Handler) http.Handler { return next }
	h.MountRoutes(r, denyAuth, noAuth)

	cases := []struct {
		name   string
		method string
		path   string
		body   string
		want   int
	}{
		{
			name:   "staff list requires auth",
			method: http.MethodGet,
			path:   "/staff/support/tickets",
			want:   http.StatusUnauthorized,
		},
		{
			name:   "staff update requires auth",
			method: http.MethodPatch,
			path:   "/staff/support/tickets/00000000-0000-0000-0000-000000000001",
			body:   `{"status":"RESOLVED"}`,
			want:   http.StatusUnauthorized,
		},
		{
			name:   "create ticket rejects malformed json",
			method: http.MethodPost,
			path:   "/support/tickets",
			body:   `{bad`,
			want:   http.StatusBadRequest,
		},
		{
			name:   "create ticket rejects missing fields",
			method: http.MethodPost,
			path:   "/support/tickets",
			body:   `{"festSlug":"","subject":"","description":""}`,
			want:   http.StatusBadRequest,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequestWithContext(t.Context(), tc.method, tc.path, strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)
			if rec.Code != tc.want {
				t.Fatalf("%s %s: got %d want %d (body=%s)", tc.method, tc.path, rec.Code, tc.want, rec.Body.String())
			}
		})
	}
}
