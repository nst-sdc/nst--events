package handlers

import (
	"testing"

	"github.com/nst-sdc/nst--events/services/backend/internal/auth"
)

func TestSanitizeReturnTo(t *testing.T) {
	valid := []struct {
		in   string
		want string
	}{
		{"/tekron", "/tekron"},
		{"/tekron/me", "/tekron/me"},
		{"/tekron/codestorm?tab=rules", "/tekron/codestorm?tab=rules"},
		{"/tekron/me?onboarding=required", "/tekron/me?onboarding=required"},
		{"/student/events/123", "/student/events/123"},
		{"  /tekron/me  ", "/tekron/me"},
	}
	for _, tc := range valid {
		if got := sanitizeReturnTo(tc.in); got != tc.want {
			t.Errorf("sanitizeReturnTo(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}

	invalid := []string{
		"",
		"   ",
		"https://evil.com/tekron",
		"http://evil.com",
		"//evil.com/tekron",
		"/\\evil.com",
		"tekron/me",
		"/login",
		"/auth/google",
		"/auth/google/callback?code=1",
		"/tekron\r\nSet-Cookie: evil=1",
		"/" + string(make([]byte, 300)),
	}
	for _, in := range invalid {
		if got := sanitizeReturnTo(in); got != "" {
			t.Errorf("sanitizeReturnTo(%q) = %q, want empty string", in, got)
		}
	}
}

func TestResolvePostLoginRedirect(t *testing.T) {
	base := "https://events.nstsdc.org"

	tests := []struct {
		name     string
		returnTo string
		role     string
		want     string
	}{
		{"tekron landing participant", "/tekron/me", "PARTICIPANT", base + "/tekron/me"},
		{"tekron event student", "/tekron/hackathon", "STUDENT", base + "/tekron/hackathon"},
		{"missing returnTo participant defaults to tekron/me", "", "PARTICIPANT", base + "/tekron/me"},
		{"missing returnTo student keeps campus home", "", "STUDENT", base + "/student/home"},
		{"missing returnTo admin keeps campus dashboard", "", "PLATFORM_ADMIN", base + "/dashboard"},
		{"malicious external returnTo rejected for participant", "https://evil.com", "PARTICIPANT", base + "/tekron/me"},
		{"protocol relative returnTo rejected for student", "//evil.com", "STUDENT", base + "/student/home"},
		{"login loop returnTo rejected for participant", "/login", "PARTICIPANT", base + "/tekron/me"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			u := &auth.UserSummary{GlobalRole: tc.role}
			if got := resolvePostLoginRedirect(base, tc.returnTo, u); got != tc.want {
				t.Errorf("got %q, want %q", got, tc.want)
			}
		})
	}
}
