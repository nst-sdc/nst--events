package payment

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"testing"
)

func TestCanTransitionPayment(t *testing.T) {
	tests := []struct {
		from string
		to   string
		want bool
	}{
		{"CREATED", "PAID", true},
		{"CREATED", "FAILED", true},
		{"FAILED", "PAID", true},
		{"PAID", "CREATED", false},
		{"PAID", "FAILED", false},
		{"PAID", "REFUND_PENDING", true},
		{"PAID", "REFUNDED", true},
		{"REFUND_PENDING", "REFUNDED", true},
		{"REFUNDED", "PAID", false},
	}
	for _, tc := range tests {
		if got := CanTransitionPayment(tc.from, tc.to); got != tc.want {
			t.Fatalf("CanTransitionPayment(%q -> %q) = %v, want %v", tc.from, tc.to, got, tc.want)
		}
	}
}

func TestFakeGatewayWebhookVerification(t *testing.T) {
	gw := FakeGateway{WebhookSecret: "test-secret"}
	body := []byte(`{"event_id":"evt_1","event_type":"payment.captured","gateway_order_id":"ord_1","gateway_payment_id":"pay_1","amount_paise":19900}`)
	mac := hmac.New(sha256.New, []byte("test-secret"))
	mac.Write(body)
	sig := hex.EncodeToString(mac.Sum(nil))

	ev, err := gw.ParseWebhook(body, sig)
	if err != nil {
		t.Fatalf("expected valid webhook, got %v", err)
	}
	if ev.EventID != "evt_1" || ev.AmountPaise != 19900 {
		t.Fatalf("unexpected parsed event: %+v", ev)
	}
	if _, err := gw.ParseWebhook(body, "bad-sig"); err == nil {
		t.Fatal("expected invalid signature error")
	}

	unconfigured := FakeGateway{WebhookSecret: ""}
	if _, err := unconfigured.ParseWebhook(body, sig); err == nil {
		t.Fatal("expected error when webhook secret is empty")
	}
	if err := unconfigured.VerifyCheckoutSignature("ord_1", "pay_1", "sig"); err == nil {
		t.Fatal("expected error when checkout secret is empty")
	}
}
