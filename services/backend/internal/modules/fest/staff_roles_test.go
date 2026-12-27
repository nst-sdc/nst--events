package fest

import (
	"testing"

	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func TestStaffRoleScope(t *testing.T) {
	other, tekron, unknown := uuid.New(), uuid.New(), uuid.New()
	subject := festauthz.Subject{
		Memberships: []festauthz.Membership{
			{FestID: other, Role: festauthz.RoleSRC2YR},
			{FestID: tekron, Role: festauthz.RoleVOLUNTEER},
		},
		Assignments: []festauthz.EventAssignment{{FestID: tekron, CanCheckIn: true}},
	}
	rows := []sqlc.ListUserFestRolesRow{{FestID: other}, {FestID: tekron}}
	roles, caps := staffRoleScope(rows, subject, &tekron)
	if len(roles) != 1 || roles[0].FestID != tekron || caps["fest.ops"] || !caps["checkin.perform"] {
		t.Fatalf("wrong festival scope: %v %v", roles, caps)
	}
	roles, caps = staffRoleScope(rows, subject, &unknown)
	if len(roles) != 0 || caps["fest.ops"] || caps["checkin.perform"] {
		t.Fatalf("unrelated festival included: %v %v", roles, caps)
	}
	roles, caps = staffRoleScope(rows, subject, nil)
	if len(roles) != 2 || !caps["fest.ops"] {
		t.Fatalf("legacy unfiltered response changed: %v %v", roles, caps)
	}
}
