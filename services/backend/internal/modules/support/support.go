// Package support implements Tekron Help form and shared staff Support Inbox endpoints.
package support

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/middleware"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
)

// Handler serves /v1/support/tickets* and /v1/staff/support/tickets*.
type Handler struct {
	pool *database.AppPool
}

// NewHandler constructs a support Handler.
func NewHandler(pool *database.AppPool) *Handler {
	return &Handler{pool: pool}
}

// MountRoutes mounts support ticket endpoints under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn, optAuthn func(http.Handler) http.Handler) {
	r.With(optAuthn).Post("/support/tickets", h.createTicket)
	r.Get("/support/tickets/{token}", h.getTicketByToken)
	r.With(optAuthn).Post("/support/tickets/{token}/messages", h.replyByToken)
	r.With(authn).Get("/staff/support/tickets", h.listStaffTickets)
	r.With(authn).Patch("/staff/support/tickets/{id}", h.updateStaffTicket)
	r.With(authn).Get("/staff/support/tickets/{id}/messages", h.listStaffTicketMessages)
	r.With(authn).Post("/staff/support/tickets/{id}/messages", h.replyStaffTicket)
}

type ticketMessageDTO struct {
	ID          uuid.UUID `json:"id"`
	TicketID    uuid.UUID `json:"ticketId"`
	SenderType  string    `json:"senderType"`
	SenderLabel string    `json:"senderLabel"`
	Body        string    `json:"body"`
	CreatedAt   time.Time `json:"createdAt"`
}

func validateMessageBody(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	n := utf8.RuneCountInString(trimmed)
	if n < 1 || n > 2000 {
		return "", httputil.BadRequest("Message must be between 1 and 2000 characters")
	}
	return trimmed, nil
}

func loadTicketMessages(ctx context.Context, tx pgx.Tx, ticketID uuid.UUID) ([]ticketMessageDTO, error) {
	rows, err := tx.Query(ctx, `
		SELECT id, ticket_id, sender_type, sender_label, body, created_at
		FROM support_ticket_messages
		WHERE ticket_id = $1
		ORDER BY created_at ASC, id ASC
	`, ticketID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]ticketMessageDTO, 0, 8)
	for rows.Next() {
		var m ticketMessageDTO
		if sErr := rows.Scan(&m.ID, &m.TicketID, &m.SenderType, &m.SenderLabel, &m.Body, &m.CreatedAt); sErr != nil {
			return nil, sErr
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (h *Handler) createTicket(w http.ResponseWriter, r *http.Request) {
	var body struct {
		FestSlug string  `json:"festSlug"`
		EventID  *string `json:"eventId"`
		Email    string  `json:"email"`
		Phone    *string `json:"phone"`
		Category string  `json:"category"`
		Subject  string  `json:"subject"`
		Body     string  `json:"body"`
		Website  string  `json:"website"` // honeypot
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if strings.TrimSpace(body.Website) != "" {
		httputil.WriteJSON(w, http.StatusCreated, map[string]any{"accepted": true})
		return
	}
	email := strings.ToLower(strings.TrimSpace(body.Email))
	if !strings.Contains(email, "@") || strings.TrimSpace(body.Body) == "" || len(body.Body) > 2000 {
		httputil.HandleError(w, httputil.BadRequest("Valid email and message (1–2000 chars) are required"))
		return
	}

	slug := strings.ToLower(strings.TrimSpace(body.FestSlug))
	if slug == "" {
		slug = "tekron"
	}
	tokBuf := make([]byte, 16)
	if _, err := rand.Read(tokBuf); err != nil {
		httputil.HandleError(w, err)
		return
	}
	accessToken := hex.EncodeToString(tokBuf)

	ctx := r.Context()
	var userID pgtype.UUID
	if uid, ok := middleware.UserIDFromContext(ctx); ok {
		userID = pgtype.UUID{Bytes: uid, Valid: true}
	}
	var eventID pgtype.UUID
	if body.EventID != nil {
		parsed, pErr := uuid.Parse(strings.TrimSpace(*body.EventID))
		if pErr != nil || parsed == uuid.Nil {
			httputil.HandleError(w, httputil.BadRequest("invalid eventId"))
			return
		}
		eventID = pgtype.UUID{Bytes: parsed, Valid: true}
	}
	var phone pgtype.Text
	if body.Phone != nil && strings.TrimSpace(*body.Phone) != "" {
		phone = pgtype.Text{String: strings.TrimSpace(*body.Phone), Valid: true}
	}

	var created sqlc.CreateSupportTicketRow
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, q *sqlc.Queries) error {
		if userID.Valid {
			if _, err := tx.Exec(ctx, "SELECT set_config('app.user_id',$1,true)", uuid.UUID(userID.Bytes).String()); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, "SELECT set_config('app.support_receipt',$1,true)", accessToken); err != nil {
			return err
		}
		f, fErr := q.GetFestBySlug(ctx, slug)
		if errors.Is(fErr, pgx.ErrNoRows) {
			return httputil.NotFound("Fest not found")
		}
		if fErr != nil {
			return fErr
		}
		if eventID.Valid {
			var matches bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM events WHERE id=$1 AND fest_id=$2 AND deleted_at IS NULL)`, eventID, f.ID).Scan(&matches); err != nil {
				return err
			}
			if !matches {
				return httputil.BadRequest("eventId must belong to the selected fest")
			}
		}
		var cErr error
		created, cErr = q.CreateSupportTicket(ctx, sqlc.CreateSupportTicketParams{
			FestID:      f.ID,
			UserID:      userID,
			EventID:     eventID,
			Email:       email,
			Phone:       phone,
			Category:    strings.TrimSpace(body.Category),
			Subject:     strings.TrimSpace(body.Subject),
			Body:        strings.TrimSpace(body.Body),
			AccessToken: accessToken,
		})
		return cErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, created)
}

func (h *Handler) getTicketByToken(w http.ResponseWriter, r *http.Request) {
	token := strings.TrimSpace(chi.URLParam(r, "token"))
	ctx := r.Context()
	var ticket sqlc.GetSupportTicketByTokenRow
	messages := make([]ticketMessageDTO, 0)
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, q *sqlc.Queries) error {
		if _, err := tx.Exec(ctx, "SELECT set_config('app.support_receipt',$1,true)", token); err != nil {
			return err
		}
		row, qErr := q.GetSupportTicketByToken(ctx, token)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Support ticket not found")
		}
		if qErr != nil {
			return qErr
		}
		ticket = row
		msgs, mErr := loadTicketMessages(ctx, tx, row.ID)
		if mErr != nil {
			return mErr
		}
		messages = msgs
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{
		"id":        ticket.ID,
		"subject":   ticket.Subject,
		"category":  ticket.Category,
		"status":    ticket.Status,
		"body":      ticket.Body,
		"createdAt": ticket.CreatedAt,
		"updatedAt": ticket.UpdatedAt,
		"messages":  messages,
	})
}

func (h *Handler) replyByToken(w http.ResponseWriter, r *http.Request) {
	token := strings.TrimSpace(chi.URLParam(r, "token"))
	if token == "" {
		httputil.HandleError(w, httputil.BadRequest("Valid tracking token is required"))
		return
	}
	var body struct {
		Body string `json:"body"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	msgBody, vErr := validateMessageBody(body.Body)
	if vErr != nil {
		httputil.HandleError(w, vErr)
		return
	}
	ctx := r.Context()
	var senderUID pgtype.UUID
	if uid, ok := middleware.UserIDFromContext(ctx); ok {
		senderUID = pgtype.UUID{Bytes: uid, Valid: true}
	}
	var created ticketMessageDTO
	err := database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, q *sqlc.Queries) error {
		if _, err := tx.Exec(ctx, "SELECT set_config('app.support_receipt',$1,true)", token); err != nil {
			return err
		}
		row, qErr := q.GetSupportTicketByToken(ctx, token)
		if errors.Is(qErr, pgx.ErrNoRows) {
			return httputil.NotFound("Support ticket not found")
		}
		if qErr != nil {
			return qErr
		}
		return tx.QueryRow(ctx, `
			INSERT INTO support_ticket_messages (ticket_id, sender_type, sender_user_id, sender_label, body)
			VALUES ($1, 'PARTICIPANT', $2, 'Participant', $3)
			RETURNING id, ticket_id, sender_type, sender_label, body, created_at
		`, row.ID, senderUID, msgBody).Scan(&created.ID, &created.TicketID, &created.SenderType, &created.SenderLabel, &created.Body, &created.CreatedAt)
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, created)
}

func (h *Handler) listStaffTickets(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	festID, err := uuid.Parse(strings.TrimSpace(r.URL.Query().Get("festId")))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Valid festId is required"))
		return
	}
	ctx := r.Context()
	params := r.URL.Query()
	offset, parseErr := strconv.ParseInt(params.Get("offset"), 10, 32)
	if (parseErr != nil && params.Has("offset")) || offset < 0 || offset > 1000000 || len(params.Get("q")) > 150 {
		httputil.HandleError(w, httputil.BadRequest("Invalid inbox filters"))
		return
	}
	var tickets []sqlc.ListFestSupportTicketsRow
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.Allow(subj, festauthz.CapManageSupportTickets, festauthz.Target{FestID: festID}) {
			return httputil.Forbidden("Support ticket management requires SRC_2YR, SRC_1YR, HEAD, or SUBHEAD role")
		}
		var lErr error
		tickets, lErr = q.ListFestSupportTickets(ctx, sqlc.ListFestSupportTicketsParams{FestID: festID, TicketID: params.Get("record"), Term: strings.TrimSpace(params.Get("q")), StatusFilter: params.Get("status"), PageOffset: int32(offset)})
		return lErr
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"tickets": tickets})
}

func (h *Handler) updateStaffTicket(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ticketID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Status     *string `json:"status"`
		AssignedTo *string `json:"assignedTo"`
		Claim      bool    `json:"claim"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	ctx := r.Context()
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id FROM support_tickets WHERE id = $1`, ticketID).Scan(&festID); qErr != nil {
			return httputil.NotFound("Support ticket not found")
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.Allow(subj, festauthz.CapManageSupportTickets, festauthz.Target{FestID: festID}) {
			return httputil.Forbidden("Support ticket management requires SRC_2YR, SRC_1YR, HEAD, or SUBHEAD role")
		}
		if body.Claim {
			self := uid.String()
			body.AssignedTo = &self
		}
		if body.Status == nil && body.AssignedTo == nil {
			return httputil.BadRequest("status or assignedTo required")
		}
		var assignee *uuid.UUID
		if body.AssignedTo != nil && *body.AssignedTo != "" {
			id, err := uuid.Parse(strings.TrimSpace(*body.AssignedTo))
			if err != nil || id == uuid.Nil {
				return httputil.BadRequest("invalid assignedTo")
			}
			assignee = &id
		}
		tag, err := tx.Exec(ctx, `UPDATE support_tickets SET status=COALESCE($2::"SupportTicketStatus",status),
            assigned_to=CASE WHEN $3 THEN $4 ELSE assigned_to END,updated_at=now()
            WHERE id=$1 AND (NOT $5::boolean OR assigned_to IS NULL OR assigned_to=$6)
 AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM fest_members m WHERE m.fest_id=support_tickets.fest_id AND m.user_id=$4 AND m.active AND m.fest_role IN ('SRC','SRC_2YR','SRC_1YR','HEAD','SUBHEAD')))`, ticketID, body.Status, body.AssignedTo != nil, assignee, body.Claim, uid)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			if body.Claim {
				return httputil.Conflict("ALREADY_CLAIMED", "Another operator has this ticket. Refresh the inbox.")
			}
			return httputil.BadRequest("ticket or active assignee not found")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"updated": true})
}

func (h *Handler) listStaffTicketMessages(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ticketID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ctx := r.Context()
	messages := make([]ticketMessageDTO, 0)
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id FROM support_tickets WHERE id = $1`, ticketID).Scan(&festID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Support ticket not found")
			}
			return qErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.Allow(subj, festauthz.CapManageSupportTickets, festauthz.Target{FestID: festID}) {
			return httputil.Forbidden("Support ticket management requires SRC_2YR, SRC_1YR, HEAD, or SUBHEAD role")
		}
		msgs, mErr := loadTicketMessages(ctx, tx, ticketID)
		if mErr != nil {
			return mErr
		}
		messages = msgs
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"messages": messages})
}

func (h *Handler) replyStaffTicket(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	ticketID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		Body string `json:"body"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	msgBody, vErr := validateMessageBody(body.Body)
	if vErr != nil {
		httputil.HandleError(w, vErr)
		return
	}
	ctx := r.Context()
	var created ticketMessageDTO
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		var festID uuid.UUID
		var ticketUserID pgtype.UUID
		if qErr := tx.QueryRow(ctx, `SELECT fest_id, user_id FROM support_tickets WHERE id = $1`, ticketID).Scan(&festID, &ticketUserID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Support ticket not found")
			}
			return qErr
		}
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		if !festauthz.Allow(subj, festauthz.CapManageSupportTickets, festauthz.Target{FestID: festID}) {
			return httputil.Forbidden("Support ticket management requires SRC_2YR, SRC_1YR, HEAD, or SUBHEAD role")
		}
		var staffName string
		if nErr := tx.QueryRow(ctx, `SELECT COALESCE(NULLIF(btrim(full_name), ''), 'Tekron Staff') FROM users WHERE id = $1`, uid).Scan(&staffName); nErr != nil {
			staffName = "Tekron Staff"
		}
		if iErr := tx.QueryRow(ctx, `
			INSERT INTO support_ticket_messages (ticket_id, sender_type, sender_user_id, sender_label, body)
			VALUES ($1, 'STAFF', $2, $3, $4)
			RETURNING id, ticket_id, sender_type, sender_label, body, created_at
		`, ticketID, uid, staffName, msgBody).Scan(&created.ID, &created.TicketID, &created.SenderType, &created.SenderLabel, &created.Body, &created.CreatedAt); iErr != nil {
			return iErr
		}
		meta, mErr := json.Marshal(map[string]any{"messageId": created.ID.String(), "festId": festID.String()})
		if mErr != nil {
			return mErr
		}
		if _, aErr := tx.Exec(ctx, `
			INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address)
			VALUES ($1, 'SUPPORT_TICKET_REPLY', 'SUPPORT_TICKET', $2, $3::jsonb, $4)
		`, uid, ticketID, string(meta), r.RemoteAddr); aErr != nil {
			return aErr
		}
		if ticketUserID.Valid {
			recipientID := uuid.UUID(ticketUserID.Bytes)
			if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
				UserID:            recipientID,
				Type:              "SUPPORT_TICKET_REPLIED",
				Title:             "Support replied to your ticket",
				Body:              fmt.Sprintf("%s replied to your support request.", staffName),
				PreferenceGate:    "bypass",
				Priority:          "HIGH",
				IdempotencyString: fmt.Sprintf("SUPPORT_REPLY:%s", created.ID),
				Metadata: map[string]any{
					"entity_ids": map[string]any{
						"ticket_id":  ticketID.String(),
						"message_id": created.ID.String(),
					},
					"routing": map[string]any{
						"fallback": "/tekron/support",
					},
				},
			}); nErr != nil {
				return nErr
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, created)
}
