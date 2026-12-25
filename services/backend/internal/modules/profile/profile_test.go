package profile

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestNormalizePhone(t *testing.T) {
	tests := []struct {
		in      string
		want    string
		wantErr bool
	}{
		{"9876543210", "+919876543210", false},
		{"09876543210", "+919876543210", false},
		{"+91 98765-43210", "+919876543210", false},
		{"+1 415 555 0100", "+14155550100", false},
		{"123", "", true},
		{"", "", true},
	}
	for _, tc := range tests {
		got, err := NormalizePhone(tc.in)
		if (err != nil) != tc.wantErr {
			t.Fatalf("NormalizePhone(%q) err=%v wantErr=%v", tc.in, err, tc.wantErr)
		}
		if got != tc.want {
			t.Fatalf("NormalizePhone(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestNormalizeOrganisation(t *testing.T) {
	if got := NormalizeOrganisation("  Newton School, of Technology!! "); got != "newton school of technology" {
		t.Fatalf("got %q", got)
	}
}

func TestPublicTokenValidationAndGeneration(t *testing.T) {
	tok, err := GeneratePublicToken()
	if err != nil {
		t.Fatalf("GeneratePublicToken failed: %v", err)
	}
	if len(tok) != 32 || !IsValidPublicToken(tok) {
		t.Fatalf("unexpected generated token %q", tok)
	}
	tok2, err := GeneratePublicToken()
	if err != nil {
		t.Fatalf("second GeneratePublicToken failed: %v", err)
	}
	if tok == tok2 {
		t.Fatal("generated duplicate public tokens")
	}

	for _, bad := range []string{"", "123", "short-token", "UPPERCASE0123456789012345", "../etc/passwd01234567890", strings.Repeat("a", 65)} {
		if IsValidPublicToken(bad) {
			t.Fatalf("expected invalid token rejected: %q", bad)
		}
	}
}

func TestSanitizeTextAndTags(t *testing.T) {
	if got, err := SanitizeText("  Hello\r\nWorld  ", 280, true, "bio"); err != nil || got != "Hello\nWorld" {
		t.Fatalf("SanitizeText bio = %q, %v", got, err)
	}
	if _, err := SanitizeText("bad\x00bio", 280, true, "bio"); err == nil {
		t.Fatal("expected control character rejected")
	}
	if _, err := SanitizeText(strings.Repeat("a", 281), 280, true, "bio"); err == nil {
		t.Fatal("expected oversized bio rejected")
	}

	tags, err := SanitizeTagList([]string{" Go ", "react", "GO", "", "UI Design"}, 15, 40, "skills")
	if err != nil {
		t.Fatalf("SanitizeTagList error: %v", err)
	}
	if strings.Join(tags, ",") != "Go,react,UI Design" {
		t.Fatalf("unexpected tags: %v", tags)
	}
	tooMany := make([]string, 16)
	for i := range tooMany {
		tooMany[i] = string(rune('a' + i))
	}
	if _, err := SanitizeTagList(tooMany, 15, 40, "skills"); err == nil {
		t.Fatal("expected >15 tags rejected")
	}
}

func TestValidateProfileURL(t *testing.T) {
	cases := []struct {
		raw     string
		https   bool
		hosts   []string
		want    string
		wantErr bool
	}{
		{"", true, []string{"github.com"}, "", false},
		{"https://github.com/tekron", true, []string{"github.com", "www.github.com"}, "https://github.com/tekron", false},
		{"https://www.linkedin.com/in/alice", true, []string{"linkedin.com", "www.linkedin.com", "in.linkedin.com"}, "https://www.linkedin.com/in/alice", false},
		{"https://in.linkedin.com/in/alice", true, []string{"linkedin.com", "www.linkedin.com", "in.linkedin.com"}, "https://in.linkedin.com/in/alice", false},
		{"https://instagram.com/alice", true, []string{"instagram.com", "www.instagram.com"}, "https://instagram.com/alice", false},
		{"http://example.com/site", false, nil, "http://example.com/site", false},
		{"http://github.com/tekron", true, []string{"github.com", "www.github.com"}, "", true},
		{"https://sub.github.com/alice", true, []string{"github.com", "www.github.com"}, "", true},
		{"https://evil.instagram.com/alice", true, []string{"instagram.com", "www.instagram.com"}, "", true},
		{"https://phish.linkedin.com/in/alice", true, []string{"linkedin.com", "www.linkedin.com", "in.linkedin.com"}, "", true},
		{"javascript:alert(1)", false, nil, "", true},
		{"data:text/html,<h1>x</h1>", false, nil, "", true},
		{"https://evil.com/alice", true, []string{"github.com", "www.github.com"}, "", true},
		{"https://user:pass@github.com/alice", true, []string{"github.com", "www.github.com"}, "", true},
		{"https://github.com/alice bob", true, []string{"github.com", "www.github.com"}, "", true},
	}
	for _, tc := range cases {
		got, err := ValidateProfileURL(tc.raw, 300, tc.https, tc.hosts, "url")
		if (err != nil) != tc.wantErr {
			t.Fatalf("ValidateProfileURL(%q) err=%v wantErr=%v", tc.raw, err, tc.wantErr)
		}
		if got != tc.want {
			t.Fatalf("ValidateProfileURL(%q) = %q, want %q", tc.raw, got, tc.want)
		}
	}
}

func TestProfileRouteAuthAndInvalidPublicToken(t *testing.T) {
	h := NewHandler(nil)
	r := chi.NewRouter()
	h.MountRoutes(r, func(next http.Handler) http.Handler { return next })

	// Invalid public token rejected with 404 before hitting DB.
	pubReq := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/profiles/public/123", nil)
	pubRec := httptest.NewRecorder()
	r.ServeHTTP(pubRec, pubReq)
	if pubRec.Code != http.StatusNotFound {
		t.Fatalf("invalid public token status = %d, want 404", pubRec.Code)
	}

	// Unauthenticated PATCH /me/profile rejected with 401.
	patchReq := httptest.NewRequestWithContext(t.Context(), http.MethodPatch, "/me/profile", strings.NewReader(`{"fullName":"Test"}`))
	patchRec := httptest.NewRecorder()
	r.ServeHTTP(patchRec, patchReq)
	if patchRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated PATCH /me/profile status = %d, want 401", patchRec.Code)
	}
}
