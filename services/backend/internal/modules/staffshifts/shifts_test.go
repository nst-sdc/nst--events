package staffshifts

import (
	"testing"

	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func TestValidShiftAndAttendanceStatus(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"SCHEDULED", "COMPLETED", "CANCELLED"} {
		if !validShiftStatus(s) {
			t.Errorf("expected shift status %q to be valid", s)
		}
	}
	if validShiftStatus("ARCHIVED") || validShiftStatus("") {
		t.Errorf("expected invalid shift statuses to be rejected")
	}
	for _, a := range []string{"PRESENT", "ABSENT", "LATE", "EXCUSED"} {
		if !validAttendanceStatus(a) {
			t.Errorf("expected attendance status %q to be valid", a)
		}
	}
	if validAttendanceStatus("MAYBE") || validAttendanceStatus("") {
		t.Errorf("expected invalid attendance statuses to be rejected")
	}
}

func TestShiftRoleBoundaries(t *testing.T) {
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
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleSUBHEAD, DepartmentID: &deptA, CanManageVolunteers: true}},
	}
	subheadNoCap := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleSUBHEAD, DepartmentID: &deptA, CanManageVolunteers: false}},
	}
	volunteer := festauthz.Subject{
		Memberships: []festauthz.Membership{{FestID: festID, Role: festauthz.RoleVOLUNTEER, DepartmentID: &deptA}},
	}

	if !isSRC(src, festID) || isSRC(headA, festID) {
		t.Errorf("isSRC mismatch")
	}
	if !canManageShift(src, festID, deptB) {
		t.Errorf("expected SRC to manage shifts across departments")
	}
	if !canManageShift(headA, festID, deptA) || canManageShift(headA, festID, deptB) {
		t.Errorf("expected Head to manage only own department shifts")
	}
	if !canAssignTargetRole(headA, festID, deptA, festauthz.RoleSUBHEAD) {
		t.Errorf("expected Head to assign Subhead in own department")
	}
	if canAssignTargetRole(headA, festID, deptA, festauthz.RoleSRC2YR) {
		t.Errorf("expected Head to be denied assigning SRC")
	}
	if !canAssignTargetRole(subheadA, festID, deptA, festauthz.RoleVOLUNTEER) {
		t.Errorf("expected Subhead with CanManageVolunteers to assign Volunteer in own department")
	}
	if canAssignTargetRole(subheadNoCap, festID, deptA, festauthz.RoleVOLUNTEER) {
		t.Errorf("expected Subhead without CanManageVolunteers to be denied assigning Volunteer")
	}
	if canAssignTargetRole(subheadA, festID, deptA, festauthz.RoleHEAD) {
		t.Errorf("expected Subhead to be denied assigning Head")
	}
	if canManageShift(volunteer, festID, deptA) {
		t.Errorf("expected Volunteer to be denied shift management")
	}
}
