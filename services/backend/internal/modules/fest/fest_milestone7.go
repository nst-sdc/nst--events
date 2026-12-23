package fest

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
)

func (h *Handler) requireCMS(ctx context.Context, tx pgx.Tx, _ *sqlc.Queries, userID, festID uuid.UUID) error {
	subj, err := festauthz.LoadSubject(ctx, tx, userID)
	if err != nil {
		return err
	}
	if !festauthz.Allow(subj, festauthz.CapManageCMS, festauthz.Target{FestID: festID}) {
		return httputil.Forbidden("CMS management requires SRC_2YR, SRC_1YR, or HEAD role")
	}
	return nil
}

func (h *Handler) blockEventContentMutation(w http.ResponseWriter, _ *http.Request) {
	httputil.HandleError(w, httputil.Forbidden("Event definitions and content are read-only; only timing updates via PATCH /v1/staff/events/{id}/timings are permitted"))
}

func (h *Handler) updateEventTimings(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		StartTime             *time.Time `json:"startTime"`
		EndTime               *time.Time `json:"endTime"`
		RegistrationStartTime *time.Time `json:"registrationStartTime"`
		RegistrationEndTime   *time.Time `json:"registrationEndTime"`
		Reason                string     `json:"reason"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	reason := strings.TrimSpace(body.Reason)
	if len(reason) < 3 {
		httputil.HandleError(w, httputil.BadRequest("A change reason (at least 3 characters) is required"))
		return
	}

	ctx := r.Context()
	reqID := strings.TrimSpace(r.Header.Get("X-Request-Id"))
	var result map[string]any

	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		var deptID *uuid.UUID
		var eventTitle string
		var prevStart, prevEnd time.Time
		var prevRegStart, prevRegEnd *time.Time
		if qErr := tx.QueryRow(ctx, `
			SELECT fest_id, department_id, title, start_time, end_time, registration_start_time, registration_end_time
			FROM events WHERE id = $1 AND deleted_at IS NULL
		`, eventID).Scan(&festID, &deptID, &eventTitle, &prevStart, &prevEnd, &prevRegStart, &prevRegEnd); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Event not found")
			}
			return qErr
		}

		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.Allow(subj, festauthz.CapChangeEventTimings, festauthz.Target{
			FestID:       festID,
			DepartmentID: deptID,
			EventID:      eventID,
		}) {
			return httputil.Forbidden("Insufficient permission to change timings for this event")
		}

		newStart := prevStart
		if body.StartTime != nil {
			newStart = *body.StartTime
		}
		newEnd := prevEnd
		if body.EndTime != nil {
			newEnd = *body.EndTime
		}
		if !newEnd.After(newStart) {
			return httputil.BadRequest("endTime must be after startTime")
		}

		newRegStart := prevRegStart
		if body.RegistrationStartTime != nil {
			newRegStart = body.RegistrationStartTime
		}
		newRegEnd := prevRegEnd
		if body.RegistrationEndTime != nil {
			newRegEnd = body.RegistrationEndTime
		}
		if newRegStart != nil && newRegEnd != nil && !newRegEnd.After(*newRegStart) {
			return httputil.BadRequest("registrationEndTime must be after registrationStartTime")
		}

		if _, uErr := tx.Exec(ctx, `
			SELECT public.tekron_update_event_timings($1, $2, $3, $4, $5)
		`, eventID, newStart, newEnd, newRegStart, newRegEnd); uErr != nil {
			return uErr
		}

		prevJSON, _ := json.Marshal(map[string]any{
			"startTime":             prevStart,
			"endTime":               prevEnd,
			"registrationStartTime": prevRegStart,
			"registrationEndTime":   prevRegEnd,
		})
		newJSON, _ := json.Marshal(map[string]any{
			"startTime":             newStart,
			"endTime":               newEnd,
			"registrationStartTime": newRegStart,
			"registrationEndTime":   newRegEnd,
			"reason":                reason,
			"requestId":             reqID,
		})
		if _, aErr := tx.Exec(ctx, `
			INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_state, new_state, ip_address)
			VALUES ($1, 'EVENT_TIMINGS_CHANGED', 'EVENT', $2, $3::jsonb, $4::jsonb, $5)
		`, uid, eventID, string(prevJSON), string(newJSON), r.RemoteAddr); aErr != nil {
			return aErr
		}

		// Insert both audiences in the same transaction as the audited schedule change.
		notifiedCount, notifiedStaffCount := 0, 0
		if !prevStart.Equal(newStart) || !prevEnd.Equal(newEnd) {
			if err := tx.QueryRow(ctx, `WITH recipients AS (
                SELECT public.tekron_event_notify_reg_ids($1) AS target, 'registrationId' AS field
                UNION ALL
                SELECT public.tekron_event_notify_staff_ids($1), 'staffUserId'
            ), queued AS (
                INSERT INTO jobs(kind,payload,run_at)
                SELECT 'email.send',jsonb_build_object('category','SCHEDULE_VENUE_CHANGE',
                    field,target,'eventId',$1::uuid,'newStartTime',$2::timestamptz,'newEndTime',$3::timestamptz,
                    'idempotencyKey',concat_ws(':','SCHEDULE_VENUE_CHANGE',$1::uuid,field,target,txid_current())),now()
                FROM recipients
            ) SELECT count(*) FILTER(WHERE field='registrationId'),count(*) FILTER(WHERE field='staffUserId') FROM recipients`, eventID, newStart, newEnd).Scan(&notifiedCount, &notifiedStaffCount); err != nil {
				return fmt.Errorf("queue schedule notices: %w", err)
			}
		}

		result = map[string]any{
			"eventId":               eventID,
			"startTime":             newStart,
			"endTime":               newEnd,
			"registrationStartTime": newRegStart,
			"registrationEndTime":   newRegEnd,
			"reason":                reason,
			"notifiedParticipants":  notifiedCount,
			"notifiedStaff":         notifiedStaffCount,
			"notifyWarnings":        0,
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	h.invalidateFestCaches()
	httputil.WriteJSON(w, http.StatusOK, result)
}

func (h *Handler) listStaffAuditLogs(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	type auditRow struct {
		ID         int64           `json:"id"`
		ActorID    *uuid.UUID      `json:"actorId"`
		Action     string          `json:"action"`
		EntityType string          `json:"entityType"`
		EntityID   *uuid.UUID      `json:"entityId"`
		OldState   json.RawMessage `json:"oldState"`
		NewState   json.RawMessage `json:"newState"`
		CreatedAt  time.Time       `json:"createdAt"`
	}
	out := make([]auditRow, 0, 50)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.Allow(subj, festauthz.CapViewAuditLogs, festauthz.Target{}) {
			return httputil.Forbidden("Audit log access requires SRC_2YR, SRC_1YR, HEAD, or SUBHEAD role")
		}
		rows, qErr := tx.Query(ctx, `
			SELECT id, actor_id, action, entity_type, entity_id,
			       COALESCE(previous_state, '{}'::jsonb), COALESCE(new_state, '{}'::jsonb), created_at
			FROM audit_logs
			ORDER BY created_at DESC
			LIMIT 200
		`)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var row auditRow
			if err := rows.Scan(&row.ID, &row.ActorID, &row.Action, &row.EntityType, &row.EntityID, &row.OldState, &row.NewState, &row.CreatedAt); err != nil {
				return err
			}
			out = append(out, row)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"auditLogs": out})
}

func (h *Handler) listStaffRefunds(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	type refundRow struct {
		ID              uuid.UUID `json:"id"`
		RegistrationID  uuid.UUID `json:"registrationId"`
		EventID         uuid.UUID `json:"eventId"`
		EventTitle      string    `json:"eventTitle"`
		AmountPaise     int64     `json:"amountPaise"`
		Status          string    `json:"status"`
		GatewayRefundID *string   `json:"gatewayRefundId"`
		RefundReason    *string   `json:"refundReason"`
		UpdatedAt       time.Time `json:"updatedAt"`
		CreatedAt       time.Time `json:"createdAt"`
	}
	out := make([]refundRow, 0, 50)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.Allow(subj, festauthz.CapViewRefundHistory, festauthz.Target{}) {
			return httputil.Forbidden("Refund history requires SRC_2YR, SRC_1YR, HEAD, or SUBHEAD role")
		}
		rows, qErr := tx.Query(ctx, `
			SELECT p.id, p.registration_id, e.id, e.title, p.amount_paise, p.status::text,
			       p.gateway_refund_id, p.refund_reason, p.updated_at, p.created_at
			FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			JOIN events e ON e.id = r.event_id
			WHERE p.status IN ('REFUND_PENDING', 'REFUNDED')
			ORDER BY p.updated_at DESC
			LIMIT 200
		`)
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var row refundRow
			if err := rows.Scan(
				&row.ID, &row.RegistrationID, &row.EventID, &row.EventTitle,
				&row.AmountPaise, &row.Status, &row.GatewayRefundID, &row.RefundReason,
				&row.UpdatedAt, &row.CreatedAt,
			); err != nil {
				return err
			}
			out = append(out, row)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"refunds": out})
}
