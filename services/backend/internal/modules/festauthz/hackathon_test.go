package festauthz

import (
	"github.com/google/uuid"
	"testing"
)

func TestHackathonScope(t *testing.T) {
	fest, a, b := uuid.New(), uuid.New(), uuid.New()
	target := Target{FestID: fest, DepartmentID: &a}
	src := Subject{Memberships: []Membership{{FestID: fest, Role: RoleSRC2YR}}}
	for _, tc := range []struct {
		role Role
		cap  Capability
	}{
		{RoleHEAD, CapHackathonViewSubmits}, {RoleHEAD, CapHackathonAssignJudges},
		{RoleFACULTY, CapHackathonViewAllScores}, {RoleCAMPUSREP, CapHackathonRepReport},
		{RoleSUBHEAD, CapHackathonControlTimer}, {RoleVOLUNTEER, CapHackathonManageMeals},
		{RoleMENTOR, CapHackathonMentorQueue},
	} {
		user := Subject{Memberships: []Membership{{FestID: fest, Role: tc.role, DepartmentID: &a}}}
		if !Allow(user, tc.cap, target) || !CapabilitySnapshot(user, fest)[string(tc.cap)] {
			t.Errorf("%s missing %s", tc.role, tc.cap)
		}
		for _, outside := range []Target{{FestID: fest, DepartmentID: &b}, {FestID: uuid.New(), DepartmentID: &a}, {FestID: fest}} {
			if Allow(user, tc.cap, outside) {
				t.Errorf("%s can use %s out of scope", tc.role, tc.cap)
			}
		}
		if Allow(user, CapHackathonScore, target) || CanAppointRole(user, RoleJUDGE, target) {
			t.Errorf("%s obtained judge permissions", tc.role)
		}
	}
	if Allow(src, CapHackathonScore, target) {
		t.Fatal("organiser must not score without a judge role")
	}
	for _, r := range []Role{RoleJUDGE, RoleMENTOR, RoleCAMPUSREP, RoleFACULTY} {
		if !CanAppointRole(src, r, target) || CanAppointRole(src, r, Target{FestID: uuid.New(), DepartmentID: &a}) {
			t.Errorf("incorrect appointment scope for %s", r)
		}
	}
}
