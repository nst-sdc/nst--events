package checkin

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestTicketTokenRotationAndWindow(t *testing.T) {
	secret := "0123456789abcdef0123456789abcdef"
	regID := uuid.New()
	now := time.Unix(1797600000, 0).UTC()

	tok := ComputeTicketToken(secret, regID, now)
	if !VerifyTicketToken(secret, regID, tok, now) {
		t.Fatal("expected current step token to verify")
	}
	if !VerifyTicketToken(secret, regID, tok, now.Add(45*time.Second)) {
		t.Fatal("expected token within +2 steps to verify")
	}
	if VerifyTicketToken(secret, regID, tok, now.Add(120*time.Second)) {
		t.Fatal("expected expired token (+4 steps) to fail")
	}
	if VerifyTicketToken(secret, uuid.New(), tok, now) {
		t.Fatal("expected mismatched registration ID to fail")
	}
}

func TestSharedQRTestVector(t *testing.T) {
	secret := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	regID := uuid.MustParse("11111111-2222-3333-4444-555555555555")
	at := time.Unix(1797695550, 0).UTC()
	want := "11111111-2222-3333-4444-555555555555.144f3ffee9cc14cffd077cbd3ec5d456"

	got := ComputeTicketToken(secret, regID, at)
	if got != want {
		t.Fatalf("ComputeTicketToken() = %q, want %q", got, want)
	}
	if !VerifyTicketToken(secret, regID, want, at) {
		t.Fatal("expected exact test vector to verify")
	}
	// Allowed +/- 2 steps (60s) clock drift
	if !VerifyTicketToken(secret, regID, want, at.Add(-60*time.Second)) {
		t.Fatal("expected -2 step drift to verify")
	}
	if !VerifyTicketToken(secret, regID, want, at.Add(60*time.Second)) {
		t.Fatal("expected +2 step drift to verify")
	}
	// Expired beyond +/- 2 steps (90s)
	if VerifyTicketToken(secret, regID, want, at.Add(90*time.Second)) {
		t.Fatal("expected +3 step expired token to fail")
	}
	// Invalid signature
	if VerifyTicketToken(secret, regID, "11111111-2222-3333-4444-555555555555.00000000000000000000000000000000", at) {
		t.Fatal("expected invalid signature to fail")
	}
}

func TestVerifyTicketTokenRejectsEmptySecret(t *testing.T) {
	regID := uuid.New()
	now := time.Unix(1797600000, 0).UTC()
	forged := ComputeTicketToken("", regID, now)
	if VerifyTicketToken("", regID, forged, now) {
		t.Fatal("expected empty ticket_secret to be rejected")
	}
	if VerifyTicketToken("   ", regID, ComputeTicketToken("   ", regID, now), now) {
		t.Fatal("expected whitespace-only ticket_secret to be rejected")
	}
}

func BenchmarkVerifyTicketToken(b *testing.B) {
	secret := "0123456789abcdef0123456789abcdef"
	regID := uuid.New()
	now := time.Unix(1797600000, 0).UTC()
	tok := ComputeTicketToken(secret, regID, now)

	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		if !VerifyTicketToken(secret, regID, tok, now) {
			b.Fatal("verify failed")
		}
	}
}

func BenchmarkConcurrentTicketVerification(b *testing.B) {
	id, now := uuid.New(), time.Now()
	secret := uuid.NewString()
	token := ComputeTicketToken(secret, id, now)
	b.ReportAllocs()
	b.ResetTimer()
	b.RunParallel(func(pb *testing.PB) {
		for pb.Next() {
			if !VerifyTicketToken(secret, id, token, now) {
				b.Error("valid ticket rejected")
				return
			}
		}
	})
}
