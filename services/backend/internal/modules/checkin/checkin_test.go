package checkin

import (
	"testing"
)

func TestIsValidTicketToken(t *testing.T) {
	valid := []string{
		"0123456789abcdef0123456789abcdef",
		"  abcdef0123456789abcdef0123456789  ",
		"a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
	}
	for _, tok := range valid {
		if !IsValidTicketToken(tok) {
			t.Errorf("expected valid static ticket token %q to pass", tok)
		}
	}

	invalid := []string{
		"",
		"   ",
		"short",
		"11111111-2222-3333-4444-555555555555.144f3ffee9cc14cffd077cbd3ec5d456", // legacy rotating token
		"user@example.com",
		"0123456789ABCDEF0123456789ABCDEF", // uppercase rejected
		"0123456789abcdef0123456789abcdef!",
		"0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0", // 65 chars
	}
	for _, tok := range invalid {
		if IsValidTicketToken(tok) {
			t.Errorf("expected invalid ticket token %q to be rejected", tok)
		}
	}
}

func BenchmarkIsValidTicketToken(b *testing.B) {
	tok := "0123456789abcdef0123456789abcdef"
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		if !IsValidTicketToken(tok) {
			b.Fatal("valid token rejected")
		}
	}
}

func TestCSVSafeCell(t *testing.T) {
	if got := csvSafeCell("=cmd|'/C calc'!A0"); got != "'=cmd|'/C calc'!A0" {
		t.Fatalf("expected formula neutralization, got %q", got)
	}
	if got := csvSafeCell("+919876543210"); got != "'+919876543210" {
		t.Fatalf("expected plus neutralization, got %q", got)
	}
	if got := csvSafeCell("Alice Smith"); got != "Alice Smith" {
		t.Fatalf("expected plain text unchanged, got %q", got)
	}
}
