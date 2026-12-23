package payment

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const defaultRazorpayBaseURL = "https://api.razorpay.com/v1"

// RazorpayGateway implements PaymentGateway against Razorpay's REST API v1.
type RazorpayGateway struct {
	keyID         string
	keySecret     string
	webhookSecret string
	baseURL       string
	client        *http.Client
}

// NewRazorpayGateway constructs a RazorpayGateway with a bounded-timeout HTTP client.
func NewRazorpayGateway(keyID, keySecret, webhookSecret, baseURL string) *RazorpayGateway {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = defaultRazorpayBaseURL
	}
	return &RazorpayGateway{
		keyID:         strings.TrimSpace(keyID),
		keySecret:     strings.TrimSpace(keySecret),
		webhookSecret: strings.TrimSpace(webhookSecret),
		baseURL:       strings.TrimRight(baseURL, "/"),
		client:        &http.Client{Timeout: 15 * time.Second},
	}
}

// Name returns "razorpay".
func (g *RazorpayGateway) Name() string { return "razorpay" }

// CreateOrder calls POST /v1/orders using server-derived integer paise.
func (g *RazorpayGateway) CreateOrder(ctx context.Context, req OrderRequest) (OrderResponse, error) {
	if g.keyID == "" || g.keySecret == "" {
		return OrderResponse{}, errors.New("razorpay credentials are not configured")
	}
	bodyBytes, err := json.Marshal(map[string]any{
		"amount":   req.AmountPaise,
		"currency": req.Currency,
		"receipt":  req.Receipt,
	})
	if err != nil {
		return OrderResponse{}, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, g.baseURL+"/orders", bytes.NewReader(bodyBytes))
	if err != nil {
		return OrderResponse{}, err
	}
	httpReq.SetBasicAuth(g.keyID, g.keySecret)
	httpReq.Header.Set("Content-Type", "application/json")

	resp, err := g.client.Do(httpReq)
	if err != nil {
		return OrderResponse{}, fmt.Errorf("razorpay create order: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return OrderResponse{}, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return OrderResponse{}, fmt.Errorf("razorpay create order status %d", resp.StatusCode)
	}

	var parsed struct {
		ID       string `json:"id"`
		Amount   int64  `json:"amount"`
		Currency string `json:"currency"`
	}
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		return OrderResponse{}, fmt.Errorf("decode razorpay order: %w", err)
	}
	if parsed.ID == "" {
		return OrderResponse{}, errors.New("razorpay order response missing id")
	}

	return OrderResponse{
		Gateway:        g.Name(),
		GatewayOrderID: parsed.ID,
		AmountPaise:    parsed.Amount,
		Currency:       parsed.Currency,
		CheckoutPayload: map[string]any{
			"keyId":       g.keyID,
			"orderId":     parsed.ID,
			"amountPaise": parsed.Amount,
			"currency":    parsed.Currency,
			"mode":        "razorpay",
		},
	}, nil
}

// VerifyCheckoutSignature verifies Razorpay Standard Checkout HMAC-SHA256(key_secret, order_id|payment_id).
func (g *RazorpayGateway) VerifyCheckoutSignature(orderID, paymentID, signature string) error {
	if g.keySecret == "" {
		return errors.New("razorpay key secret is not configured")
	}
	mac := hmac.New(sha256.New, []byte(g.keySecret))
	mac.Write([]byte(orderID + "|" + paymentID))
	expected := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(strings.ToLower(strings.TrimSpace(signature))), []byte(expected)) {
		return errors.New("invalid razorpay checkout signature")
	}
	return nil
}

// ParseWebhook verifies X-Razorpay-Signature over rawBody before parsing JSON.
func (g *RazorpayGateway) ParseWebhook(rawBody []byte, signature string) (WebhookEvent, error) {
	if g.webhookSecret == "" {
		return WebhookEvent{}, errors.New("razorpay webhook secret is not configured")
	}
	mac := hmac.New(sha256.New, []byte(g.webhookSecret))
	mac.Write(rawBody)
	expected := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(strings.ToLower(strings.TrimSpace(signature))), []byte(expected)) {
		return WebhookEvent{}, errors.New("invalid razorpay webhook signature")
	}

	var parsed struct {
		Event   string `json:"event"`
		Payload struct {
			Payment struct {
				Entity struct {
					ID       string `json:"id"`
					OrderID  string `json:"order_id"`
					Amount   int64  `json:"amount"`
					Currency string `json:"currency"`
				} `json:"entity"`
			} `json:"payment"`
			Refund struct {
				Entity struct {
					ID        string `json:"id"`
					PaymentID string `json:"payment_id"`
					Amount    int64  `json:"amount"`
				} `json:"entity"`
			} `json:"refund"`
		} `json:"payload"`
	}
	if err := json.Unmarshal(rawBody, &parsed); err != nil {
		return WebhookEvent{}, fmt.Errorf("parse razorpay webhook: %w", err)
	}

	payEntity := parsed.Payload.Payment.Entity
	refEntity := parsed.Payload.Refund.Entity
	amount := payEntity.Amount
	if strings.HasPrefix(parsed.Event, "refund.") {
		amount = refEntity.Amount
	}
	eventID := fmt.Sprintf("%s:%s:%s", parsed.Event, payEntity.ID, refEntity.ID)

	return WebhookEvent{
		EventID:          eventID,
		EventType:        parsed.Event,
		GatewayOrderID:   payEntity.OrderID,
		GatewayPaymentID: firstNonEmpty(payEntity.ID, refEntity.PaymentID),
		GatewayRefundID:  refEntity.ID,
		AmountPaise:      amount,
		Currency:         payEntity.Currency,
		Raw:              rawBody,
	}, nil
}

// FetchPayment calls GET /v1/payments/{id} to verify live capture status and amount.
func (g *RazorpayGateway) FetchPayment(ctx context.Context, gatewayPaymentID string) (GatewayPaymentStatus, error) {
	if g.keyID == "" || g.keySecret == "" {
		return GatewayPaymentStatus{}, errors.New("razorpay credentials are not configured")
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, g.baseURL+"/payments/"+gatewayPaymentID, nil)
	if err != nil {
		return GatewayPaymentStatus{}, err
	}
	httpReq.SetBasicAuth(g.keyID, g.keySecret)

	resp, err := g.client.Do(httpReq)
	if err != nil {
		return GatewayPaymentStatus{}, fmt.Errorf("razorpay fetch payment: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return GatewayPaymentStatus{}, fmt.Errorf("razorpay fetch payment status %d", resp.StatusCode)
	}

	var parsed struct {
		ID       string `json:"id"`
		OrderID  string `json:"order_id"`
		Status   string `json:"status"`
		Amount   int64  `json:"amount"`
		Currency string `json:"currency"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&parsed); err != nil {
		return GatewayPaymentStatus{}, err
	}
	if parsed.OrderID == "" || parsed.ID != gatewayPaymentID || parsed.Amount <= 0 || parsed.Currency == "" {
		return GatewayPaymentStatus{}, errors.New("incomplete gateway payment")
	}
	status := "CREATED"
	switch strings.ToLower(parsed.Status) {
	case "captured":
		status = "PAID"
	case "failed":
		status = "FAILED"
	}
	return GatewayPaymentStatus{
		GatewayPaymentID: parsed.ID,
		GatewayOrderID:   parsed.OrderID,
		Status:           status,
		AmountPaise:      parsed.Amount,
		Currency:         parsed.Currency,
	}, nil
}

// Refund calls POST /v1/payments/{id}/refund with an idempotency key.
func (g *RazorpayGateway) Refund(ctx context.Context, gatewayPaymentID string, amountPaise int64, idempotencyKey string) (string, error) {
	if g.keyID == "" || g.keySecret == "" {
		return "", errors.New("razorpay credentials are not configured")
	}
	bodyBytes, err := json.Marshal(map[string]any{
		"amount": amountPaise,
		"notes":  map[string]string{"idempotency_key": idempotencyKey},
	})
	if err != nil {
		return "", err
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, g.baseURL+"/payments/"+gatewayPaymentID+"/refund", bytes.NewReader(bodyBytes))
	if err != nil {
		return "", err
	}
	httpReq.SetBasicAuth(g.keyID, g.keySecret)
	httpReq.Header.Set("Content-Type", "application/json")
	if idempotencyKey != "" {
		httpReq.Header.Set("X-Razorpay-Idempotency", idempotencyKey)
	}

	resp, err := g.client.Do(httpReq)
	if err != nil {
		return "", fmt.Errorf("razorpay refund: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("razorpay refund status %d", resp.StatusCode)
	}
	var parsed struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&parsed); err != nil {
		return "", err
	}
	return parsed.ID, nil
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}
