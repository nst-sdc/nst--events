package festauthz

import (
	"testing"

	"github.com/google/uuid"
)

func TestAuthoritativePermissionMatrix(t *testing.T) {
	festID := uuid.New()
	deptA := uuid.New()
	deptB := uuid.New()
	evA := uuid.New()
	evB := uuid.New()

	src2 := Subject{Memberships: []Membership{{FestID: festID, Role: RoleSRC2YR}}}
	src1 := Subject{Memberships: []Membership{{FestID: festID, Role: RoleSRC1YR}}}
	legacySRC := func() Subject {
		r, ok := NormalizeRole("SRC")
		if !ok || r != RoleSRC1YR {
			t.Fatalf("legacy SRC must normalize to SRC_1YR, got %q (ok=%v)", r, ok)
		}
		return Subject{Memberships: []Membership{{FestID: festID, Role: r}}}
	}()
	headA := Subject{Memberships: []Membership{{FestID: festID, Role: RoleHEAD, DepartmentID: &deptA}}}
	subA := Subject{Memberships: []Membership{{FestID: festID, Role: RoleSUBHEAD, DepartmentID: &deptA}}}
	subADelegated := Subject{Memberships: []Membership{{FestID: festID, Role: RoleSUBHEAD, DepartmentID: &deptA, CanManageVolunteers: true, CanCheckinDept: true, CanSwagDept: true}}}
	volCheckin := Subject{
		Memberships: []Membership{{FestID: festID, Role: RoleVOLUNTEER}},
		Assignments: []EventAssignment{{EventID: evA, FestID: festID, DepartmentID: &deptA, CanCheckIn: true, CanSwag: false}},
	}
	volNoCheckin := Subject{
		Memberships: []Membership{{FestID: festID, Role: RoleVOLUNTEER}},
		Assignments: []EventAssignment{{EventID: evA, FestID: festID, DepartmentID: &deptA, CanCheckIn: false, CanSwag: true}},
	}

	tgtDeptA := Target{FestID: festID, DepartmentID: &deptA, EventID: evA}
	tgtDeptB := Target{FestID: festID, DepartmentID: &deptB, EventID: evB}

	// Hard-forbidden for ALL organiser roles including SRC_2YR.
	for _, s := range []Subject{src2, src1, headA, subADelegated, volCheckin} {
		for _, c := range []Capability{
			CapCreateEvent, CapDeleteEvent, CapEditEventContent,
			CapInitiateRefund, CapApproveRefund, CapManageRazorpay,
		} {
			if Allow(s, c, tgtDeptA) {
				t.Fatalf("capability %s MUST be denied for all organiser roles", c)
			}
		}
	}

	// Legacy SRC maps strictly to SRC_1YR (never SRC_2YR).
	if Allow(legacySRC, CapAppointSRC, tgtDeptA) || Allow(legacySRC, CapOverrideDeptDecision, tgtDeptA) {
		t.Fatalf("legacy SRC must not inherit SRC_2YR privileges")
	}

	checks := []struct {
		name string
		s    Subject
		c    Capability
		tgt  Target
		want bool
	}{
		{"SRC_2YR appoint SRC", src2, CapAppointSRC, tgtDeptA, true},
		{"SRC_2YR appoint HEAD", src2, CapAppointHEAD, tgtDeptA, true},
		{"SRC_2YR override dept", src2, CapOverrideDeptDecision, tgtDeptA, true},
		{"SRC_2YR resolve dispute", src2, CapResolveInterDeptDispute, tgtDeptA, true},
		{"SRC_1YR cannot appoint SRC", src1, CapAppointSRC, tgtDeptA, false},
		{"SRC_1YR cannot appoint HEAD", src1, CapAppointHEAD, tgtDeptA, false},
		{"SRC_1YR cannot appoint SUBHEAD", src1, CapAppointSUBHEAD, tgtDeptA, false},
		{"SRC_1YR cannot override dept", src1, CapOverrideDeptDecision, tgtDeptA, false},
		{"SRC_1YR can appoint volunteer", src1, CapAppointVolunteer, tgtDeptA, true},
		{"SRC_1YR emergency announcement", src1, CapEmergencyAnnouncement, tgtDeptA, true},
		{"SRC_1YR change timings any dept", src1, CapChangeEventTimings, tgtDeptB, true},
		{"HEAD own dept timings", headA, CapChangeEventTimings, tgtDeptA, true},
		{"HEAD other dept timings denied", headA, CapChangeEventTimings, tgtDeptB, false},
		{"HEAD own dept payments", headA, CapViewPaymentStatus, tgtDeptA, true},
		{"HEAD other dept payments denied", headA, CapViewPaymentStatus, tgtDeptB, false},
		{"HEAD global CMS", headA, CapManageCMS, Target{FestID: festID}, true},
		{"HEAD global audit", headA, CapViewAuditLogs, tgtDeptB, true},
		{"HEAD global support", headA, CapManageSupportTickets, tgtDeptB, true},
		{"HEAD global refund history", headA, CapViewRefundHistory, tgtDeptB, true},
		{"HEAD appoint SUBHEAD own dept", headA, CapAppointSUBHEAD, tgtDeptA, true},
		{"HEAD appoint SUBHEAD other dept denied", headA, CapAppointSUBHEAD, tgtDeptB, false},
		{"HEAD no emergency announcement", headA, CapEmergencyAnnouncement, tgtDeptA, false},
		{"SUBHEAD global audit", subA, CapViewAuditLogs, tgtDeptB, true},
		{"SUBHEAD global support", subA, CapManageSupportTickets, tgtDeptB, true},
		{"SUBHEAD global refund history", subA, CapViewRefundHistory, tgtDeptB, true},
		{"SUBHEAD no CMS", subA, CapManageCMS, Target{FestID: festID}, false},
		{"SUBHEAD no payments", subA, CapViewPaymentStatus, tgtDeptA, false},
		{"SUBHEAD no timings", subA, CapChangeEventTimings, tgtDeptA, false},
		{"SUBHEAD no volunteer mgmt without delegation", subA, CapAppointVolunteer, tgtDeptA, false},
		{"SUBHEAD volunteer mgmt with delegation", subADelegated, CapAppointVolunteer, tgtDeptA, true},
		{"SUBHEAD delegated cannot cross dept", subADelegated, CapAppointVolunteer, tgtDeptB, false},
		{"SUBHEAD delegated checkin own dept", subADelegated, CapCheckIn, tgtDeptA, true},
		{"VOLUNTEER no audit", volCheckin, CapViewAuditLogs, tgtDeptA, false},
		{"VOLUNTEER no support", volCheckin, CapManageSupportTickets, tgtDeptA, false},
		{"VOLUNTEER no refund history", volCheckin, CapViewRefundHistory, tgtDeptA, false},
		{"VOLUNTEER no payments", volCheckin, CapViewPaymentStatus, tgtDeptA, false},
		{"VOLUNTEER can_checkin=true on evA", volCheckin, CapCheckIn, tgtDeptA, true},
		{"VOLUNTEER can_checkin=true denied on evB", volCheckin, CapCheckIn, tgtDeptB, false},
		{"VOLUNTEER cannot undo checkin", volCheckin, CapUndoCheckIn, tgtDeptA, false},
		{"VOLUNTEER can_checkin=false denied", volNoCheckin, CapCheckIn, tgtDeptA, false},
		{"VOLUNTEER can_swag=true on evA", volNoCheckin, CapManageSwag, tgtDeptA, true},
	}

	for _, tc := range checks {
		t.Run(tc.name, func(t *testing.T) {
			if got := Allow(tc.s, tc.c, tc.tgt); got != tc.want {
				t.Fatalf("Allow(%s) = %v, want %v", tc.name, got, tc.want)
			}
		})
	}
}
