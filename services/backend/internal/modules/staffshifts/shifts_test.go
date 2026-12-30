package staffshifts

import (
	"testing"

	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func TestValidShiftAndAttendanceStatuses(t *testing.T) {
	t.Parallel()
	for _, s := range []string{StatusScheduled, StatusCancelled, StatusCompleted} {
		if !validShiftStatus(s) {
			t.Errorf("expected shift status %q to be valid", s)
		}
	}
	if validShiftStatus("UNKNOWN") || validShiftStatus("") {
		t.Error("expected invalid shift status to be rejected")
	}

	for _, s := range []string{AttPresent, AttLate, AttAbsent, AttExcused} {
		if !validAttendanceStatus(s) {
			t.Errorf("expected attendance status %q to be valid", s)
		}
	}
	if validAttendanceStatus("PENDING") || validAttendanceStatus("") {
		t.Error("expected invalid attendance status to be rejected")
	}
}

func TestShiftAccessAndDelegationMatrix(t *testing.T) {
	t.Parallel()
	festID := uuid.New()
	otherFest := uuid.New()
	deptA := uuid.New()
	deptB := uuid.New()

	tests := []struct {
		name      string
		subj      festauthz.Subject
		deptID    uuid.UUID
		wantSRC   bool
		wantMng   bool
		wantSub   bool
		wantVol   bool
		wantHead  bool
		wantRole  festauthz.Role
		wantHasRl bool
	}{
		{
			name: "SRC_2YR manages and assigns all roles in fest",
			subj: festauthz.Subject{Memberships: []festauthz.Membership{
				{FestID: festID, Role: festauthz.RoleSRC2YR},
			}},
			deptID:    deptA,
			wantSRC:   true,
			wantMng:   true,
			wantSub:   true,
			wantVol:   true,
			wantHead:  true,
			wantRole:  festauthz.RoleSRC2YR,
			wantHasRl: true,
		},
		{
			name: "HEAD manages own dept and assigns subhead/volunteer only",
			subj: festauthz.Subject{Memberships: []festauthz.Membership{
				{FestID: festID, Role: festauthz.RoleHEAD, DepartmentID: &deptA},
			}},
			deptID:    deptA,
			wantSRC:   false,
			wantMng:   true,
			wantSub:   true,
			wantVol:   true,
			wantHead:  false,
			wantRole:  festauthz.RoleHEAD,
			wantHasRl: true,
		},
		{
			name: "HEAD cannot manage another department",
			subj: festauthz.Subject{Memberships: []festauthz.Membership{
				{FestID: festID, Role: festauthz.RoleHEAD, DepartmentID: &deptA},
			}},
			deptID:    deptB,
			wantMng:   false,
			wantSub:   false,
			wantVol:   false,
			wantHead:  false,
			wantRole:  festauthz.RoleHEAD,
			wantHasRl: true,
		},
		{
			name: "Delegated SUBHEAD manages own dept volunteers only",
			subj: festauthz.Subject{Memberships: []festauthz.Membership{
				{FestID: festID, Role: festauthz.RoleSUBHEAD, DepartmentID: &deptA, CanManageVolunteers: true},
			}},
			deptID:    deptA,
			wantMng:   true,
			wantSub:   false,
			wantVol:   true,
			wantHead:  false,
			wantRole:  festauthz.RoleSUBHEAD,
			wantHasRl: true,
		},
		{
			name: "Non-delegated SUBHEAD cannot manage shifts",
			subj: festauthz.Subject{Memberships: []festauthz.Membership{
				{FestID: festID, Role: festauthz.RoleSUBHEAD, DepartmentID: &deptA, CanManageVolunteers: false},
			}},
			deptID:    deptA,
			wantMng:   false,
			wantVol:   false,
			wantRole:  festauthz.RoleSUBHEAD,
			wantHasRl: true,
		},
		{
			name: "Membership in another fest grants nothing",
			subj: festauthz.Subject{Memberships: []festauthz.Membership{
				{FestID: otherFest, Role: festauthz.RoleSRC2YR},
			}},
			deptID:    deptA,
			wantSRC:   false,
			wantMng:   false,
			wantVol:   false,
			wantHasRl: false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if got := isSRC(tc.subj, festID); got != tc.wantSRC {
				t.Errorf("isSRC = %v, want %v", got, tc.wantSRC)
			}
			if got := canManageShift(tc.subj, festID, tc.deptID); got != tc.wantMng {
				t.Errorf("canManageShift = %v, want %v", got, tc.wantMng)
			}
			if got := canAssignTargetRole(tc.subj, festID, tc.deptID, festauthz.RoleSUBHEAD); got != tc.wantSub {
				t.Errorf("canAssignTargetRole(SUBHEAD) = %v, want %v", got, tc.wantSub)
			}
			if got := canAssignTargetRole(tc.subj, festID, tc.deptID, festauthz.RoleVOLUNTEER); got != tc.wantVol {
				t.Errorf("canAssignTargetRole(VOLUNTEER) = %v, want %v", got, tc.wantVol)
			}
			if got := canAssignTargetRole(tc.subj, festID, tc.deptID, festauthz.RoleHEAD); got != tc.wantHead {
				t.Errorf("canAssignTargetRole(HEAD) = %v, want %v", got, tc.wantHead)
			}
			role, ok := primaryRoleForFest(tc.subj, festID)
			if ok != tc.wantHasRl || role != tc.wantRole {
				t.Errorf("primaryRoleForFest = (%q, %v), want (%q, %v)", role, ok, tc.wantRole, tc.wantHasRl)
			}
		})
	}
}
