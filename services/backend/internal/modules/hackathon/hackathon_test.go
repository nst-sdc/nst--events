package hackathon

import (
	"testing"
	"time"
)

func TestValidateHTTPSURL(t *testing.T) {
	if got, err := ValidateHTTPSURL("", false); err != nil || got != "" {
		t.Fatalf("expected optional empty URL to pass, got %q err=%v", got, err)
	}
	if _, err := ValidateHTTPSURL("", true); err == nil {
		t.Fatal("expected required empty URL to fail")
	}
	for _, bad := range []string{"http://example.com/deck", "javascript:alert(1)", "ftp://example.com", "not-a-url"} {
		if _, err := ValidateHTTPSURL(bad, true); err == nil {
			t.Fatalf("expected %q to be rejected", bad)
		}
	}
	got, err := ValidateHTTPSURL("https://docs.google.com/presentation/d/abc123", true)
	if err != nil || got == "" {
		t.Fatalf("expected valid https URL to pass, got %q err=%v", got, err)
	}
}

func TestSanitizeCSVCell(t *testing.T) {
	cases := []struct{ in, want string }{
		{"=SUM(A1:A2)", "'=SUM(A1:A2)"},
		{"+cmd|' /C calc'!A0", "'+cmd|' /C calc'!A0"},
		{"-1+1", "'-1+1"},
		{"@SUM(1+1)", "'@SUM(1+1)"},
		{"Normal Team", "Normal Team"},
		{"", ""},
	}
	for _, tc := range cases {
		if got := sanitizeCSVCell(tc.in); got != tc.want {
			t.Fatalf("sanitizeCSVCell(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestSubmissionWindow(t *testing.T) {
	now := time.Date(2027, 1, 16, 12, 0, 0, 0, time.UTC)
	before, after := now.Add(-time.Minute), now.Add(time.Minute)
	for _, tc := range []struct {
		name, round string
		window      submissionWindow
		want        bool
	}{
		{"R1 before opening", "ROUND_1_PPT", submissionWindow{phase: "R1_SUBMISSION", opens: &after}, false},
		{"R1 exact deadline", "ROUND_1_PPT", submissionWindow{phase: "R1_SUBMISSION", closes: &now}, false},
		{"R1 active override", "ROUND_1_PPT", submissionWindow{phase: "R1_SUBMISSION", closes: &before, override: &after}, true},
		{"override cannot bypass judging", "ROUND_1_PPT", submissionWindow{phase: "R1_EVAL", override: &after}, false},
		{"no early final", "ROUND_2_FINAL", submissionWindow{phase: "REGISTRATION", status: "R2_CONFIRMED", checkedIn: true}, false},
		{"no unqualified team", "ROUND_2_FINAL", submissionWindow{phase: "HACKING", status: "R2_DECLINED", checkedIn: true}, false},
		{"no check-in", "ROUND_2_FINAL", submissionWindow{phase: "HACKING", status: "R2_CONFIRMED"}, false},
		{"checked in", "ROUND_2_FINAL", submissionWindow{phase: "HACKING", status: "R2_CONFIRMED", checkedIn: true, closes: &after}, true},
		{"direct entry still needs RSVP", "ROUND_2_FINAL", submissionWindow{phase: "FINAL_SUBMISSION", status: "BYPASSED_DIRECT", checkedIn: true}, false},
		{"expired timer", "ROUND_2_FINAL", submissionWindow{phase: "HACKING", status: "R2_CHECKED_IN", checkedIn: true, closes: &before, allowLate: true}, false},
		{"final extension after cutoff", "ROUND_2_FINAL", submissionWindow{phase: "FINAL_SUBMISSION", status: "R2_CONFIRMED", checkedIn: true, closes: &before, override: &after}, true},
		{"final extension expires exactly on time", "ROUND_2_FINAL", submissionWindow{phase: "FINAL_SUBMISSION", status: "R2_CONFIRMED", checkedIn: true, closes: &before, override: &now}, false},
		{"no edits during demos", "ROUND_2_FINAL", submissionWindow{phase: "DEMOS", status: "R2_CHECKED_IN", checkedIn: true, override: &after}, false},
		{"unknown round", "INVALID", submissionWindow{phase: "HACKING", status: "R2_CHECKED_IN", checkedIn: true}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.window.validate(now, tc.round) == nil; got != tc.want {
				t.Fatalf("accepted=%v, want %v", got, tc.want)
			}
		})
	}
}
func BenchmarkSubmissionWindow(b *testing.B) {
	now := time.Now()
	stop := now.Add(time.Hour)
	window := submissionWindow{phase: "HACKING", status: "R2_CONFIRMED", checkedIn: true, closes: &stop}
	b.ReportAllocs()
	for b.Loop() {
		if err := window.validate(now, "ROUND_2_FINAL"); err != nil {
			b.Fatal(err)
		}
	}
}

func TestSequentialPhases(t *testing.T) {
	for _, tc := range []struct {
		from, to string
		ok       bool
	}{
		{"REGISTRATION", "R1_SUBMISSION", true}, {"R1_EVAL", "CHECKIN", false}, {"HACKING", "HACKING", false}, {"DEMOS", "HACKING", false}, {"HACKING", "FINAL_SUBMISSION", true}, {"COMPLETED", "REGISTRATION", false}, {"", "REGISTRATION", false},
	} {
		if nextPhase(tc.from, tc.to) != tc.ok {
			t.Errorf("unexpected transition %s to %s", tc.from, tc.to)
		}
	}
}
