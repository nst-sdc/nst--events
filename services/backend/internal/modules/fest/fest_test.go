package fest

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
)

func TestCanAccessStaffEventRoleMatrix(t *testing.T) {
	deptA := uuid.New()
	deptB := uuid.New()
	evDeptA := sqlc.ListFestEventsRow{ID: uuid.New(), DepartmentID: pgtype.UUID{Bytes: deptA, Valid: true}}
	evDeptB := sqlc.ListFestEventsRow{ID: uuid.New(), DepartmentID: pgtype.UUID{Bytes: deptB, Valid: true}}

	// SRC sees all events across all departments.
	if !canAccessStaffEvent(true, nil, nil, evDeptA) || !canAccessStaffEvent(true, nil, nil, evDeptB) {
		t.Fatal("expected SRC to access all events")
	}

	// HEAD / SUBHEAD see own department only, not cross-department.
	headDepts := map[uuid.UUID]bool{deptA: true}
	if !canAccessStaffEvent(false, headDepts, nil, evDeptA) {
		t.Fatal("expected HEAD/SUBHEAD to access own department event")
	}
	if canAccessStaffEvent(false, headDepts, nil, evDeptB) {
		t.Fatal("expected cross-department event to be rejected for HEAD/SUBHEAD")
	}

	// Assigned volunteer sees only assigned event; unassigned and revoked volunteers see none.
	assigned := map[uuid.UUID]bool{evDeptB.ID: true}
	if !canAccessStaffEvent(false, nil, assigned, evDeptB) {
		t.Fatal("expected assigned volunteer to access assigned event")
	}
	if canAccessStaffEvent(false, nil, assigned, evDeptA) {
		t.Fatal("expected assigned volunteer to be rejected from unrelated event")
	}
	if canAccessStaffEvent(false, nil, map[uuid.UUID]bool{}, evDeptB) {
		t.Fatal("expected unassigned/revoked volunteer to have no event access")
	}
}

func TestEventStaffEndpointsRequireAuth(t *testing.T) {
	h := NewHandler(nil, config.Config{})
	r := chi.NewRouter()
	h.MountStaffRoutes(r, func(next http.Handler) http.Handler { return next })

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/staff/events/00000000-0000-0000-0000-000000000001/staff", strings.NewReader(`{"userId":"00000000-0000-0000-0000-000000000002","canCheckin":true}`))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("POST assign staff without user context = %d, want 401", rec.Code)
	}

	delReq := httptest.NewRequestWithContext(t.Context(), http.MethodDelete, "/staff/events/00000000-0000-0000-0000-000000000001/staff/00000000-0000-0000-0000-000000000002", nil)
	delRec := httptest.NewRecorder()
	r.ServeHTTP(delRec, delReq)
	if delRec.Code != http.StatusUnauthorized {
		t.Fatalf("DELETE revoke staff without user context = %d, want 401", delRec.Code)
	}
}
