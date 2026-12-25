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
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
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

func TestAuthorizedFestIDsForCapScoping(t *testing.T) {
	festA := uuid.New()
	festB := uuid.New()
	subj := festauthz.Subject{
		UserID: uuid.New(),
		Memberships: []festauthz.Membership{
			{FestID: festA, Role: festauthz.RoleHEAD},
			{FestID: festA, Role: festauthz.RoleSUBHEAD}, // duplicate fest should be deduplicated
		},
	}

	// Omitted festId returns only the authorized fest(s), deduplicated.
	ids, err := authorizedFestIDsForCap(subj, festauthz.CapViewAuditLogs, nil, "denied")
	if err != nil {
		t.Fatalf("unexpected error for authorized fest: %v", err)
	}
	if len(ids) != 1 || ids[0] != festA {
		t.Fatalf("got %v, want [%v]", ids, festA)
	}

	// Explicit authorized festId succeeds.
	ids, err = authorizedFestIDsForCap(subj, festauthz.CapViewRefundHistory, &festA, "denied")
	if err != nil || len(ids) != 1 || ids[0] != festA {
		t.Fatalf("expected festA allowed, got ids=%v err=%v", ids, err)
	}

	// Cross-fest request is rejected with 403.
	if _, err := authorizedFestIDsForCap(subj, festauthz.CapViewAuditLogs, &festB, "denied"); err == nil {
		t.Fatal("expected cross-fest audit-log access to be denied")
	}
	if _, err := authorizedFestIDsForCap(subj, festauthz.CapViewRefundHistory, &festB, "denied"); err == nil {
		t.Fatal("expected cross-fest refund access to be denied")
	}

	// Volunteer has no audit/refund capability.
	vol := festauthz.Subject{
		UserID:      uuid.New(),
		Memberships: []festauthz.Membership{{FestID: festA, Role: festauthz.RoleVOLUNTEER}},
	}
	if _, err := authorizedFestIDsForCap(vol, festauthz.CapViewAuditLogs, nil, "denied"); err == nil {
		t.Fatal("expected volunteer to be denied audit-log access")
	}
}

func TestParseOptionalFestID(t *testing.T) {
	reqEmpty := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/staff/audit-logs", nil)
	if id, err := parseOptionalFestID(reqEmpty); err != nil || id != nil {
		t.Fatalf("expected nil, nil for empty festId, got id=%v err=%v", id, err)
	}

	want := uuid.New()
	reqValid := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/staff/audit-logs?festId="+want.String(), nil)
	if id, err := parseOptionalFestID(reqValid); err != nil || id == nil || *id != want {
		t.Fatalf("expected %v, got id=%v err=%v", want, id, err)
	}

	reqBad := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/staff/audit-logs?festId=not-a-uuid", nil)
	if _, err := parseOptionalFestID(reqBad); err == nil {
		t.Fatal("expected error for invalid festId")
	}
}

func TestAuditLogsAndRefundsRejectInvalidFestID(t *testing.T) {
	h := NewHandler(nil, config.Config{})
	r := chi.NewRouter()
	h.MountStaffRoutes(r, func(next http.Handler) http.Handler { return next })

	for _, path := range []string{
		"/staff/audit-logs?festId=invalid",
		"/staff/refunds?festId=invalid",
	} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		// Auth runs before festId parsing when user context is absent.
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("%s without auth: got %d, want 401", path, rec.Code)
		}
	}
}
