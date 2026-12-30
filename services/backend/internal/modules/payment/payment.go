// Package payment implements the gateway-agnostic PaymentGateway abstraction, Razorpay & Fake adapters, webhooks, and refunds.
package payment

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/database"
	"github.com/nst-sdc/nst--events/services/backend/internal/database/sqlc"
	"github.com/nst-sdc/nst--events/services/backend/internal/http/httputil"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/festauthz"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/notifications"
)

const (
	refundFailedError         = "Gateway reported refund failure"
	refundSubmissionUncertain = "SUBMISSION_UNCERTAIN"
)

// OrderRequest describes a gateway order creation request.
type OrderRequest struct {
	RegistrationID uuid.UUID
	AmountPaise    int64
	Currency       string
	Receipt        string
}

// OrderResponse describes a gateway order creation response.
type OrderResponse struct {
	Gateway         string         `json:"gateway"`
	GatewayOrderID  string         `json:"gatewayOrderId"`
	AmountPaise     int64          `json:"amountPaise"`
	Currency        string         `json:"currency"`
	CheckoutPayload map[string]any `json:"checkoutPayload"`
}

// WebhookEvent represents a verified, parsed payment gateway webhook.
type WebhookEvent struct {
	EventID          string
	EventType        string // "payment.captured", "payment.failed", "refund.processed", "refund.failed"
	GatewayOrderID   string
	GatewayPaymentID string
	GatewayRefundID  string
	AmountPaise      int64
	Currency         string
	Raw              json.RawMessage
}

// GatewayPaymentStatus represents the fetched gateway payment status.
type GatewayPaymentStatus struct {
	GatewayOrderID   string
	GatewayPaymentID string
	Status           string // "PAID", "FAILED", "CREATED"
	AmountPaise      int64
	Currency         string
}

// PaymentGateway abstracts Razorpay or the local FakeGateway.
//
//nolint:revive // public interface name retained for compatibility
type PaymentGateway interface {
	Name() string
	CreateOrder(ctx context.Context, req OrderRequest) (OrderResponse, error)
	VerifyCheckoutSignature(orderID, paymentID, signature string) error
	ParseWebhook(rawBody []byte, signature string) (WebhookEvent, error)
	FetchPayment(ctx context.Context, gatewayPaymentID string) (GatewayPaymentStatus, error)
	Refund(ctx context.Context, gatewayPaymentID string, amountPaise int64, idempotencyKey string) (string, error)
}

// FakeGateway is a deterministic local/staging payment gateway adapter.
type FakeGateway struct {
	WebhookSecret string
}

// Name returns the fake gateway identifier.
func (g FakeGateway) Name() string { return "fake" }

// CreateOrder returns a deterministic fake order.
func (g FakeGateway) CreateOrder(_ context.Context, req OrderRequest) (OrderResponse, error) {
	orderID := "fake_order_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:16]
	return OrderResponse{
		Gateway:        g.Name(),
		GatewayOrderID: orderID,
		AmountPaise:    req.AmountPaise,
		Currency:       req.Currency,
		CheckoutPayload: map[string]any{
			"orderId":     orderID,
			"amountPaise": req.AmountPaise,
			"currency":    req.Currency,
			"mode":        "fake",
		},
	}, nil
}

// VerifyCheckoutSignature verifies an HMAC-SHA256 signature of orderID|paymentID.
func (g FakeGateway) VerifyCheckoutSignature(orderID, paymentID, signature string) error {
	if strings.TrimSpace(g.WebhookSecret) == "" {
		return errors.New("webhook secret is not configured")
	}
	mac := hmac.New(sha256.New, []byte(g.WebhookSecret))
	mac.Write([]byte(orderID + "|" + paymentID))
	expected := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(strings.ToLower(signature)), []byte(expected)) {
		return errors.New("invalid checkout signature")
	}
	return nil
}

// ParseWebhook verifies the HMAC signature over rawBody and parses the webhook JSON.
func (g FakeGateway) ParseWebhook(rawBody []byte, signature string) (WebhookEvent, error) {
	if strings.TrimSpace(g.WebhookSecret) == "" {
		return WebhookEvent{}, errors.New("webhook secret is not configured")
	}
	mac := hmac.New(sha256.New, []byte(g.WebhookSecret))
	mac.Write(rawBody)
	expected := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(strings.ToLower(strings.TrimSpace(signature))), []byte(expected)) {
		return WebhookEvent{}, errors.New("invalid webhook signature")
	}
	var parsed struct {
		EventID          string `json:"event_id"`
		EventType        string `json:"event_type"`
		GatewayOrderID   string `json:"gateway_order_id"`
		GatewayPaymentID string `json:"gateway_payment_id"`
		GatewayRefundID  string `json:"gateway_refund_id"`
		AmountPaise      int64  `json:"amount_paise"`
		Currency         string `json:"currency"`
	}
	if err := json.Unmarshal(rawBody, &parsed); err != nil {
		return WebhookEvent{}, fmt.Errorf("parse webhook body: %w", err)
	}
	return WebhookEvent{
		EventID:          parsed.EventID,
		EventType:        parsed.EventType,
		GatewayOrderID:   parsed.GatewayOrderID,
		GatewayPaymentID: parsed.GatewayPaymentID,
		GatewayRefundID:  parsed.GatewayRefundID,
		AmountPaise:      parsed.AmountPaise,
		Currency:         parsed.Currency,
		Raw:              rawBody,
	}, nil
}

// FetchPayment returns a paid status for fake payments.
func (g FakeGateway) FetchPayment(_ context.Context, gatewayPaymentID string) (GatewayPaymentStatus, error) {
	return GatewayPaymentStatus{
		GatewayPaymentID: gatewayPaymentID,
		Status:           "PAID",
		Currency:         "INR",
	}, nil
}

// Refund returns a synthetic refund reference.
func (g FakeGateway) Refund(_ context.Context, gatewayPaymentID string, _ int64, _ string) (string, error) {
	return "fake_refund_" + strings.TrimPrefix(gatewayPaymentID, "fake_pay_"), nil
}

// CanTransitionPayment enforces monotonic payment state transitions.
func CanTransitionPayment(from, to string) bool {
	if from == to {
		return false
	}
	switch from {
	case "CREATED":
		return to == "PAID" || to == "FAILED" || to == "MISMATCH"
	case "FAILED":
		return to == "PAID" || to == "MISMATCH"
	case "PAID":
		return to == "REFUND_PENDING" || to == "REFUNDED" || to == "DISPUTED"
	case "REFUND_PENDING":
		return to == "REFUNDED"
	case "REFUNDED":
		return false
	default:
		return false
	}
}

// Handler serves payment creation, confirmation, webhooks, and SRC refunds.
type Handler struct {
	pool    *database.AppPool
	cfg     config.Config
	gateway PaymentGateway
}

// NewHandler constructs a payment Handler using the centralized strict gateway selector.
// In live mode, missing or test credentials fail closed with DisabledGateway rather than FakeGateway.
func NewHandler(pool *database.AppPool, cfg config.Config, gw PaymentGateway) *Handler {
	if gw == nil {
		selected, err := SelectGateway(
			cfg.PaymentsMode,
			cfg.RazorpayKeyID,
			cfg.RazorpayKeySecret,
			cfg.RazorpayWebhookSecret,
			cfg.PaymentWebhookSecret,
			true,
		)
		if err != nil {
			slog.Error("payment gateway initialization failed closed", slog.String("mode", cfg.PaymentsMode), slog.String("error", err.Error()))
			gw = DisabledGateway{Reason: err}
		} else {
			gw = selected
		}
	}
	return &Handler{pool: pool, cfg: cfg, gateway: gw}
}

// MountRoutes mounts payment and webhook endpoints under /v1.
func (h *Handler) MountRoutes(r chi.Router, authn func(http.Handler) http.Handler) {
	r.With(authn).Post("/registrations/{id}/payments", h.createOrder)
	r.With(authn).Post("/payments/{id}/confirm", h.confirmPayment)
	r.Post("/webhooks/payments", h.handleWebhook)
	r.With(authn).Post("/staff/payments/{id}/refund", h.staffRefund)
	r.With(authn).Get("/staff/payments", h.listStaffPayments)
}

func enqueueEmailJob(ctx context.Context, q *sqlc.Queries, category string, regID, paymentID uuid.UUID) error {
	payload, err := json.Marshal(map[string]any{
		"category":       category,
		"registrationId": regID,
		"paymentId":      paymentID,
	})
	if err != nil {
		return err
	}
	err = q.EnqueueJob(ctx, sqlc.EnqueueJobParams{
		Kind:    "email.send",
		Payload: string(payload),
		RunAt:   time.Now().UTC(),
	})
	return err
}

func writePaymentAudit(ctx context.Context, tx pgx.Tx, actorID *uuid.UUID, paymentID uuid.UUID, action string, meta any, ip string) error {
	metaJSON, err := json.Marshal(meta)
	if err != nil {
		return err
	}
	if len(metaJSON) == 0 {
		metaJSON = []byte("{}")
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_state, ip_address)
		VALUES ($1, $2, 'TEKRON_PAYMENT', $3, $4::jsonb, $5)
	`, actorID, action, paymentID, string(metaJSON), ip)
	return err
}

func (h *Handler) createOrder(w http.ResponseWriter, r *http.Request) {
	if h.cfg.PaymentsMode == "off" {
		httputil.HandleError(w, httputil.Conflict("PAYMENTS_DISABLED", "Payments are not open yet"))
		return
	}
	if h.gateway == nil || h.gateway.Name() == "disabled" {
		httputil.WriteProblem(w, http.StatusServiceUnavailable, "GATEWAY_DISABLED", "Payment gateway is currently unavailable")
		return
	}
	if h.cfg.PaymentsMode == "live" && h.gateway.Name() == "fake" {
		httputil.HandleError(w, httputil.Conflict("GATEWAY_NOT_CONFIGURED", "Live payment gateway adapter is not configured"))
		return
	}
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	regID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	idempKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if idempKey == "" {
		httputil.HandleError(w, httputil.BadRequest("Idempotency-Key header is required"))
		return
	}

	ctx := r.Context()
	var amountPaise int64
	var order OrderResponse
	var paymentRow sqlc.CreatePaymentOrderRow
	var replayed bool
	receipt := uuid.New()

	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('reg:' || $1::text, 0))`, regID); lErr != nil {
			return lErr
		}
		var ownerID uuid.UUID
		var status string
		var holdExp pgtype.Timestamptz
		if qErr := tx.QueryRow(ctx, `
			SELECT user_id, registration_status::text, price_quoted_paise, hold_expires_at
			FROM event_registrations
			WHERE id = $1 AND deleted_at IS NULL
			FOR UPDATE
		`, regID).Scan(&ownerID, &status, &amountPaise, &holdExp); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Registration not found")
			}
			return qErr
		}
		if ownerID != uid {
			return httputil.Forbidden("Cannot pay for another user's registration")
		}
		if status != "PENDING_PAYMENT" {
			return httputil.Conflict("INVALID_STATE", "Registration is not awaiting payment")
		}
		if holdExp.Valid && time.Now().After(holdExp.Time) {
			return httputil.Conflict("HOLD_EXPIRED", "Payment hold has expired")
		}
		if amountPaise <= 0 {
			return httputil.Conflict("INVALID_AMOUNT", "Registration does not require payment")
		}
		// Check Idempotency-Key first so retries never create duplicate gateway orders.
		var existingRegID uuid.UUID
		var existingRow sqlc.CreatePaymentOrderRow
		if qErr := tx.QueryRow(ctx, `
			SELECT id, registration_id, gateway, gateway_order_id, gateway_payment_id, amount_paise, is_test, status, idempotency_key, created_at
			FROM payments WHERE idempotency_key = $1
		`, idempKey).Scan(
			&existingRow.ID, &existingRow.RegistrationID, &existingRow.Gateway, &existingRow.GatewayOrderID,
			&existingRow.GatewayPaymentID, &existingRow.AmountPaise, &existingRow.IsTest, &existingRow.Status,
			&existingRow.IdempotencyKey, &existingRow.CreatedAt,
		); qErr == nil {
			existingRegID = existingRow.RegistrationID
			if existingRegID != regID {
				return httputil.Conflict("IDEMPOTENCY_KEY_MISMATCH", "Idempotency-Key was already used for another registration")
			}
			if existingRow.Status != "CREATED" || existingRow.Gateway != h.gateway.Name() || existingRow.IsTest != (h.cfg.PaymentsMode != "live") || existingRow.AmountPaise != amountPaise {
				return httputil.Conflict("ORDER_CHANGED", "Payment order is no longer payable")
			}
			paymentRow = existingRow
			order = OrderResponse{
				Gateway:        existingRow.Gateway,
				GatewayOrderID: existingRow.GatewayOrderID,
				AmountPaise:    existingRow.AmountPaise,
				Currency:       "INR",
				CheckoutPayload: map[string]any{
					"orderId":     existingRow.GatewayOrderID,
					"amountPaise": existingRow.AmountPaise,
					"currency":    "INR",
					"keyId":       h.cfg.RazorpayKeyID,
					"mode":        existingRow.Gateway,
				},
			}
			replayed = true
			return nil
		} else if !errors.Is(qErr, pgx.ErrNoRows) {
			return qErr
		}
		var attemptCount int64
		if qErr := tx.QueryRow(ctx, `SELECT COUNT(*) FROM payments WHERE registration_id = $1`, regID).Scan(&attemptCount); qErr != nil {
			return qErr
		}
		if attemptCount >= 5 {
			return httputil.Conflict("MAX_ATTEMPTS", "Maximum payment attempts (5) reached for this registration")
		}

		tag, reserveErr := tx.Exec(ctx, `
            INSERT INTO payment_order_reservations(registration_id,receipt,idempotency_key,amount_paise,gateway,is_test)
            VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, regID, receipt, idempKey, amountPaise, h.gateway.Name(), h.cfg.PaymentsMode != "live")
		if reserveErr != nil {
			return fmt.Errorf("reserve order: %w", reserveErr)
		}
		if tag.RowsAffected() != 1 {
			return httputil.Conflict("ORDER_PENDING", "Order awaiting gateway reconciliation")
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if !replayed {
		order, err = h.gateway.CreateOrder(ctx, OrderRequest{RegistrationID: regID, AmountPaise: amountPaise, Currency: "INR", Receipt: receipt.String()})
		if err != nil || order.GatewayOrderID == "" || order.Gateway != h.gateway.Name() || order.AmountPaise != amountPaise || order.Currency != "INR" {
			slog.WarnContext(ctx, "order needs reconciliation", slog.String("receipt", receipt.String()))
			httputil.WriteProblem(w, 502, "ORDER_UNCERTAIN", "Gateway order could not be verified")
			return
		}
		err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
			if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('reg:' || $1::text, 0))`, regID); lErr != nil {
				return lErr
			}
			var valid bool
			if err := tx.QueryRow(ctx, `SELECT registration_status='PENDING_PAYMENT' AND deleted_at IS NULL
                AND price_quoted_paise=$3 AND (hold_expires_at IS NULL OR hold_expires_at>clock_timestamp())
                FROM event_registrations WHERE id=$1 AND user_id=$2 FOR UPDATE`, regID, uid, amountPaise).Scan(&valid); err != nil {
				return err
			}
			if !valid {
				return httputil.Conflict("HOLD_EXPIRED", "Registration is no longer payable")
			}
			var cErr error
			paymentRow, cErr = q.CreatePaymentOrder(ctx, sqlc.CreatePaymentOrderParams{
				RegistrationID: regID,
				Gateway:        order.Gateway,
				GatewayOrderID: order.GatewayOrderID,
				AmountPaise:    amountPaise,
				IsTest:         h.cfg.PaymentsMode != "live",
				IdempotencyKey: idempKey,
			})
			if cErr != nil {
				return cErr
			}
			tag, err := tx.Exec(ctx, "DELETE FROM payment_order_reservations WHERE registration_id=$1 AND receipt=$2", regID, receipt)
			if err != nil {
				return err
			}
			if tag.RowsAffected() != 1 {
				return errors.New("payment reservation changed")
			}
			return nil
		})
	}
	if err != nil {
		httputil.HandleError(w, err)
		return
	}

	slog.InfoContext(ctx, "payment order ready",
		slog.String("payment_id", paymentRow.ID.String()),
		slog.String("registration_id", regID.String()),
		slog.String("gateway", paymentRow.Gateway),
		slog.Bool("replayed", replayed),
	)
	statusCode := http.StatusCreated
	if replayed {
		statusCode = http.StatusOK
	}
	httputil.WriteJSON(w, statusCode, map[string]any{
		"payment": paymentRow,
		"order":   order,
	})
}

// The expiry worker may not yet have swept an elapsed hold, and soft-deleted rows must never confirm.
const captureRegistrationState = `CASE
 WHEN deleted_at IS NOT NULL THEN 'CANCELLED'
 WHEN registration_status='PENDING_PAYMENT' AND hold_expires_at<=clock_timestamp() THEN 'EXPIRED'
 ELSE registration_status::text END`

func queueLateRefund(ctx context.Context, tx pgx.Tx, q *sqlc.Queries, actor *uuid.UUID, pID uuid.UUID, state, addr string) error {
	reason := "LATE_PAYMENT_REGISTRATION_" + state
	if _, err := tx.Exec(ctx, `UPDATE payments SET status='REFUND_PENDING',refund_reason=$2,updated_at=now() WHERE id=$1`, pID, reason); err != nil {
		return fmt.Errorf("mark late capture: %w", err)
	}
	payload, err := json.Marshal(struct {
		PaymentID uuid.UUID `json:"paymentId"`
	}{pID})
	if err != nil {
		return fmt.Errorf("encode refund: %w", err)
	}
	if err := q.EnqueueJob(ctx, sqlc.EnqueueJobParams{Kind: "payment.refund", Payload: string(payload), RunAt: time.Now().UTC()}); err != nil {
		return fmt.Errorf("queue refund: %w", err)
	}
	return writePaymentAudit(ctx, tx, actor, pID, "AUTO_REFUND_INITIATED", map[string]string{"reason": reason}, addr)
}

func (h *Handler) confirmPayment(w http.ResponseWriter, r *http.Request) {
	if h.cfg.PaymentsMode == "off" {
		httputil.HandleError(w, httputil.Conflict("PAYMENTS_DISABLED", "Payments are not open yet"))
		return
	}
	if h.gateway == nil || h.gateway.Name() == "disabled" {
		httputil.WriteProblem(w, http.StatusServiceUnavailable, "GATEWAY_DISABLED", "Payment gateway is currently unavailable")
		return
	}
	if h.cfg.PaymentsMode == "live" && h.gateway.Name() == "fake" {
		httputil.HandleError(w, httputil.Conflict("GATEWAY_NOT_CONFIGURED", "Live payment gateway adapter is not configured"))
		return
	}
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	paymentID, err := httputil.ParseUUIDParam(r, "id")
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	var body struct {
		GatewayPaymentID string `json:"gatewayPaymentId"`
		Signature        string `json:"signature"`
	}
	if dErr := httputil.DecodeJSON(r, &body); dErr != nil {
		httputil.HandleError(w, dErr)
		return
	}
	if strings.TrimSpace(body.GatewayPaymentID) == "" || strings.TrimSpace(body.Signature) == "" {
		httputil.HandleError(w, httputil.BadRequest("gatewayPaymentId and signature are required"))
		return
	}

	ctx := r.Context()
	// Authenticate the checkout against the stored order before contacting the provider.
	var expectedOrder, initialStatus string
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		err := tx.QueryRow(ctx, `SELECT p.gateway_order_id,p.status::text FROM payments p
            JOIN event_registrations r ON r.id=p.registration_id WHERE p.id=$1 AND r.user_id=$2`, paymentID, uid).Scan(&expectedOrder, &initialStatus)
		if errors.Is(err, pgx.ErrNoRows) {
			return httputil.NotFound("Payment not found")
		}
		return err
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if initialStatus == "PAID" {
		httputil.WriteJSON(w, 200, map[string]any{"paymentId": paymentID, "status": initialStatus})
		return
	}
	if !CanTransitionPayment(initialStatus, "PAID") {
		httputil.HandleError(w, httputil.Conflict("INVALID_STATE", "Payment cannot be confirmed"))
		return
	}
	if err := h.gateway.VerifyCheckoutSignature(expectedOrder, body.GatewayPaymentID, body.Signature); err != nil {
		httputil.HandleError(w, httputil.BadRequest("Invalid checkout signature"))
		return
	}
	fetched, err := h.gateway.FetchPayment(ctx, body.GatewayPaymentID)
	if err != nil || fetched.GatewayPaymentID != body.GatewayPaymentID || (fetched.GatewayOrderID != "" && fetched.GatewayOrderID != expectedOrder) {
		httputil.WriteProblem(w, 502, "PAYMENT_UNVERIFIED", "Unable to verify gateway payment")
		return
	}
	var finalStatus string
	err = database.WithUserContextTx(ctx, h.pool, uid, func(tx pgx.Tx, q *sqlc.Queries) error {
		var pID, regID uuid.UUID
		if qErr := tx.QueryRow(ctx, `SELECT registration_id FROM payments WHERE id = $1`, paymentID).Scan(&regID); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Payment not found")
			}
			return qErr
		}
		// Canonical per-registration lock prevents AB-BA deadlocks with cancelRegistration/handleWebhook.
		if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('reg:' || $1::text, 0))`, regID); lErr != nil {
			return lErr
		}
		var gwOrderID, status string
		var amountPaise int64
		if qErr := tx.QueryRow(ctx, `
			SELECT id, registration_id, gateway_order_id, amount_paise, status::text
			FROM payments WHERE id = $1 FOR UPDATE
		`, paymentID).Scan(&pID, &regID, &gwOrderID, &amountPaise, &status); qErr != nil {
			if errors.Is(qErr, pgx.ErrNoRows) {
				return httputil.NotFound("Payment not found")
			}
			return qErr
		}

		var ownerID, eventID uuid.UUID
		var teamID pgtype.UUID
		var regStatus string
		if qErr := tx.QueryRow(ctx, `
			SELECT user_id, event_id, team_id, `+captureRegistrationState+`
			FROM event_registrations WHERE id = $1 FOR UPDATE
		`, regID).Scan(&ownerID, &eventID, &teamID, &regStatus); qErr != nil {
			return qErr
		}
		if ownerID != uid {
			return httputil.Forbidden("Cannot confirm another user's payment")
		}
		if status == "PAID" {
			finalStatus = "PAID"
			return nil
		}
		if !CanTransitionPayment(status, "PAID") {
			return httputil.Conflict("INVALID_STATE", "Payment cannot be confirmed from state "+status)
		}
		if gwOrderID != expectedOrder {
			return httputil.Conflict("ORDER_CHANGED", "Payment order changed")
		}
		if fetched.Status != "PAID" {
			return httputil.Conflict("PAYMENT_NOT_PAID", "Payment has not been captured by gateway")
		}
		if fetched.AmountPaise > 0 && fetched.AmountPaise != amountPaise {
			if _, uErr := tx.Exec(ctx, `UPDATE payments SET status = 'MISMATCH', updated_at = NOW() WHERE id = $1`, pID); uErr != nil {
				return uErr
			}
			finalStatus = "MISMATCH"
			return nil
		}
		if fetched.Currency != "" && strings.ToUpper(fetched.Currency) != "INR" {
			if _, uErr := tx.Exec(ctx, `UPDATE payments SET status = 'MISMATCH', updated_at = NOW() WHERE id = $1`, pID); uErr != nil {
				return uErr
			}
			finalStatus = "MISMATCH"
			return nil
		}

		if _, uErr := tx.Exec(ctx, `
			UPDATE payments SET status = 'PAID', gateway_payment_id = $2, updated_at = NOW() WHERE id = $1
		`, pID, body.GatewayPaymentID); uErr != nil {
			return uErr
		}
		switch regStatus {
		case "PENDING_PAYMENT":
			if _, uErr := tx.Exec(ctx, `
				UPDATE event_registrations
				SET registration_status = 'REGISTERED', hold_expires_at = NULL
				WHERE id = $1
			`, regID); uErr != nil {
				return uErr
			}
			if _, uErr := tx.Exec(ctx, `SELECT public.tekron_sync_registration_count($1)`, regID); uErr != nil {
				return uErr
			}
			if teamID.Valid {
				var syncedTeamStatus string
				if sErr := tx.QueryRow(ctx, `SELECT public.tekron_sync_team_status($1)`, uuid.UUID(teamID.Bytes)).Scan(&syncedTeamStatus); sErr != nil {
					return fmt.Errorf("sync team status: %w", sErr)
				}
			}
			if eErr := enqueueEmailJob(ctx, q, "PAYMENT_RECEIPT", regID, pID); eErr != nil {
				return eErr
			}
			if eErr := enqueueEmailJob(ctx, q, "BOOKING_CONFIRMED", regID, pID); eErr != nil {
				return eErr
			}
			finalStatus = "PAID"
		default:
			if err := queueLateRefund(ctx, tx, q, &uid, pID, regStatus, r.RemoteAddr); err != nil {
				return err
			}
			finalStatus = "REFUND_PENDING"
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	if finalStatus == "MISMATCH" {
		httputil.HandleError(w, httputil.Conflict("PAYMENT_MISMATCH", "Paid amount or currency does not match order"))
		return
	}
	slog.InfoContext(ctx, "payment confirmed", slog.String("payment_id", paymentID.String()), slog.String("status", finalStatus))
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"paymentId": paymentID, "status": finalStatus})
}

func (h *Handler) handleWebhook(w http.ResponseWriter, r *http.Request) {
	if h.cfg.PaymentsMode == "off" {
		httputil.HandleError(w, httputil.Conflict("PAYMENTS_DISABLED", "Payments are disabled"))
		return
	}
	if h.cfg.PaymentsMode == "live" && h.gateway.Name() == "fake" {
		httputil.HandleError(w, httputil.Conflict("GATEWAY_NOT_CONFIGURED", "Live payment gateway adapter is not configured"))
		return
	}
	rawBody, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		httputil.HandleError(w, httputil.BadRequest("Failed to read webhook body"))
		return
	}
	sig := r.Header.Get("X-Razorpay-Signature")
	if sig == "" {
		sig = r.Header.Get("X-Gateway-Signature")
	}
	if strings.TrimSpace(sig) == "" {
		httputil.WriteProblem(w, 401, "INVALID_SIGNATURE", "Missing signature")
		return
	}
	ev, err := h.gateway.ParseWebhook(rawBody, sig)
	if err != nil {
		slog.WarnContext(r.Context(), "invalid payment webhook signature")
		httputil.WriteProblem(w, http.StatusUnauthorized, "INVALID_SIGNATURE", err.Error())
		return
	}
	if evID := strings.TrimSpace(r.Header.Get("X-Razorpay-Event-Id")); evID != "" {
		ev.EventID = evID
	}

	ctx := r.Context()
	var duplicate bool
	err = database.WithSystemTx(ctx, h.pool, func(tx pgx.Tx, q *sqlc.Queries) error {
		if _, sErr := tx.Exec(ctx, `SELECT set_config('app.global_role', 'PLATFORM_ADMIN', true)`); sErr != nil {
			return sErr
		}
		var pID, regID uuid.UUID
		var pStatus string
		var pAmount int64
		var seenRaw []byte
		var storedRefund, storedPayment, storedRefundError string

		var qErr error
		switch {
		case ev.GatewayOrderID != "":
			qErr = tx.QueryRow(ctx, `SELECT registration_id FROM payments WHERE gateway_order_id = $1`, ev.GatewayOrderID).Scan(&regID)
		case ev.GatewayPaymentID != "":
			qErr = tx.QueryRow(ctx, `SELECT registration_id FROM payments WHERE gateway_payment_id = $1`, ev.GatewayPaymentID).Scan(&regID)
		default:
			return nil
		}
		if errors.Is(qErr, pgx.ErrNoRows) {
			return nil
		}
		if qErr != nil {
			return qErr
		}
		// Canonical per-registration lock prevents AB-BA deadlocks with cancelRegistration/confirmPayment.
		if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('reg:' || $1::text, 0))`, regID); lErr != nil {
			return lErr
		}

		if ev.GatewayOrderID != "" {
			qErr = tx.QueryRow(ctx, `
				SELECT id, registration_id, status::text, amount_paise, webhook_event_ids, coalesce(gateway_refund_id,''), coalesce(gateway_payment_id,''), coalesce(refund_error,'')
				FROM payments WHERE gateway_order_id = $1 FOR UPDATE
			`, ev.GatewayOrderID).Scan(&pID, &regID, &pStatus, &pAmount, &seenRaw, &storedRefund, &storedPayment, &storedRefundError)
		} else {
			qErr = tx.QueryRow(ctx, `
				SELECT id, registration_id, status::text, amount_paise, webhook_event_ids, coalesce(gateway_refund_id,''), coalesce(gateway_payment_id,''), coalesce(refund_error,'')
				FROM payments WHERE gateway_payment_id = $1 FOR UPDATE
			`, ev.GatewayPaymentID).Scan(&pID, &regID, &pStatus, &pAmount, &seenRaw, &storedRefund, &storedPayment, &storedRefundError)
		}
		if errors.Is(qErr, pgx.ErrNoRows) {
			return nil
		}
		if qErr != nil {
			return qErr
		}

		if ev.EventType == "refund.processed" || ev.EventType == "refund.failed" {
			if (storedRefund != "" && storedRefund != ev.GatewayRefundID) ||
				(ev.GatewayPaymentID != "" && storedPayment != ev.GatewayPaymentID) {
				return httputil.Conflict("REFUND_MISMATCH", "Refund receipt does not match the payment")
			}
		}

		var seen []string
		if err := json.Unmarshal(seenRaw, &seen); err != nil {
			return fmt.Errorf("read webhook history: %w", err)
		}
		for _, id := range seen {
			if id == ev.EventID && ev.EventID != "" {
				duplicate = true
				return nil
			}
		}
		if ev.EventID != "" {
			seen = append(seen, ev.EventID)
		}
		seenJSON, encodeErr := json.Marshal(seen)
		if encodeErr != nil {
			return fmt.Errorf("encode webhook ids: %w", encodeErr)
		}

		switch ev.EventType {
		case "payment.captured":
			if !CanTransitionPayment(pStatus, "PAID") {
				if ev.EventID != "" {
					_, uErr := tx.Exec(ctx, `UPDATE payments SET webhook_event_ids = $2::jsonb, updated_at = NOW() WHERE id = $1`, pID, string(seenJSON))
					return uErr
				}
				return nil
			}
			if (ev.AmountPaise > 0 && ev.AmountPaise != pAmount) || (ev.Currency != "" && strings.ToUpper(ev.Currency) != "INR") {
				_, uErr := tx.Exec(ctx, `
					UPDATE payments SET status = 'MISMATCH', webhook_event_ids = $2::jsonb, raw = $3::jsonb, updated_at = NOW() WHERE id = $1
				`, pID, string(seenJSON), string(ev.Raw))
				return uErr
			}
			if _, uErr := tx.Exec(ctx, `
				UPDATE payments SET status = 'PAID', gateway_payment_id = $2, webhook_event_ids = $3::jsonb, raw = $4::jsonb, updated_at = NOW() WHERE id = $1
			`, pID, ev.GatewayPaymentID, string(seenJSON), string(ev.Raw)); uErr != nil {
				return uErr
			}

			// Acquire locks in canonical order: events -> event_registrations.
			var eventID uuid.UUID
			if qErr := tx.QueryRow(ctx, `SELECT event_id FROM event_registrations WHERE id = $1`, regID).Scan(&eventID); qErr != nil {
				return qErr
			}
			if _, lErr := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, eventID); lErr != nil {
				return lErr
			}
			var regStatus string
			var teamID pgtype.UUID
			if qErr := tx.QueryRow(ctx, `SELECT team_id, `+captureRegistrationState+` FROM event_registrations WHERE id = $1 FOR UPDATE`, regID).Scan(&teamID, &regStatus); qErr != nil {
				return qErr
			}

			switch regStatus {
			case "PENDING_PAYMENT":
				if _, uErr := tx.Exec(ctx, `UPDATE event_registrations SET registration_status = 'REGISTERED', hold_expires_at = NULL WHERE id = $1`, regID); uErr != nil {
					return uErr
				}
				if _, uErr := tx.Exec(ctx, `SELECT public.tekron_sync_registration_count($1)`, regID); uErr != nil {
					return uErr
				}
				if teamID.Valid {
					var syncedTeamStatus string
					if sErr := tx.QueryRow(ctx, `SELECT public.tekron_sync_team_status($1)`, uuid.UUID(teamID.Bytes)).Scan(&syncedTeamStatus); sErr != nil {
						return fmt.Errorf("sync team status: %w", sErr)
					}
				}
				if eErr := enqueueEmailJob(ctx, q, "PAYMENT_RECEIPT", regID, pID); eErr != nil {
					return eErr
				}
				if eErr := enqueueEmailJob(ctx, q, "BOOKING_CONFIRMED", regID, pID); eErr != nil {
					return eErr
				}
			default:
				return queueLateRefund(ctx, tx, q, nil, pID, regStatus, r.RemoteAddr)
			}

		case "payment.failed":
			if CanTransitionPayment(pStatus, "FAILED") {
				_, uErr := tx.Exec(ctx, `
					UPDATE payments SET status = 'FAILED', webhook_event_ids = $2::jsonb, raw = $3::jsonb, updated_at = NOW() WHERE id = $1
				`, pID, string(seenJSON), string(ev.Raw))
				return uErr
			}
			if ev.EventID != "" {
				_, uErr := tx.Exec(ctx, `UPDATE payments SET webhook_event_ids = $2::jsonb, updated_at = NOW() WHERE id = $1`, pID, string(seenJSON))
				return uErr
			}

		case "refund.processed":
			if (ev.AmountPaise != 0 && ev.AmountPaise != pAmount) || (h.gateway.Name() == "razorpay" && (ev.AmountPaise <= 0 || ev.GatewayRefundID == "")) {
				return httputil.Conflict("REFUND_MISMATCH", "Full refund not verified")
			}
			// Never mark a previously failed refund as completed.
			if storedRefundError != "" && storedRefundError != refundSubmissionUncertain {
				if ev.EventID != "" {
					if _, uErr := tx.Exec(ctx, `UPDATE payments SET webhook_event_ids = $2::jsonb, updated_at = NOW() WHERE id = $1`, pID, string(seenJSON)); uErr != nil {
						return uErr
					}
				}
				if err := writePaymentAudit(ctx, tx, nil, pID, "REFUND_PROCESSED_IGNORED_AFTER_FAILURE", map[string]any{"gatewayRefundId": ev.GatewayRefundID, "priorError": storedRefundError}, r.RemoteAddr); err != nil {
					return fmt.Errorf("payment audit: %w", err)
				}
				return nil
			}
			if CanTransitionPayment(pStatus, "REFUNDED") {
				if _, uErr := tx.Exec(ctx, `
					UPDATE payments SET status = 'REFUNDED', refund_error=NULL, gateway_refund_id = COALESCE(NULLIF($2, ''), gateway_refund_id), webhook_event_ids = $3::jsonb, raw = $4::jsonb, updated_at = NOW() WHERE id = $1
				`, pID, ev.GatewayRefundID, string(seenJSON), string(ev.Raw)); uErr != nil {
					return uErr
				}
				if err := writePaymentAudit(ctx, tx, nil, pID, "REFUND_SUCCEEDED", map[string]any{"gatewayRefundId": ev.GatewayRefundID}, r.RemoteAddr); err != nil {
					return fmt.Errorf("payment audit: %w", err)
				}
				if eErr := enqueueEmailJob(ctx, q, "CANCELLATION_REFUND", regID, pID); eErr != nil {
					return eErr
				}
			} else if ev.EventID != "" {
				_, uErr := tx.Exec(ctx, `UPDATE payments SET webhook_event_ids = $2::jsonb, updated_at = NOW() WHERE id = $1`, pID, string(seenJSON))
				return uErr
			}

		case "refund.failed":
			if pStatus == "REFUNDED" {
				if ev.EventID != "" {
					_, uErr := tx.Exec(ctx, `UPDATE payments SET webhook_event_ids = $2::jsonb, updated_at = NOW() WHERE id = $1`, pID, string(seenJSON))
					return uErr
				}
				return nil
			}
			if _, uErr := tx.Exec(ctx, `
				UPDATE payments
				SET refund_error = $2,
				    gateway_refund_id = COALESCE(NULLIF($3, ''), gateway_refund_id),
				    webhook_event_ids = $4::jsonb,
				    raw = $5::jsonb,
				    updated_at = NOW()
				WHERE id = $1
			`, pID, refundFailedError, ev.GatewayRefundID, string(seenJSON), string(ev.Raw)); uErr != nil {
				return uErr
			}
			if err := writePaymentAudit(ctx, tx, nil, pID, "REFUND_FAILED", map[string]any{"gatewayRefundId": ev.GatewayRefundID, "gatewayPaymentId": ev.GatewayPaymentID, "eventId": ev.EventID}, r.RemoteAddr); err != nil {
				return fmt.Errorf("payment audit: %w", err)
			}
			if nErr := notifyRefundFailureStaff(ctx, tx, pID, regID, ev.GatewayRefundID); nErr != nil {
				return fmt.Errorf("notify refund failure staff: %w", nErr)
			}
		}
		return nil
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	slog.InfoContext(ctx, "webhook processed", slog.String("event_type", ev.EventType), slog.Bool("duplicate", duplicate))
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"received": true, "duplicate": duplicate})
}

func notifyRefundFailureStaff(ctx context.Context, tx pgx.Tx, paymentID, regID uuid.UUID, gatewayRefundID string) error {
	rows, err := tx.Query(ctx, `
		SELECT DISTINCT fm.user_id
		FROM event_registrations r
		JOIN events e ON e.id = r.event_id
		JOIN fest_members fm ON fm.fest_id = e.fest_id
		WHERE r.id = $1
		  AND fm.active = true
		  AND fm.user_id IS NOT NULL
		  AND fm.fest_role::text IN ('SRC', 'SRC_2YR', 'SRC_1YR')
	`, regID)
	if err != nil {
		return fmt.Errorf("lookup refund staff recipients: %w", err)
	}
	recipients := make([]uuid.UUID, 0, 4)
	for rows.Next() {
		var uid uuid.UUID
		if sErr := rows.Scan(&uid); sErr != nil {
			rows.Close()
			return fmt.Errorf("scan refund staff recipient: %w", sErr)
		}
		recipients = append(recipients, uid)
	}
	if rErr := rows.Err(); rErr != nil {
		rows.Close()
		return fmt.Errorf("iterate refund staff recipients: %w", rErr)
	}
	rows.Close()

	for _, staffID := range recipients {
		idem := fmt.Sprintf("refund_failed:%s:%s:%s", paymentID.String(), staffID.String(), gatewayRefundID)
		if nErr := notifications.Enqueue(ctx, tx, notifications.EnqueueParams{
			UserID: staffID,
			Type:   "SYSTEM_ALERT",
			Title:  "Refund failed — manual review required",
			Body:   fmt.Sprintf("A refund for payment %s failed at the gateway. Do not assume the refund completed.", paymentID.String()[:8]),
			Metadata: map[string]any{
				"paymentId":       paymentID.String(),
				"registrationId":  regID.String(),
				"gatewayRefundId": gatewayRefundID,
				"eventType":       "refund.failed",
			},
			PreferenceGate:    "bypass",
			Priority:          "HIGH",
			IdempotencyString: idem,
		}); nErr != nil {
			return fmt.Errorf("enqueue refund failure alert: %w", nErr)
		}
	}
	return nil
}

func (h *Handler) staffRefund(w http.ResponseWriter, _ *http.Request) {
	httputil.HandleError(w, httputil.Forbidden("Organiser roles cannot initiate, approve, or reject refunds; refunds are processed by the backend payment-gateway workflow"))
}

func (h *Handler) listStaffPayments(w http.ResponseWriter, r *http.Request) {
	uid, err := httputil.RequireUserID(r)
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	eventFilter := strings.TrimSpace(r.URL.Query().Get("eventId"))
	statusFilter := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("status")))
	qFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))

	ctx := r.Context()
	type row struct {
		ID               uuid.UUID `json:"id"`
		RegistrationID   uuid.UUID `json:"registrationId"`
		ParticipantName  string    `json:"participantName"`
		ParticipantEmail string    `json:"participantEmail"`
		EventID          uuid.UUID `json:"eventId"`
		EventTitle       string    `json:"eventTitle"`
		Gateway          string    `json:"gateway"`
		GatewayOrderID   string    `json:"gatewayOrderId"`
		GatewayPaymentID *string   `json:"gatewayPaymentId"`
		GatewayRefundID  *string   `json:"gatewayRefundId"`
		RefundReason     *string   `json:"refundReason"`
		RefundError      *string   `json:"refundError"`
		AmountPaise      int64     `json:"amountPaise"`
		IsTest           bool      `json:"isTest"`
		Status           string    `json:"status"`
		CreatedAt        time.Time `json:"createdAt"`
	}
	type summary struct {
		Total    int   `json:"total"`
		Paid     int64 `json:"paidPaise"`
		Failed   int   `json:"failed"`
		Created  int   `json:"created"`
		Test     int64 `json:"testPaise"`
		Pending  int   `json:"pendingRefunds"`
		Refunded int64 `json:"refundedPaise"`
	}
	var totals summary
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	if offset < 0 || offset > 1000000 || len(qFilter) > 120 {
		httputil.HandleError(w, httputil.BadRequest("Invalid page or filter"))
		return
	}
	out := make([]row, 0, 50)
	err = database.WithUserContextReadOnlyTx(ctx, h.pool, uid, func(tx pgx.Tx, _ *sqlc.Queries) error {
		subj, sErr := festauthz.LoadSubject(ctx, tx, uid)
		if sErr != nil {
			return sErr
		}
		hasFestWide := festauthz.Allow(subj, festauthz.CapViewPaymentStatus, festauthz.Target{})
		allowedDepts := make(map[uuid.UUID]struct{}, 2)
		if !hasFestWide {
			for _, m := range subj.Memberships {
				if m.Role == festauthz.RoleHEAD && m.DepartmentID != nil {
					allowedDepts[*m.DepartmentID] = struct{}{}
				}
			}
			if len(allowedDepts) == 0 {
				return httputil.Forbidden("Payment status requires SRC_2YR, SRC_1YR, or HEAD role")
			}
		}
		mode := r.URL.Query().Get("mode")
		if mode != "" && mode != "test" && mode != "live" {
			return httputil.BadRequest("Invalid payment mode")
		}
		gateway := strings.TrimSpace(r.URL.Query().Get("gateway"))
		var from, until *time.Time
		for key, dest := range map[string]**time.Time{"from": &from, "until": &until} {
			if raw := r.URL.Query().Get(key); raw != "" {
				date, err := time.ParseInLocation("2006-01-02", raw, time.FixedZone("IST", 19800))
				if err != nil {
					return httputil.BadRequest("Invalid report date")
				}
				if key == "until" {
					date = date.AddDate(0, 0, 1)
				}
				*dest = &date
			}
		}
		if from != nil && until != nil && !from.Before(*until) {
			return httputil.BadRequest("Invalid date range")
		}
		const filtered = ` FROM public.tekron_staff_transactions($1,$2,$3)
 WHERE ($4::text='' OR is_test=($4='test')) AND ($5::text='' OR lower(gateway)=lower($5))
 AND ($6::timestamptz IS NULL OR created_at>=$6) AND ($7::timestamptz IS NULL OR created_at<$7) `
		if r.URL.Query().Get("summary") == "1" {
			if err := tx.QueryRow(ctx, `SELECT count(*),coalesce(sum(amount) FILTER(WHERE status='PAID' AND NOT is_test),0)::bigint,coalesce(sum(amount) FILTER(WHERE status='PAID' AND is_test),0)::bigint,
 count(*) FILTER(WHERE status='REFUND_PENDING' AND NOT is_test),coalesce(sum(amount) FILTER(WHERE status='REFUNDED' AND NOT is_test),0)::bigint
,count(*) FILTER(WHERE status='FAILED' AND NOT is_test), count(*) FILTER(WHERE status='CREATED' AND NOT is_test)`+filtered, eventFilter, statusFilter, qFilter, mode, gateway, from, until).Scan(&totals.Total, &totals.Paid, &totals.Test, &totals.Pending, &totals.Refunded, &totals.Failed, &totals.Created); err != nil {
				return err
			}
		}
		var rows pgx.Rows
		var qErr error
		if r.URL.Query().Get("summary") == "1" {
			rows, qErr = tx.Query(ctx, `SELECT *`+filtered+` ORDER BY created_at DESC,id LIMIT 200 OFFSET $8`, eventFilter, statusFilter, qFilter, mode, gateway, from, until, offset)
		} else {
			rows, qErr = tx.Query(ctx, `
			SELECT * FROM public.tekron_payment_report($1,$2,$3)
        `, eventFilter, statusFilter, qFilter)
		}
		if qErr != nil {
			return qErr
		}
		defer rows.Close()
		for rows.Next() {
			var item row
			var deptID *uuid.UUID
			if sErr := rows.Scan(
				&item.ID, &item.RegistrationID, &item.ParticipantName, &item.ParticipantEmail, &item.EventID, &item.EventTitle, &deptID,
				&item.Gateway, &item.GatewayOrderID, &item.GatewayPaymentID, &item.GatewayRefundID,
				&item.RefundReason, &item.RefundError, &item.AmountPaise, &item.IsTest, &item.Status, &item.CreatedAt,
			); sErr != nil {
				return sErr
			}
			if !hasFestWide {
				if deptID == nil {
					continue
				}
				if _, ok := allowedDepts[*deptID]; !ok {
					continue
				}
			}
			out = append(out, item)
		}
		return rows.Err()
	})
	if err != nil {
		httputil.HandleError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]any{"payments": out, "summary": totals})
}
