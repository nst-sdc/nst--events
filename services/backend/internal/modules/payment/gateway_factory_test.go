package payment

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
)

func TestSelectGatewayStrictModes(t *testing.T) {
	ctx := context.Background()

	// off mode: DisabledGateway fails closed on every mutation.
	gw, err := SelectGateway("off", "", "", "", "", true)
	if err != nil {
		t.Fatalf("off mode unexpected error: %v", err)
	}
	if gw.Name() != "disabled" {
		t.Fatalf("expected disabled gateway for off mode, got %q", gw.Name())
	}
	if _, err := gw.CreateOrder(ctx, OrderRequest{RegistrationID: uuid.New(), AmountPaise: 1000, Currency: "INR"}); !errors.Is(err, ErrPaymentsDisabled) {
		t.Fatalf("expected ErrPaymentsDisabled on CreateOrder, got %v", err)
	}
	if _, err := gw.Refund(ctx, "pay_1", 1000, "idem-1"); !errors.Is(err, ErrPaymentsDisabled) {
		t.Fatalf("expected ErrPaymentsDisabled on Refund, got %v", err)
	}

	// test mode without keys: FakeGateway allowed.
	gw, err = SelectGateway("test", "", "", "whsec_1", "", true)
	if err != nil || gw.Name() != "fake" {
		t.Fatalf("expected fake gateway in test mode without keys, got %v (%v)", gw, err)
	}

	if _, err := SelectGateway("test", "rzp_live_invalid", "unused", "", "", false); err == nil {
		t.Fatal("test gateway accepted a non-sandbox key")
	}
	// test mode with sandbox keys: RazorpayGateway selected.
	gw, err = SelectGateway("test", "rzp_test_123", "sec_123", "whsec_123", "", true)
	if err != nil || gw.Name() != "razorpay" {
		t.Fatalf("expected razorpay gateway in test mode with keys, got %v (%v)", gw, err)
	}

	// live mode without keys: must error, NEVER fall back to FakeGateway.
	if _, err := SelectGateway("live", "", "", "", "", true); err == nil {
		t.Fatal("expected error for live mode without credentials")
	}
	// live mode with rzp_test_ key: must error.
	if _, err := SelectGateway("live", "rzp_test_abc", "sec_abc", "whsec_abc", "", true); err == nil {
		t.Fatal("expected error for live mode with rzp_test_ key")
	}
	// live mode API without webhook secret: must error.
	if _, err := SelectGateway("live", "rzp_live_abc", "sec_abc", "", "", true); err == nil {
		t.Fatal("expected error for live mode API without webhook secret")
	}
	// live mode worker without webhook secret: allowed when keys are valid live keys.
	gw, err = SelectGateway("live", "rzp_live_abc", "sec_abc", "", "", false)
	if err != nil || gw.Name() != "razorpay" {
		t.Fatalf("expected razorpay gateway for live worker, got %v (%v)", gw, err)
	}

	// NewHandler in live mode without credentials must fail closed to DisabledGateway, never FakeGateway.
	h := NewHandler(nil, config.Config{PaymentsMode: "live"}, nil)
	if h.gateway.Name() != "disabled" {
		t.Fatalf("NewHandler in live mode without credentials must fail closed to disabled, got %q", h.gateway.Name())
	}

	// Unknown mode must error.
	if _, err := SelectGateway("bogus", "", "", "", "", true); err == nil {
		t.Fatal("expected error for unknown PAYMENTS_MODE")
	}
}
