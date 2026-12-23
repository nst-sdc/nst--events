package openapi_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	nethttpmw "github.com/oapi-codegen/nethttp-middleware"
	oapitypes "github.com/oapi-codegen/runtime/types"

	"github.com/nst-sdc/nst--events/services/backend/internal/http/openapi"
)

func TestGeneratedModelsAndOpenAPIValidatorCompile(t *testing.T) {
	swagger, err := openapi.GetSwagger()
	if err != nil {
		t.Fatalf("GetSwagger() error = %v", err)
	}
	swagger.Servers = nil // Allow httptest default Host header during validation.

	var _ oapitypes.UUID
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})
	handler := nethttpmw.OapiRequestValidator(swagger)(mux)

	req := httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("GET /health status = %d, want %d (body=%s)", rec.Code, http.StatusOK, rec.Body.String())
	}
}

func TestOperationIDsAndTekronContracts(t *testing.T) {
	spec, err := openapi.GetSwagger()
	if err != nil {
		t.Fatal(err)
	}
	seen := make(map[string]string, spec.Paths.Len())
	for path, item := range spec.Paths.Map() {
		for method, op := range item.Operations() {
			if op.OperationID == "" {
				t.Errorf("%s %s has no operation ID", method, path)
			}
			if previous, exists := seen[op.OperationID]; exists {
				t.Errorf("%s duplicates %s on %s", op.OperationID, previous, path)
			}
			seen[op.OperationID] = path
		}
	}
	for _, tc := range []struct {
		method, path string
		body         bool
		codes        []int
	}{
		{"GET", "/v1/me/certificates/{id}/download", false, []int{200, 404, 409}},
		{"POST", "/v1/events/{id}/check-ins", true, []int{201, 403, 409}},
		{"POST", "/v1/events/{id}/swag-claim", true, []int{200, 409}},
		{"POST", "/v1/webhooks/payments", true, []int{200, 401, 409}},
		{"POST", "/v1/payments/{id}/confirm", true, []int{200, 409, 502}},
		{"POST", "/v1/registration-intents", true, []int{201}},
	} {
		item := spec.Paths.Value(tc.path)
		if item == nil || item.GetOperation(tc.method) == nil {
			t.Errorf("missing %s %s", tc.method, tc.path)
			continue
		}
		op := item.GetOperation(tc.method)
		if tc.body && (op.RequestBody == nil || !op.RequestBody.Value.Required) {
			t.Errorf("missing required body on %s", tc.path)
		}
		for _, code := range tc.codes {
			if op.Responses.Status(code) == nil {
				t.Errorf("%s missing %d", tc.path, code)
			}
		}
	}
}
