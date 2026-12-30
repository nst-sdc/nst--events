package staffincidents

import (
	"testing"

	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func TestValidIncidentStatusAndSeverity(t *testing.T) {
	t.Parallel()
	for _, s := range []string{StatusOpen, StatusAcknowledged, StatusInProgress, StatusResolved, StatusClosed} {
		if !validStatus(s) {
			t.Errorf("expected status %q to be valid", s)
		}
	}
	if validStatus("DELETED") || validStatus("") {
		t.Error("expected invalid status to be rejected")
	}

	for _, sev := range []string{SevLow, SevMedium, SevHigh, SevCritical} {
		if !validSeverity(sev) {
			t.Errorf("expected severity %q to be valid", sev)
		}
	}
	if validSeverity("SEVERE") || validSeverity("") {
		t.Error("expected invalid severity to be rejected")
	}
}

func TestIncidentPermissions(t *testing.T) {
	t.Parallel()
	festID := uuid.New()
	deptA := uuid.New()
	deptB := uuid.New()
	evA := uuid.New()
	evB := uuid.New()

	tests := []struct {
		name       string
		subj       festauthz.Subject
		deptID     uuid.UUID
		eventID    *uuid.UUID
		wantManage bool
		wantReport bool
	}{
		{
			name: "SRC_1YR manages and reports across departments",
			subj: festauthz.Subject{Memberships: []festauthz.Membership{
				{FestID: festID, Role: festauthz.RoleSRC1YR},
			}},
			deptID:     deptB,
			wantManage: true,
			wantReport: true,
		},
		{
			name: "HEAD manages own department only",
			subj: festauthz.Subject{Memberships: []festauthz.Membership{
				{FestID: festID, Role: festauthz.RoleHEAD, DepartmentID: &deptA},
			}},
			deptID:     deptA,
			wantManage: true,
			wantReport: true,
		},
		{
			name: "HEAD blocked in another department",
			subj: festauthz.Subject{Memberships: []festauthz.Membership{
				{FestID: festID, Role: festauthz.RoleHEAD, DepartmentID: &deptA},
			}},
			deptID:     deptB,
			wantManage: false,
			wantReport: false,
		},
		{
			name: "SUBHEAD manages assigned event even across department",
			subj: festauthz.Subject{
				Memberships: []festauthz.Membership{
					{FestID: festID, Role: festauthz.RoleSUBHEAD, DepartmentID: &deptA},
				},
				Assignments: []festauthz.EventAssignment{{EventID: evB}},
			},
			deptID:     deptB,
			eventID:    &evB,
			wantManage: true,
			wantReport: true,
		},
		{
			name: "VOLUNTEER can report on assigned event but cannot manage",
			subj: festauthz.Subject{
				Memberships: []festauthz.Membership{
					{FestID: festID, Role: festauthz.RoleVOLUNTEER, DepartmentID: &deptA},
				},
				Assignments: []festauthz.EventAssignment{{EventID: evA}},
			},
			deptID:     deptA,
			eventID:    &evA,
			wantManage: false,
			wantReport: true,
		},
		{
			name: "VOLUNTEER cannot report without event assignment",
			subj: festauthz.Subject{
				Memberships: []festauthz.Membership{
					{FestID: festID, Role: festauthz.RoleVOLUNTEER, DepartmentID: &deptA},
				},
			},
			deptID:     deptA,
			eventID:    &evA,
			wantManage: false,
			wantReport: false,
		},
		{
			name: "VOLUNTEER cannot report festival-wide incident with nil event",
			subj: festauthz.Subject{
				Memberships: []festauthz.Membership{
					{FestID: festID, Role: festauthz.RoleVOLUNTEER, DepartmentID: &deptA},
				},
				Assignments: []festauthz.EventAssignment{{EventID: evA}},
			},
			deptID:     deptA,
			eventID:    nil,
			wantManage: false,
			wantReport: false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if got := canManageIncident(tc.subj, festID, tc.deptID, tc.eventID); got != tc.wantManage {
				t.Errorf("canManageIncident = %v, want %v", got, tc.wantManage)
			}
			if got := canReportIncident(tc.subj, festID, tc.deptID, tc.eventID); got != tc.wantReport {
				t.Errorf("canReportIncident = %v, want %v", got, tc.wantReport)
			}
		})
	}
}
