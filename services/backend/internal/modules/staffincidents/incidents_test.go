package staffincidents

import (
	"testing"

	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func TestValidStatusAndSeverity(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "RESOLVED", "CLOSED"} {
		if !validStatus(s) {
			t.Errorf("expected status %q to be valid", s)
		}
	}
	if validStatus("DELETED") || validStatus("") {
		t.Errorf("expected invalid statuses to be rejected")
	}
	for _, sev := range []string{"LOW", "MEDIUM", "HIGH", "CRITICAL"} {
		if !validSeverity(sev) {
			t.Errorf("expected severity %q to be valid", sev)
		}
	}
	if validSeverity("EXTREME") || validSeverity("") {
		t.Errorf("expected invalid severities to be rejected")
	}
}

func TestCanManageAndReportIncident(t *testing.T) {
	t.Parallel()
	festID := uuid.New()
	otherFestID := uuid.New()
	deptA := uuid.New()
	deptB := uuid.New()
	evA := uuid.New()
	evB := uuid.New()

	src := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleSRC2YR}},
	}
	headA := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleHEAD, DepartmentID: &deptA}},
	}
	volA := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleVOLUNTEER, DepartmentID: &deptA}},
		Assignments: []festauthz.EventAssignment{{EventID: evA, FestID: festID, DepartmentID: &deptA}},
	}
	outsider := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: otherFestID, Role: festauthz.RoleSRC2YR}},
	}

	if !canManageIncident(src, festID, deptB, &evB) {
		t.Errorf("expected SRC to manage any incident in own fest")
	}
	if canManageIncident(outsider, festID, deptA, &evA) {
		t.Errorf("expected SRC from another fest to be denied")
	}
	if !canManageIncident(headA, festID, deptA, nil) {
		t.Errorf("expected Head to manage incident in own department")
	}
	if canManageIncident(headA, festID, deptB, nil) {
		t.Errorf("expected Head to be denied incident in another department")
	}
	if canManageIncident(volA, festID, deptA, &evA) {
		t.Errorf("expected Volunteer to be denied incident management")
	}
	if !canReportIncident(volA, festID, deptA, &evA) {
		t.Errorf("expected Volunteer with active event assignment to report incident")
	}
	if canReportIncident(volA, festID, deptB, &evB) {
		t.Errorf("expected Volunteer without dept/event match to be denied reporting")
	}
}
