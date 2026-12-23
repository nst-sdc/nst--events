package payment

import (
	"context"
	"errors"
	"fmt"
	"strings"
)

// ErrPaymentsDisabled is returned when a payment operation is attempted while PAYMENTS_MODE=off.
var ErrPaymentsDisabled = errors.New("payments are disabled (PAYMENTS_MODE=off)")

// DisabledGateway fails closed on every operation. It is used for PAYMENTS_MODE=off
// and when PAYMENTS_MODE=live lacks valid credentials so FakeGateway is never used.
type DisabledGateway struct {
	Reason error
}

func (g DisabledGateway) err() error {
	if g.Reason != nil {
		return g.Reason
	}
	return ErrPaymentsDisabled
}

// Name returns the disabled gateway identifier.
func (g DisabledGateway) Name() string { return "disabled" }

// CreateOrder rejects order creation when payments are disabled.
func (g DisabledGateway) CreateOrder(context.Context, OrderRequest) (OrderResponse, error) {
	return OrderResponse{}, g.err()
}

// VerifyCheckoutSignature rejects checkout verification when payments are disabled.
func (g DisabledGateway) VerifyCheckoutSignature(string, string, string) error {
	return g.err()
}

// ParseWebhook rejects webhook parsing when payments are disabled.
func (g DisabledGateway) ParseWebhook([]byte, string) (WebhookEvent, error) {
	return WebhookEvent{}, g.err()
}

// FetchPayment rejects payment lookups when payments are disabled.
func (g DisabledGateway) FetchPayment(context.Context, string) (GatewayPaymentStatus, error) {
	return GatewayPaymentStatus{}, g.err()
}

// Refund rejects refund requests when payments are disabled.
func (g DisabledGateway) Refund(context.Context, string, int64, string) (string, error) {
	return "", g.err()
}

// SelectGateway is the single authoritative gateway selector for both API handlers and workers.
//   - "off": returns DisabledGateway (never executes real or fake transactions).
//   - "test": uses RazorpayGateway if sandbox keys are configured, else FakeGateway.
//   - "live": requires Razorpay live keys (rejects empty or rzp_test_ keys) and NEVER falls back to FakeGateway.
//
// When requireWebhookSecret is true (API mode), RAZORPAY_WEBHOOK_SECRET is mandatory in live mode.
func SelectGateway(mode, keyID, keySecret, webhookSecret, legacyWebhookSecret string, requireWebhookSecret bool) (PaymentGateway, error) {
	mode = strings.ToLower(strings.TrimSpace(mode))
	keyID = strings.TrimSpace(keyID)
	keySecret = strings.TrimSpace(keySecret)
	webhookSecret = strings.TrimSpace(webhookSecret)

	switch mode {
	case "", "off":
		return DisabledGateway{Reason: ErrPaymentsDisabled}, nil
	case "test":
		if keyID != "" || keySecret != "" {
			if !strings.HasPrefix(keyID, "rzp_test_") || keySecret == "" {
				return nil, errors.New("test mode requires a complete sandbox key pair")
			}
			return NewRazorpayGateway(keyID, keySecret, webhookSecret, ""), nil
		}
		return FakeGateway{WebhookSecret: firstNonEmpty(webhookSecret, legacyWebhookSecret)}, nil
	case "live":
		if keyID == "" || keySecret == "" {
			return nil, errors.New("PAYMENTS_MODE=live requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET; refusing FakeGateway fallback")
		}
		if strings.HasPrefix(keyID, "rzp_test_") {
			return nil, errors.New("PAYMENTS_MODE=live forbids rzp_test_ keys")
		}
		if requireWebhookSecret && webhookSecret == "" {
			return nil, errors.New("PAYMENTS_MODE=live requires RAZORPAY_WEBHOOK_SECRET")
		}
		return NewRazorpayGateway(keyID, keySecret, webhookSecret, ""), nil
	default:
		return nil, fmt.Errorf("unsupported PAYMENTS_MODE %q (expected off, test, or live)", mode)
	}
}
