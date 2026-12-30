package fest

import (
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func TestRosterChangeValidation(t *testing.T) {
	id := uuid.New()
	for _, tc := range []struct {
		action, role, revision, reason string
		ok                             bool
	}{
		{"REMOVE", "", "3", "Shift completed", true}, {"REPLACE", "HEAD", "1", "New lead", true}, {"REVOKE_ALL", "", "4", "Departed", true},
		{"REPLACE", "", "3", "Missing role", false}, {"REMOVE", "HEAD", "3", "Conflicting action", false}, {"REMOVE", "", "", "Missing revision", false},
		{"REVOKE_ALL", "", "2", "  x ", false}, {"REVOKE_ALL", "", "2", strings.Repeat("a", 501), false}, {"OTHER", "", "3", "Unknown", false},
	} {
		change := rosterChange{FestID: id, Action: tc.action, Revision: tc.revision, Reason: tc.reason, Role: tc.role}
		if change.valid() != tc.ok {
			t.Errorf("unexpected validation for %s %s (%s)", tc.action, tc.role, tc.revision)
		}
	}
}
func TestScannerRequiresMembershipAndExplicitAssignment(t *testing.T) {
	target := festauthz.Target{FestID: uuid.New(), EventID: uuid.New()}
	for _, role := range []festauthz.Role{festauthz.RoleSRC2YR, festauthz.RoleHEAD, festauthz.RoleSUBHEAD, festauthz.RoleVOLUNTEER} {
		subject := festauthz.Subject{Memberships: []festauthz.Membership{{Role: role, FestID: target.FestID, CanCheckinDept: true}}}
		if festauthz.AllowTekronScan(subject, target) {
			t.Errorf("%s inherited scanner", role)
		}
		subject.Assignments = []festauthz.EventAssignment{{FestID: target.FestID, EventID: target.EventID, CanSwag: true}}
		if festauthz.AllowTekronScan(subject, target) {
			t.Errorf("%s kit-only grant allowed entry", role)
		}
		subject.Assignments[0].CanCheckIn = true
		if !festauthz.AllowTekronScan(subject, target) {
			t.Errorf("%s explicit assignment denied", role)
		}
		if festauthz.AllowTekronScan(subject, festauthz.Target{FestID: target.FestID, EventID: uuid.New()}) {
			t.Error("wrong gate allowed")
		}
		subject.Memberships = nil
		if festauthz.AllowTekronScan(subject, target) {
			t.Error("inactive membership allowed")
		}
	}
}
func BenchmarkTekronScan(b *testing.B) {
	target := festauthz.Target{FestID: uuid.New(), EventID: uuid.New()}
	subject := festauthz.Subject{Memberships: []festauthz.Membership{{Role: festauthz.RoleHEAD, FestID: target.FestID}}, Assignments: make([]festauthz.EventAssignment, 16)}
	subject.Assignments[15] = festauthz.EventAssignment{FestID: target.FestID, EventID: target.EventID, CanCheckIn: true}
	b.ReportAllocs()
	for b.Loop() {
		if !festauthz.AllowTekronScan(subject, target) {
			b.Fatal("assignment denied")
		}
	}
}
