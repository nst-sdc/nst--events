package fest

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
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
		Revision              string     `json:"revision"`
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
		var eventTitle, revision string
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 7942))", eventID.String()); err != nil {
			return err
		}
		var prevStart, prevEnd time.Time
		var prevRegStart, prevRegEnd *time.Time
		if qErr := tx.QueryRow(ctx, `
			SELECT public.tekron_schedule_revision(start_time,end_time,registration_start_time,registration_end_time),fest_id, department_id, title, start_time, end_time, registration_start_time, registration_end_time
			FROM events WHERE id = $1 AND deleted_at IS NULL
		`, eventID).Scan(&revision, &festID, &deptID, &eventTitle, &prevStart, &prevEnd, &prevRegStart, &prevRegEnd); qErr != nil {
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

		if body.Revision != "" && revision != body.Revision {
			return httputil.Conflict("STALE_SCHEDULE", "Schedule changed. Reload before saving.")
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
			rows, rErr := tx.Query(ctx, `
				SELECT DISTINCT user_id FROM event_registrations
				WHERE event_id = $1 AND registration_status = 'REGISTERED' AND deleted_at IS NULL
			`, eventID)
			if rErr != nil {
				return fmt.Errorf("query timing notice recipients: %w", rErr)
			}
			var recipientIDs []uuid.UUID
			for rows.Next() {
				var rid uuid.UUID
				if sErr := rows.Scan(&rid); sErr != nil {
					rows.Close()
					return sErr
				}
				recipientIDs = append(recipientIDs, rid)
			}
			rows.Close()
			if err := rows.Err(); err != nil {
				return err
			}
			startKey := newStart.UTC().Format(time.RFC3339)
			endKey := newEnd.UTC().Format(time.RFC3339)
			for _, recipientID := range recipientIDs {
				if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
					UserID:            recipientID,
					Type:              "SCHEDULE_VENUE_CHANGE",
					Title:             fmt.Sprintf("Schedule updated: %s", eventTitle),
					Body:              fmt.Sprintf("Event timings changed. %s", reason),
					PreferenceGate:    "event_reminders",
					Priority:          "HIGH",
					IdempotencyString: fmt.Sprintf("TIMINGS:%s:%s:%s:%s", eventID, startKey, endKey, recipientID),
					Metadata: map[string]any{
						"entity_ids": map[string]any{
							"event_id": eventID.String(),
						},
						"routing": map[string]any{
							"fallback": "/tekron/schedule",
						},
					},
				}); nErr != nil {
					return fmt.Errorf("enqueue timing notification: %w", nErr)
				}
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

func authorizedFestIDsForCap(subj festauthz.Subject, capability festauthz.Capability, requested *uuid.UUID, denyMsg string) ([]uuid.UUID, error) {
	if requested != nil {
		if !festauthz.Allow(subj, capability, festauthz.Target{FestID: *requested}) {
			return nil, httputil.Forbidden(denyMsg)
		}
		return []uuid.UUID{*requested}, nil
	}
	seen := make(map[uuid.UUID]struct{}, len(subj.Memberships))
	ids := make([]uuid.UUID, 0, len(subj.Memberships))
	for _, m := range subj.Memberships {
		if m.FestID == uuid.Nil {
			continue
		}
		if _, ok := seen[m.FestID]; ok {
			continue
		}
		if festauthz.Allow(subj, capability, festauthz.Target{FestID: m.FestID}) {
			seen[m.FestID] = struct{}{}
			ids = append(ids, m.FestID)
		}
	}
	if len(ids) == 0 {
		return nil, httputil.Forbidden(denyMsg)
	}
	return ids, nil
}

func parseOptionalFestID(r *http.Request) (*uuid.UUID, error) {
	raw := strings.TrimSpace(r.URL.Query().Get("festId"))
	if raw == "" {
		return nil, nil
	}
	id, err := uuid.Parse(raw)
	if err != nil {
		return nil, httputil.BadRequest("Valid festId is required")
	}
	return &id, nil
}

func (h *Handler) listStaffAuditLogs(w http.ResponseWriter, r *http.Request) {
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	if offset < 0 || offset > 1000000 || len(r.URL.Query().Get("q")) > 150 {
		httputil.HandleError(w, httputil.BadRequest("Invalid page"))
		return
	}
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	requestedFestID, pErr := parseOptionalFestID(r)
	if pErr != nil {
		httputil.HandleError(w, pErr)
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
		festIDs, aErr := authorizedFestIDsForCap(subj, festauthz.CapViewAuditLogs, requestedFestID, "Audit log access requires SRC_2YR, SRC_1YR, HEAD, or SUBHEAD role")
		if aErr != nil {
			return aErr
		}
		festIDStrs := make([]string, 0, len(festIDs))
		for _, id := range festIDs {
			festIDStrs = append(festIDStrs, id.String())
		}
		rows, qErr := tx.Query(ctx, `
			SELECT al.id, al.actor_id, al.action, al.entity_type, al.entity_id,
			       COALESCE(al.previous_state, '{}'::jsonb), COALESCE(al.new_state, '{}'::jsonb), al.created_at
			FROM audit_logs al
			WHERE (
				(al.entity_type IN ('EVENT', 'TEKRON_EVENT', 'TEKRON_POINTS') AND EXISTS (
					SELECT 1 FROM events e WHERE e.id = al.entity_id AND e.fest_id = ANY($1::uuid[])
				))
				OR (al.entity_type = 'TEKRON_EVENT' AND (
					EXISTS (SELECT 1 FROM sponsors s WHERE s.id = al.entity_id AND s.fest_id = ANY($1::uuid[]))
					OR EXISTS (SELECT 1 FROM schedule_items si WHERE si.id = al.entity_id AND si.fest_id = ANY($1::uuid[]))
					OR EXISTS (SELECT 1 FROM faq_items fi WHERE fi.id = al.entity_id AND fi.fest_id = ANY($1::uuid[]))
				))
				OR (al.entity_type='FEST_MEMBER' AND al.new_state->>'festId'=ANY($1::uuid[]::text[]))
 OR (al.entity_type='STAFF_OPERATION' AND EXISTS (
                    SELECT FROM staff_operations op WHERE op.id=al.entity_id AND op.fest_id=ANY($1::uuid[])
                ))
                OR (al.entity_type='EVENT_REGISTRATION' AND al.action LIKE 'STAFF_%' AND EXISTS (
                    SELECT FROM events e WHERE e.id::text=al.new_state->>'eventId' AND e.fest_id=ANY($1::uuid[]) AND public.tekron_desk_manager(e.id)
                ))
                OR (al.entity_type = 'TEKRON_RESULT' AND EXISTS (
					SELECT 1 FROM fest_results fr JOIN events e ON e.id = fr.event_id
					WHERE fr.id = al.entity_id AND e.fest_id = ANY($1::uuid[])
				))
				OR (al.entity_type = 'TEKRON_RESULT_ENTRY' AND EXISTS (
					SELECT 1 FROM fest_result_entries fre
					JOIN fest_results fr ON fr.id = fre.result_id
					JOIN events e ON e.id = fr.event_id
					WHERE fre.id = al.entity_id AND e.fest_id = ANY($1::uuid[])
				))
				OR (al.entity_type = 'TEKRON_PAYMENT' AND EXISTS (
					SELECT 1 FROM payments p
					JOIN event_registrations er ON er.id = p.registration_id
					JOIN events e ON e.id = er.event_id
					WHERE p.id = al.entity_id AND e.fest_id = ANY($1::uuid[])
				))
				OR (al.entity_type = 'CHECK_IN' AND EXISTS (
					SELECT 1 FROM check_ins ci
					JOIN events e ON e.id = ci.event_id
					WHERE ci.id = al.entity_id AND e.fest_id = ANY($1::uuid[])
				))
				OR (al.entity_type = 'EVENT_REGISTRATION' AND EXISTS (
					SELECT 1 FROM event_registrations er
					JOIN events e ON e.id = er.event_id
					WHERE er.id = al.entity_id AND e.fest_id = ANY($1::uuid[])
				))
				OR (al.entity_type IN ('TEKRON_RESULT', 'TEKRON_RESULT_ENTRY', 'TEKRON_PAYMENT', 'CHECK_IN', 'EVENT_REGISTRATION', 'TEKRON_POINTS')
					AND al.new_state ? 'eventId'
					AND EXISTS (
						SELECT 1 FROM events e
						WHERE e.id::text = al.new_state->>'eventId' AND e.fest_id = ANY($1::uuid[])
					))
			)
			AND ($3::text='' OR strpos(lower(concat_ws(' ',al.action,al.entity_type,al.actor_id,al.entity_id)),lower($3))>0)
 AND ($4::text='' OR al.new_state->>'eventId'=$4 OR (al.entity_type IN ('EVENT','TEKRON_EVENT') AND al.entity_id::text=$4)
 OR (al.entity_type='TEKRON_RESULT' AND EXISTS(SELECT FROM fest_results fr WHERE fr.id=al.entity_id AND fr.event_id::text=$4))
 OR (al.entity_type='CHECK_IN' AND EXISTS(SELECT FROM check_ins ci WHERE ci.id=al.entity_id AND ci.event_id::text=$4))
 OR (al.entity_type='EVENT_REGISTRATION' AND EXISTS(SELECT FROM event_registrations er WHERE er.id=al.entity_id AND er.event_id::text=$4)))
 ORDER BY al.created_at DESC,al.id LIMIT 200 OFFSET $2
 `, festIDStrs, offset, strings.TrimSpace(r.URL.Query().Get("q")), r.URL.Query().Get("eventId"))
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
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	if offset < 0 || offset > 1000000 || len(r.URL.Query().Get("q")) > 150 {
		httputil.HandleError(w, httputil.BadRequest("Invalid page"))
		return
	}
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	requestedFestID, pErr := parseOptionalFestID(r)
	if pErr != nil {
		httputil.HandleError(w, pErr)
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
		festIDs, aErr := authorizedFestIDsForCap(subj, festauthz.CapViewRefundHistory, requestedFestID, "Refund history requires SRC_2YR, SRC_1YR, HEAD, or SUBHEAD role")
		if aErr != nil {
			return aErr
		}
		festIDStrs := make([]string, 0, len(festIDs))
		for _, id := range festIDs {
			festIDStrs = append(festIDStrs, id.String())
		}
		rows, qErr := tx.Query(ctx, `
			SELECT p.id, p.registration_id, e.id, e.title, p.amount_paise, p.status::text,
			       p.gateway_refund_id, p.refund_reason, p.updated_at, p.created_at
			FROM payments p
			JOIN event_registrations r ON r.id = p.registration_id
			JOIN events e ON e.id = r.event_id
			WHERE p.status IN ('REFUND_PENDING', 'REFUNDED')
			  AND e.fest_id = ANY($1::uuid[])
			AND ($3::text='' OR strpos(lower(concat_ws(' ',e.title,p.status,p.gateway_refund_id)),lower($3))>0)
 ORDER BY p.updated_at DESC,p.id LIMIT 200 OFFSET $2
 `, festIDStrs, offset, strings.TrimSpace(r.URL.Query().Get("q")))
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
