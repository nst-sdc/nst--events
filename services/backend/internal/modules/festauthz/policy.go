// Package festauthz provides the single authoritative, default-deny staff
// authorization engine for Tekron 3.0's five-role organiser hierarchy.
//
// Organiser roles are resolved exclusively from live database rows in
// fest_members and event_staff. Platform administration (PLATFORM_ADMIN) is
// intentionally separate and never derived from organiser roles or academic year.
package festauthz

import (
	"context"
	"slices"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Role represents a canonical Tekron organiser role.
type Role string

// Fest staff role identifiers.
const (
	RoleSRC2YR    Role = "SRC_2YR"
	RoleSRC1YR    Role = "SRC_1YR"
	RoleHEAD      Role = "HEAD"
	RoleSUBHEAD   Role = "SUBHEAD"
	RoleVOLUNTEER Role = "VOLUNTEER"
	RoleJUDGE     Role = "JUDGE"
	RoleMENTOR    Role = "MENTOR"
	RoleFACULTY   Role = "FACULTY_COORDINATOR"
	RoleCAMPUSREP Role = "CAMPUS_REP"
)

// NormalizeRole maps persisted FestRole strings to canonical organiser roles.
// Legacy "SRC" maps strictly to SRC_1YR (never promoted to SRC_2YR).
func NormalizeRole(raw string) (Role, bool) {
	switch raw {
	case string(RoleSRC2YR):
		return RoleSRC2YR, true
	case string(RoleSRC1YR), "SRC":
		return RoleSRC1YR, true
	case string(RoleHEAD):
		return RoleHEAD, true
	case string(RoleSUBHEAD):
		return RoleSUBHEAD, true
	case string(RoleVOLUNTEER):
		return RoleVOLUNTEER, true
	case string(RoleJUDGE):
		return RoleJUDGE, true
	case string(RoleMENTOR):
		return RoleMENTOR, true
	case string(RoleFACULTY):
		return RoleFACULTY, true
	case string(RoleCAMPUSREP):
		return RoleCAMPUSREP, true
	default:
		return "", false
	}
}

// RoleRank returns the strict precedence order for choosing a primary role.
func RoleRank(r Role) int {
	switch r {
	case RoleSRC2YR:
		return 5
	case RoleSRC1YR:
		return 4
	case RoleHEAD:
		return 3
	case RoleSUBHEAD:
		return 2
	case RoleVOLUNTEER:
		return 1
	default:
		return 0
	}
}

// Capability identifies an explicit organiser action.
type Capability string

// Fest staff capability identifiers.
const (
	CapFestOps                 Capability = "fest.ops"
	CapDeptOps                 Capability = "dept.ops"
	CapChangeEventTimings      Capability = "event.change_timings"
	CapCreateEvent             Capability = "event.create"
	CapDeleteEvent             Capability = "event.delete"
	CapEditEventContent        Capability = "event.edit_content"
	CapViewPaymentStatus       Capability = "payment.view_status"
	CapViewRefundHistory       Capability = "refund.view_history"
	CapInitiateRefund          Capability = "refund.initiate"
	CapApproveRefund           Capability = "refund.approve_reject"
	CapManageRazorpay          Capability = "razorpay.manage"
	CapViewAuditLogs           Capability = "audit.view"
	CapManageSupportTickets    Capability = "support.manage"
	CapManageCMS               Capability = "cms.manage"
	CapManageDeptStaff         Capability = "staff.manage_dept"
	CapAppointSRC              Capability = "staff.appoint_src"
	CapAppointHEAD             Capability = "staff.appoint_head"
	CapAppointSUBHEAD          Capability = "staff.appoint_subhead"
	CapAppointVolunteer        Capability = "staff.appoint_volunteer"
	CapAppointHackathonRole    Capability = "staff.appoint_hackathon_role"
	CapCheckIn                 Capability = "checkin.perform"
	CapUndoCheckIn             Capability = "checkin.undo"
	CapManageSwag              Capability = "swag.manage"
	CapPublishResults          Capability = "results.publish"
	CapEmergencyAnnouncement   Capability = "announcement.emergency"
	CapOverrideDeptDecision    Capability = "dept.override_decision"
	CapResolveInterDeptDispute Capability = "dept.resolve_dispute"

	// Hackathon-specific capabilities.
	CapHackathonManageEdition  Capability = "hackathon.manage_edition"
	CapHackathonManageCampus   Capability = "hackathon.manage_campus"
	CapHackathonDirectEntry    Capability = "hackathon.approve_direct_entry"
	CapHackathonViewSubmits    Capability = "hackathon.view_submissions"
	CapHackathonAssignJudges   Capability = "hackathon.assign_judges"
	CapHackathonScore          Capability = "hackathon.score_submission"
	CapHackathonViewAllScores  Capability = "hackathon.view_all_scores"
	CapHackathonPublishResult  Capability = "hackathon.publish_shortlist"
	CapHackathonControlTimer   Capability = "hackathon.control_phase_timer"
	CapHackathonManageMeals    Capability = "hackathon.manage_meals"
	CapHackathonMentorQueue    Capability = "hackathon.manage_mentor_queue"
	CapHackathonWinnerLogistic Capability = "hackathon.verify_winner_logistics"
	CapHackathonRepReport      Capability = "hackathon.submit_rep_report"
	CapHackathonBroadcast      Capability = "hackathon.broadcast"
)

// Membership represents one active fest_members row loaded from PostgreSQL.
type Membership struct {
	FestID              uuid.UUID
	Role                Role
	DepartmentID        *uuid.UUID
	CanManageVolunteers bool
	CanCheckinDept      bool
	CanSwagDept         bool
}

// EventAssignment represents one active event_staff row loaded from PostgreSQL.
type EventAssignment struct {
	EventID      uuid.UUID
	FestID       uuid.UUID
	DepartmentID *uuid.UUID
	CanCheckIn   bool
	CanSwag      bool
}

// Subject holds a caller's authoritative database-backed organiser memberships.
type Subject struct {
	UserID      uuid.UUID
	Memberships []Membership
	Assignments []EventAssignment
}

// Target describes the optional resource scope of a capability check.
type Target struct {
	FestID       uuid.UUID
	DepartmentID *uuid.UUID
	EventID      uuid.UUID
	TargetRole   Role // used for CapAppoint* checks
}

// LoadSubject queries live active fest_members and event_staff rows for userID.
func LoadSubject(ctx context.Context, tx pgx.Tx, userID uuid.UUID) (Subject, error) {
	subj := Subject{UserID: userID}

	rows, err := tx.Query(ctx, `
		SELECT fest_id, fest_role::text, department_id,
		       can_manage_volunteers, can_checkin_dept, can_swag_dept
		FROM fest_members
		WHERE user_id = $1 AND active = true
	`, userID)
	if err != nil {
		return subj, err
	}
	for rows.Next() {
		var m Membership
		var rawRole string
		if sErr := rows.Scan(&m.FestID, &rawRole, &m.DepartmentID, &m.CanManageVolunteers, &m.CanCheckinDept, &m.CanSwagDept); sErr != nil {
			rows.Close()
			return subj, sErr
		}
		if r, ok := NormalizeRole(rawRole); ok {
			m.Role = r
			subj.Memberships = append(subj.Memberships, m)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return subj, err
	}

	arows, err := tx.Query(ctx, `
		SELECT es.event_id, e.fest_id, e.department_id, es.can_checkin, es.can_swag
		FROM event_staff es
		JOIN events e ON e.id = es.event_id
		WHERE es.user_id = $1 AND es.active = true AND (es.expires_at IS NULL OR es.expires_at > now()) AND e.deleted_at IS NULL
	`, userID)
	if err != nil {
		return subj, err
	}
	for arows.Next() {
		var a EventAssignment
		if sErr := arows.Scan(&a.EventID, &a.FestID, &a.DepartmentID, &a.CanCheckIn, &a.CanSwag); sErr != nil {
			arows.Close()
			return subj, sErr
		}
		subj.Assignments = append(subj.Assignments, a)
	}
	arows.Close()
	return subj, arows.Err()
}

// AllowTekronScan narrows festival-wide permissions to an active explicit assignment.
// LoadSubject excludes expired grants and inactive memberships.
func AllowTekronScan(s Subject, t Target) bool {
	if t.FestID == uuid.Nil || t.EventID == uuid.Nil {
		return false
	}
	for _, m := range s.Memberships {
		if m.FestID == t.FestID {
			return slices.ContainsFunc(s.Assignments, func(a EventAssignment) bool { return a.FestID == t.FestID && a.EventID == t.EventID && a.CanCheckIn })
		}
	}
	return false
}

// Allow evaluates the authoritative Milestone 7 matrix with default-deny semantics.
func Allow(s Subject, capability Capability, t Target) bool {
	// Hard-forbidden capabilities for ALL organiser roles (including SRC_2YR).
	switch capability {
	case CapCreateEvent, CapDeleteEvent, CapEditEventContent,
		CapInitiateRefund, CapApproveRefund, CapManageRazorpay:
		return false
	}

	for _, m := range s.Memberships {
		if t.FestID != uuid.Nil && m.FestID != t.FestID {
			continue
		}
		if allowMembership(m, capability, t) {
			return true
		}
	}

	// Event-level assignments (for VOLUNTEER and explicitly assigned SUBHEAD).
	if t.EventID != uuid.Nil {
		for _, a := range s.Assignments {
			if a.EventID != t.EventID {
				continue
			}
			if t.FestID != uuid.Nil && a.FestID != t.FestID {
				continue
			}
			switch capability {
			case CapCheckIn:
				if a.CanCheckIn {
					return true
				}
			case CapUndoCheckIn:
				if a.CanCheckIn && hasRoleInFest(s, a.FestID, RoleSUBHEAD) {
					return true
				}
			case CapManageSwag:
				if a.CanSwag {
					return true
				}
			case CapDeptOps:
				return true
			}
		}
	}
	return false
}

func allowMembership(m Membership, capability Capability, t Target) bool {
	sameDept := m.DepartmentID != nil && t.DepartmentID != nil && *m.DepartmentID == *t.DepartmentID

	switch capability {
	// Explicit global-access exceptions: SRC_2YR, SRC_1YR, HEAD, SUBHEAD.
	case CapViewAuditLogs, CapManageSupportTickets, CapViewRefundHistory:
		return slices.Contains([]Role{RoleSRC2YR, RoleSRC1YR, RoleHEAD, RoleSUBHEAD}, m.Role)

	// Fest-wide CMS: SRC_2YR, SRC_1YR, HEAD.
	case CapManageCMS:
		return slices.Contains([]Role{RoleSRC2YR, RoleSRC1YR, RoleHEAD}, m.Role)

	// Fest-wide operational & emergency announcements: SRC_2YR, SRC_1YR.
	case CapFestOps, CapEmergencyAnnouncement:
		return m.Role == RoleSRC2YR || m.Role == RoleSRC1YR

	// Seniority-exclusive SRC_2YR capabilities.
	case CapOverrideDeptDecision, CapResolveInterDeptDispute, CapAppointSRC, CapAppointHEAD:
		return m.Role == RoleSRC2YR

	// Department operational scope.
	case CapDeptOps:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		return (m.Role == RoleHEAD || m.Role == RoleSUBHEAD) && sameDept

	// Event timing changes: SRC_2YR/SRC_1YR all, HEAD own dept.
	case CapChangeEventTimings:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		return m.Role == RoleHEAD && sameDept

	// Payment status: SRC_2YR/SRC_1YR all, HEAD own dept.
	case CapViewPaymentStatus:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		return m.Role == RoleHEAD && sameDept

	// Publish final results: SRC_2YR/SRC_1YR all, HEAD own dept.
	case CapPublishResults:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		return m.Role == RoleHEAD && sameDept

	// Staff management within department/fest scope.
	case CapManageDeptStaff:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		if m.Role == RoleHEAD && sameDept {
			return true
		}
		return m.Role == RoleSUBHEAD && m.CanManageVolunteers && sameDept

	// Appoint/remove hackathon-specific roles (JUDGE, MENTOR, FACULTY_COORDINATOR, CAMPUS_REP): SRC_2YR & SRC_1YR.
	case CapAppointHackathonRole:
		return m.Role == RoleSRC2YR || m.Role == RoleSRC1YR

	// Appoint/remove SUBHEAD: SRC_2YR all, HEAD own dept.
	case CapAppointSUBHEAD:
		if m.Role == RoleSRC2YR {
			return true
		}
		return m.Role == RoleHEAD && sameDept

	// Appoint/remove VOLUNTEER: SRC_2YR/SRC_1YR all, HEAD own dept, SUBHEAD own dept if delegated.
	case CapAppointVolunteer:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		if m.Role == RoleHEAD && sameDept {
			return true
		}
		return m.Role == RoleSUBHEAD && m.CanManageVolunteers && sameDept

	// Check-in & undo check-in: SRC_2YR/SRC_1YR all, HEAD own dept, SUBHEAD own dept if delegated.
	case CapCheckIn, CapUndoCheckIn:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		if m.Role == RoleHEAD && sameDept {
			return true
		}
		return m.Role == RoleSUBHEAD && m.CanCheckinDept && sameDept

	// Swag distribution: SRC_2YR/SRC_1YR all, HEAD own dept, SUBHEAD own dept if delegated.
	case CapManageSwag:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		if m.Role == RoleHEAD && sameDept {
			return true
		}
		return m.Role == RoleSUBHEAD && m.CanSwagDept && sameDept

	// Hackathon central capabilities.
	case CapHackathonManageEdition, CapHackathonDirectEntry, CapHackathonWinnerLogistic:
		return m.Role == RoleSRC2YR || m.Role == RoleSRC1YR
	case CapHackathonManageCampus, CapHackathonAssignJudges, CapHackathonPublishResult, CapHackathonBroadcast:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		return m.Role == RoleHEAD && sameDept
	case CapHackathonViewSubmits, CapHackathonViewAllScores:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		return sameDept && slices.Contains([]Role{RoleHEAD, RoleCAMPUSREP, RoleFACULTY}, m.Role)
	case CapHackathonControlTimer:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		return sameDept && (m.Role == RoleHEAD || m.Role == RoleSUBHEAD)
	case CapHackathonManageMeals:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		return sameDept && (m.Role == RoleHEAD || m.Role == RoleSUBHEAD || m.Role == RoleVOLUNTEER)
	case CapHackathonMentorQueue:
		if m.Role == RoleSRC2YR || m.Role == RoleSRC1YR {
			return true
		}
		return sameDept && (m.Role == RoleMENTOR || m.Role == RoleHEAD || m.Role == RoleSUBHEAD)
	case CapHackathonScore:
		// Strict separation of duties: organisers cannot score unless explicitly holding JUDGE.
		return m.Role == RoleJUDGE
	case CapHackathonRepReport:
		return sameDept && (m.Role == RoleCAMPUSREP)

	default:
		return false
	}
}

// CanAppointRole checks whether s may appoint or remove targetRole within target.
func CanAppointRole(s Subject, targetRole Role, t Target) bool {
	switch targetRole {
	case RoleSRC2YR, RoleSRC1YR:
		return Allow(s, CapAppointSRC, t)
	case RoleHEAD:
		return Allow(s, CapAppointHEAD, t)
	case RoleSUBHEAD:
		return Allow(s, CapAppointSUBHEAD, t)
	case RoleJUDGE, RoleMENTOR, RoleFACULTY, RoleCAMPUSREP:
		return t.DepartmentID != nil && Allow(s, CapAppointHackathonRole, t)
	case RoleVOLUNTEER:
		return Allow(s, CapAppointVolunteer, t)
	default:
		return false
	}
}

func hasRoleInFest(s Subject, festID uuid.UUID, role Role) bool {
	for _, m := range s.Memberships {
		if m.FestID == festID && m.Role == role {
			return true
		}
	}
	return false
}

// CapabilitySnapshot returns the flat capability map exposed to the staff UI.
// UI visibility only — never treated as security enforcement.
func CapabilitySnapshot(s Subject, festID uuid.UUID) map[string]bool {
	t := Target{FestID: festID}
	allCaps := []Capability{
		CapFestOps, CapChangeEventTimings, CapCreateEvent, CapDeleteEvent,
		CapEditEventContent, CapViewPaymentStatus, CapViewRefundHistory,
		CapInitiateRefund, CapApproveRefund, CapManageRazorpay, CapViewAuditLogs,
		CapManageSupportTickets, CapManageCMS, CapAppointSRC, CapAppointHEAD,
		CapAppointHackathonRole,
		CapEmergencyAnnouncement, CapOverrideDeptDecision, CapResolveInterDeptDispute,
		CapHackathonManageEdition, CapHackathonManageCampus, CapHackathonDirectEntry,
		CapHackathonViewSubmits, CapHackathonAssignJudges, CapHackathonScore,
		CapHackathonViewAllScores, CapHackathonPublishResult, CapHackathonControlTimer,
		CapHackathonManageMeals, CapHackathonMentorQueue, CapHackathonWinnerLogistic,
		CapHackathonRepReport, CapHackathonBroadcast,
	}
	out := make(map[string]bool, len(allCaps))
	for _, c := range allCaps {
		out[string(c)] = Allow(s, c, t)
	}
	// Department-scoped capabilities: true if the user holds the role for any dept in this fest.
	for _, m := range s.Memberships {
		if festID != uuid.Nil && m.FestID != festID {
			continue
		}
		dt := Target{FestID: m.FestID, DepartmentID: m.DepartmentID}
		for _, c := range []Capability{
			CapDeptOps, CapChangeEventTimings, CapViewPaymentStatus, CapPublishResults,
			CapManageDeptStaff, CapAppointSUBHEAD, CapAppointVolunteer,
			CapCheckIn, CapUndoCheckIn, CapManageSwag, CapHackathonManageCampus, CapHackathonAssignJudges, CapHackathonPublishResult, CapHackathonBroadcast, CapHackathonViewSubmits, CapHackathonViewAllScores, CapHackathonControlTimer, CapHackathonManageMeals, CapHackathonMentorQueue, CapHackathonRepReport,
		} {
			if Allow(s, c, dt) {
				out[string(c)] = true
			}
		}
	}
	// Event-assignment-scoped flags for VOLUNTEER / SUBHEAD.
	for _, a := range s.Assignments {
		if festID != uuid.Nil && a.FestID != festID {
			continue
		}
		if a.CanCheckIn {
			out[string(CapCheckIn)] = true
			out["checkin.assigned"] = true
		}
		if a.CanSwag {
			out[string(CapManageSwag)] = true
		}
	}
	return out
}

// AssignedToEvent requires an active assignment in the target department.
func AssignedToEvent(ctx context.Context, tx pgx.Tx, festID uuid.UUID, deptID, eventID *uuid.UUID, userID uuid.UUID) (bool, error) {
	if eventID == nil {
		return true, nil
	}
	var ok bool
	err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM events e JOIN event_staff a ON a.event_id=e.id
        WHERE e.id=$1 AND e.fest_id=$2 AND e.department_id=$3 AND e.deleted_at IS NULL AND a.user_id=$4 AND a.active AND (a.expires_at IS NULL OR a.expires_at>now()))`,
		eventID, festID, deptID, userID).Scan(&ok)
	return ok, err
}
