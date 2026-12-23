package stafftasks

import (
	"testing"

	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func TestValidTaskPriorityAndStatus(t *testing.T) {
	t.Parallel()
	for _, p := range []string{"LOW", "NORMAL", "HIGH", "URGENT"} {
		if !validPriority(p) {
			t.Errorf("expected priority %q to be valid", p)
		}
	}
	if validPriority("CRITICAL") || validPriority("") {
		t.Errorf("expected invalid priorities to be rejected")
	}
	for _, s := range []string{"OPEN", "IN_PROGRESS", "BLOCKED", "COMPLETED", "CANCELLED"} {
		if !validStatus(s) {
			t.Errorf("expected status %q to be valid", s)
		}
	}
	if validStatus("DELETED") || validStatus("") {
		t.Errorf("expected invalid statuses to be rejected")
	}
}

func TestTaskRoleBoundaries(t *testing.T) {
	t.Parallel()
	festID := uuid.New()
	deptA := uuid.New()
	deptB := uuid.New()

	src := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleSRC2YR}},
	}
	headA := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleHEAD, DepartmentID: &deptA}},
	}
	subheadA := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleSUBHEAD, DepartmentID: &deptA}},
	}
	volunteer := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleVOLUNTEER, DepartmentID: &deptA}},
	}

	if !canManageTask(src, festID, nil) || !canManageTask(src, festID, &deptB) {
		t.Errorf("expected SRC to manage any task in fest")
	}
	if !canManageTask(headA, festID, &deptA) || canManageTask(headA, festID, &deptB) || canManageTask(headA, festID, nil) {
		t.Errorf("expected Head to manage only own department tasks")
	}
	if !canAssignTargetRole(headA, festID, &deptA, festauthz.RoleVOLUNTEER) {
		t.Errorf("expected Head to assign Volunteer in own department")
	}
	if canAssignTargetRole(subheadA, festID, &deptA, festauthz.RoleHEAD) {
		t.Errorf("expected Subhead to be denied assigning Head")
	}
	if canManageTask(volunteer, festID, &deptA) {
		t.Errorf("expected Volunteer to be denied task management")
	}
}
