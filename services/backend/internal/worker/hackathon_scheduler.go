package worker

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
)

// HackathonSchedule describes the time boundaries that govern automatic transitions for one campus.
type HackathonSchedule struct {
	EditionActive       bool
	AutoAdvance         bool
	CurrentPhase        string
	RegState            string
	RegOpensAt          *time.Time
	RegClosesAt         *time.Time
	R1OpensAt           *time.Time
	R1ClosesAt          *time.Time
	R1EvalOpensAt       *time.Time
	HackathonStartsAt   *time.Time
	HackathonEndsAt     *time.Time
	PhaseEndsAt         *time.Time
	HasActiveLateOver   bool
	HasFinalExtension   bool
	R1SubmittedCount    int
	FinalSubmittedCount int
}

// HackathonDecision is the idempotent next automatic action calculated from a schedule snapshot.
type HackathonDecision struct {
	NextRegState string
	NextPhase    string
	PhaseEndsAt  *time.Time
	LockRound1   bool
	LockRound2   bool
	Reason       string
}

// The campus event also includes check-in, briefing, demos and judging.
// The development window allows eight hours plus thirty minutes to upload.
func submissionDeadline(s HackathonSchedule) *time.Time {
	deadline := s.HackathonEndsAt
	if s.CurrentPhase == "HACKING" || s.CurrentPhase == "FINAL_SUBMISSION" {
		if s.PhaseEndsAt != nil && (deadline == nil || s.PhaseEndsAt.Before(*deadline)) {
			deadline = s.PhaseEndsAt
		}
	}
	if s.HackathonStartsAt != nil {
		end := s.HackathonStartsAt.Add(510 * time.Minute)
		if deadline == nil || end.Before(*deadline) {
			return &end
		}
	}
	return deadline
}

// NextHackathonDecision computes the single safest forward-only automatic transition for a campus.
// It is pure and deterministic so unit tests can exercise every boundary without a database.
func NextHackathonDecision(s HackathonSchedule, now time.Time) HackathonDecision {
	var d HackathonDecision
	if !s.EditionActive || !s.AutoAdvance {
		return d
	}

	// 1. Sync event registration state from the edition registration window.
	if s.RegOpensAt != nil && s.RegClosesAt != nil {
		if !now.Before(*s.RegClosesAt) && s.RegState != "CLOSED" && s.RegState != "CANCELLED" {
			d.NextRegState = "CLOSED"
		} else if !now.Before(*s.RegOpensAt) && now.Before(*s.RegClosesAt) && s.RegState == "SCHEDULED" {
			d.NextRegState = "OPEN"
		}
	}

	// 2. Lock submissions automatically after their cutoff (respecting active late overrides).
	if s.R1ClosesAt != nil && !now.Before(*s.R1ClosesAt) && !s.HasActiveLateOver {
		d.LockRound1 = true
	}
	deadline := submissionDeadline(s)
	if deadline != nil && !now.Before(*deadline) && !s.HasFinalExtension {
		d.LockRound2 = true
	}

	// 3. Strictly forward-only campus phase transitions.
	switch s.CurrentPhase {
	case "REGISTRATION":
		if s.R1OpensAt != nil && !now.Before(*s.R1OpensAt) {
			d.NextPhase = "R1_SUBMISSION"
			d.PhaseEndsAt = s.R1ClosesAt
			d.Reason = "auto: r1_opens_at reached"
		}
	case "R1_SUBMISSION":
		if s.R1EvalOpensAt != nil && !now.Before(*s.R1EvalOpensAt) && !s.HasActiveLateOver && s.R1SubmittedCount > 0 {
			d.NextPhase = "R1_EVAL"
			d.Reason = "auto: r1_eval_opens_at reached"
		}
	case "PS_BRIEFING":
		if s.HackathonStartsAt != nil && !now.Before(*s.HackathonStartsAt) && (s.PhaseEndsAt == nil || !now.Before(*s.PhaseEndsAt)) && deadline != nil && now.Before(*deadline) {
			d.NextPhase = "HACKING"
			d.PhaseEndsAt = deadline
			d.Reason = "auto: hackathon_starts_at reached"
		}
	case "HACKING", "FINAL_SUBMISSION":
		if d.LockRound2 && s.FinalSubmittedCount > 0 {
			d.NextPhase = "DEMOS"
			d.Reason = "auto: hackathon_ends_at reached"
		}
	}

	return d
}

// HackathonAutomationResult summarizes actions performed in a single scheduler sweep.
type HackathonAutomationResult struct {
	LockedR1        int
	LockedR2        int
	RegSynced       int
	PhaseAdvanced   int
	SkippedForLock  bool
	EvaluatedCampus int
}

const hackathonSchedulerLockKey int64 = 7_941_202_601

// RunHackathonAutomation executes one idempotent, advisory-locked sweep across all active
// auto-advancing hackathon editions. Safe to call concurrently from multiple replicas.
func RunHackathonAutomation(
	ctx context.Context,
	qtxFactory func(context.Context, func(pgx.Tx, *sqlc.Queries) error) error,
	now time.Time,
	logger *slog.Logger,
) (HackathonAutomationResult, error) {
	var res HackathonAutomationResult
	if qtxFactory == nil {
		return res, nil
	}

	err := qtxFactory(ctx, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var locked bool
		if err := tx.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock($1)`, hackathonSchedulerLockKey).Scan(&locked); err != nil {
			return fmt.Errorf("acquire hackathon scheduler lock: %w", err)
		}
		if !locked {
			res.SkippedForLock = true
			return nil
		}

		type campusRow struct {
			EditionID uuid.UUID
			CampusID  uuid.UUID
			EventID   uuid.UUID
			Schedule  HackathonSchedule
		}

		rows, err := tx.Query(ctx, `
			SELECT
				e.id, c.id, c.event_id,
				e.status = 'ACTIVE', e.auto_advance, c.current_phase, ev.registration_state::text,
				e.reg_opens_at, e.reg_closes_at, e.r1_opens_at, e.r1_closes_at, e.r1_eval_opens_at,
				c.hackathon_starts_at, c.hackathon_ends_at,c.phase_ends_at,
				EXISTS (
					SELECT 1 FROM hackathon_submissions s
					WHERE s.campus_id = c.id AND s.round = 'ROUND_1_PPT'
					  AND s.status='DRAFT' AND s.late_allowed_until > $1
				) AS has_late_override,
                EXISTS (SELECT FROM hackathon_submissions s WHERE s.campus_id=c.id
                 AND s.round='ROUND_2_FINAL' AND s.status='DRAFT' AND s.late_allowed_until>$1),
				(SELECT count(*)::int FROM hackathon_submissions s WHERE s.campus_id = c.id AND s.round = 'ROUND_1_PPT' AND s.status IN ('SUBMITTED','LOCKED','LATE')) AS r1_count,
				(SELECT count(*)::int FROM hackathon_submissions s WHERE s.campus_id = c.id AND s.round = 'ROUND_2_FINAL' AND s.status IN ('SUBMITTED','LOCKED','LATE')) AS final_count
			FROM hackathon_editions e
			JOIN hackathon_campuses c ON c.edition_id = e.id
			JOIN events ev ON ev.id = c.event_id AND ev.deleted_at IS NULL
			WHERE e.status = 'ACTIVE' AND e.auto_advance = true
		`, now)
		if err != nil {
			return fmt.Errorf("query hackathon schedules: %w", err)
		}
		campuses := make([]campusRow, 0, 8)
		for rows.Next() {
			var r campusRow
			if err := rows.Scan(
				&r.EditionID, &r.CampusID, &r.EventID,
				&r.Schedule.EditionActive, &r.Schedule.AutoAdvance, &r.Schedule.CurrentPhase, &r.Schedule.RegState,
				&r.Schedule.RegOpensAt, &r.Schedule.RegClosesAt, &r.Schedule.R1OpensAt, &r.Schedule.R1ClosesAt, &r.Schedule.R1EvalOpensAt,
				&r.Schedule.HackathonStartsAt, &r.Schedule.HackathonEndsAt, &r.Schedule.PhaseEndsAt,
				&r.Schedule.HasActiveLateOver, &r.Schedule.HasFinalExtension, &r.Schedule.R1SubmittedCount, &r.Schedule.FinalSubmittedCount,
			); err != nil {
				rows.Close()
				return fmt.Errorf("scan hackathon schedule: %w", err)
			}
			campuses = append(campuses, r)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}

		res.EvaluatedCampus = len(campuses)
		for _, c := range campuses {
			d := NextHackathonDecision(c.Schedule, now)

			// Keep event registration window mirrored to the edition window.
			if c.Schedule.RegOpensAt != nil && c.Schedule.RegClosesAt != nil {
				tag, err := tx.Exec(ctx, `
					UPDATE events
					SET registration_start_time = $2,
					    registration_end_time = $3,
					    registration_state = CASE WHEN $4 <> '' THEN ($4::text)::"TekronRegState" ELSE registration_state END,
					    updated_at = $5
					WHERE id = $1 AND registration_state::text=$6
					  AND (registration_start_time IS DISTINCT FROM $2 OR registration_end_time IS DISTINCT FROM $3
					       OR ($4 <> '' AND registration_state::text IS DISTINCT FROM $4))
				`, c.EventID, c.Schedule.RegOpensAt, c.Schedule.RegClosesAt, d.NextRegState, now, c.Schedule.RegState)
				if err != nil {
					return fmt.Errorf("sync hackathon event registration window: %w", err)
				}
				if tag.RowsAffected() > 0 {
					res.RegSynced++
				}
			}

			if d.LockRound1 {
				tag, err := tx.Exec(ctx, `
					UPDATE hackathon_submissions
					SET status = 'LOCKED', locked_at = COALESCE(locked_at, $2), updated_at = $2
					WHERE campus_id = $1 AND round = 'ROUND_1_PPT' AND status = 'SUBMITTED'
				`, c.CampusID, now)
				if err != nil {
					return fmt.Errorf("lock round 1 submissions: %w", err)
				}
				res.LockedR1 += int(tag.RowsAffected())
			}

			if d.LockRound2 {
				tag, err := tx.Exec(ctx, `
					UPDATE hackathon_submissions
					SET status = 'LOCKED', locked_at = COALESCE(locked_at, $2), updated_at = $2
					WHERE campus_id = $1 AND round = 'ROUND_2_FINAL' AND status = 'SUBMITTED'
				`, c.CampusID, now)
				if err != nil {
					return fmt.Errorf("lock round 2 submissions: %w", err)
				}
				res.LockedR2 += int(tag.RowsAffected())
			}

			if d.NextPhase != "" && d.NextPhase != c.Schedule.CurrentPhase {
				if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text,4))`, c.CampusID.String()); err != nil {
					return fmt.Errorf("lock campus schedule: %w", err)
				}
				tag, err := tx.Exec(ctx, `
					UPDATE hackathon_campuses
					SET current_phase = $2,
					    phase_started_at = $3,
					    phase_ends_at = $4,
					    updated_at = $3
					WHERE id = $1 AND current_phase = $5 AND NOT EXISTS (
 SELECT FROM hackathon_submissions s WHERE s.campus_id=$1 AND s.status='DRAFT'
 AND s.late_allowed_until>clock_timestamp() AND ((s.round='ROUND_2_FINAL' AND $2='DEMOS') OR (s.round='ROUND_1_PPT' AND $2='R1_EVAL')))
				`, c.CampusID, d.NextPhase, now, d.PhaseEndsAt, c.Schedule.CurrentPhase)
				if err != nil {
					return fmt.Errorf("auto-advance campus phase: %w", err)
				}
				if tag.RowsAffected() > 0 {
					res.PhaseAdvanced++
					if _, err := tx.Exec(ctx, `
						INSERT INTO audit_logs (action, entity_type, entity_id, previous_state, new_state)
						VALUES ('HACKATHON_AUTO_TRANSITION', 'HACKATHON_CAMPUS', $1,
						        jsonb_build_object('phase', $2::text),
						        jsonb_build_object('phase', $3::text, 'reason', $4::text))
					`, c.CampusID, c.Schedule.CurrentPhase, d.NextPhase, d.Reason); err != nil {
						return fmt.Errorf("audit hackathon auto transition: %w", err)
					}
					if logger != nil {
						logger.InfoContext(ctx, "hackathon campus auto-advanced",
							slog.String("campus_id", c.CampusID.String()),
							slog.String("from", c.Schedule.CurrentPhase),
							slog.String("to", d.NextPhase),
							slog.String("reason", d.Reason),
						)
					}
				}
			}
		}

		return nil
	})

	return res, err
}
