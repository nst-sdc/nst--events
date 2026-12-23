package tekronreg

import (
	"strings"
	"testing"
)

func TestGenerateCode(t *testing.T) {
	code, err := generateCode(6)
	if err != nil {
		t.Fatalf("generateCode(6) failed: %v", err)
	}
	if len(code) != 6 {
		t.Fatalf("len(code) = %d, want 6", len(code))
	}
	for _, ch := range code {
		if !strings.ContainsRune(joinCodeAlphabet, ch) {
			t.Fatalf("unexpected char %q in join code %q", ch, code)
		}
	}

	secret, err := generateSecretHex(32)
	if err != nil {
		t.Fatalf("generateSecretHex(32) failed: %v", err)
	}
	if len(secret) != 64 {
		t.Fatalf("len(secret) = %d, want 64", len(secret))
	}
}
