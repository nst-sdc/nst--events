package worker

import (
	"testing"
	"time"
)

func TestNextHackathonDecision(t *testing.T) {
	t.Parallel()
	base := time.Date(2027, 1, 4, 10, 0, 0, 0, time.UTC)
	at := func(d time.Duration) *time.Time {
		v := base.Add(d)
		return &v
	}

	full := HackathonSchedule{
		EditionActive:       true,
		AutoAdvance:         true,
		CurrentPhase:        "REGISTRATION",
		RegState:            "SCHEDULED",
		RegOpensAt:          at(0),
		RegClosesAt:         at(24 * time.Hour),
		R1OpensAt:           at(24 * time.Hour),
		R1ClosesAt:          at(48 * time.Hour),
		R1EvalOpensAt:       at(49 * time.Hour),
		HackathonStartsAt:   at(72 * time.Hour),
		HackathonEndsAt:     at(84 * time.Hour),
		R1SubmittedCount:    5,
		FinalSubmittedCount: 4,
	}

	t.Run("before reg_opens_at does nothing", func(t *testing.T) {
		d := NextHackathonDecision(full, base.Add(-time.Second))
		if d.NextRegState != "" || d.NextPhase != "" || d.LockRound1 || d.LockRound2 {
			t.Fatalf("expected no transition, got %+v", d)
		}
	})

	t.Run("auto_advance false pauses everything", func(t *testing.T) {
		paused := full
		paused.AutoAdvance = false
		d := NextHackathonDecision(paused, base.Add(90*time.Hour))
		if d.NextRegState != "" || d.NextPhase != "" || d.LockRound1 || d.LockRound2 {
			t.Fatalf("expected paused decision, got %+v", d)
		}
	})

	t.Run("opens registration at reg_opens_at", func(t *testing.T) {
		d := NextHackathonDecision(full, base)
		if d.NextRegState != "OPEN" || d.NextPhase != "" {
			t.Fatalf("expected OPEN reg state only, got %+v", d)
		}
	})

	t.Run("closes registration and opens R1_SUBMISSION at boundary", func(t *testing.T) {
		s := full
		s.RegState = "OPEN"
		d := NextHackathonDecision(s, base.Add(24*time.Hour))
		if d.NextRegState != "CLOSED" || d.NextPhase != "R1_SUBMISSION" {
			t.Fatalf("expected CLOSED + R1_SUBMISSION, got %+v", d)
		}
	})

	t.Run("locks R1 submissions after r1_closes_at unless override active", func(t *testing.T) {
		s := full
		s.CurrentPhase = "R1_SUBMISSION"
		s.RegState = "CLOSED"
		d := NextHackathonDecision(s, base.Add(48*time.Hour))
		if !d.LockRound1 || d.NextPhase != "" {
			t.Fatalf("expected LockRound1 only, got %+v", d)
		}
		s.HasActiveLateOver = true
		d = NextHackathonDecision(s, base.Add(50*time.Hour))
		if d.LockRound1 || d.NextPhase != "" {
			t.Fatalf("active late override must hold lock and eval transition, got %+v", d)
		}
	})

	t.Run("advances R1_SUBMISSION to R1_EVAL when submissions exist", func(t *testing.T) {
		s := full
		s.CurrentPhase = "R1_SUBMISSION"
		s.RegState = "CLOSED"
		d := NextHackathonDecision(s, base.Add(49*time.Hour))
		if d.NextPhase != "R1_EVAL" || !d.LockRound1 {
			t.Fatalf("expected R1_EVAL + LockRound1, got %+v", d)
		}
		s.R1SubmittedCount = 0
		d = NextHackathonDecision(s, base.Add(49*time.Hour))
		if d.NextPhase != "" {
			t.Fatalf("must not enter R1_EVAL with 0 submissions, got %+v", d)
		}
	})

	t.Run("does not skip active PS_BRIEFING timer", func(t *testing.T) {
		s := full
		s.CurrentPhase = "PS_BRIEFING"
		briefEnd := base.Add(72*time.Hour + 20*time.Minute)
		s.PhaseEndsAt = &briefEnd
		d := NextHackathonDecision(s, base.Add(72*time.Hour+5*time.Minute))
		if d.NextPhase != "" {
			t.Fatalf("must not skip active briefing timer, got %+v", d)
		}
		d = NextHackathonDecision(s, briefEnd)
		if d.NextPhase != "HACKING" {
			t.Fatalf("expected HACKING once briefing ends, got %+v", d)
		}
	})

	t.Run("starts HACKING with eight hours to build and thirty minutes to upload", func(t *testing.T) {
		s := full
		for _, stage := range []string{"CHECKIN", "OPENING"} {
			s.CurrentPhase = stage
			if NextHackathonDecision(s, base.Add(72*time.Hour)).NextPhase != "" {
				t.Fatal("briefing skipped")
			}
		}
		s.CurrentPhase = "PS_BRIEFING"
		s.RegState = "CLOSED"
		d := NextHackathonDecision(s, base.Add(72*time.Hour))
		if d.NextPhase != "HACKING" || d.PhaseEndsAt == nil || !d.PhaseEndsAt.Equal(base.Add(80*time.Hour+30*time.Minute)) {
			t.Fatalf("expected HACKING to end at upload deadline, got %+v", d)
		}
	})

	t.Run("a long phase timer cannot extend the upload cap", func(t *testing.T) {
		s := full
		s.CurrentPhase = "FINAL_SUBMISSION"
		s.PhaseEndsAt = at(82 * time.Hour)
		if d := NextHackathonDecision(s, base.Add(80*time.Hour+30*time.Minute)); !d.LockRound2 || d.NextPhase != "DEMOS" {
			t.Fatalf("missed upload cap: %+v", d)
		}
		s.PhaseEndsAt = at(79 * time.Hour)
		if d := NextHackathonDecision(s, base.Add(79*time.Hour)); !d.LockRound2 {
			t.Fatal("ignored earlier phase deadline")
		}
	})

	t.Run("locks final submissions and advances to DEMOS at hackathon_ends_at", func(t *testing.T) {
		s := full
		s.CurrentPhase = "HACKING"
		s.RegState = "CLOSED"
		d := NextHackathonDecision(s, base.Add(84*time.Hour))
		s.HasFinalExtension = true
		if held := NextHackathonDecision(s, base.Add(84*time.Hour)); held.LockRound2 || held.NextPhase != "" {
			t.Fatal("must wait for final draft extension")
		}
		if !d.LockRound2 || d.NextPhase != "DEMOS" {
			t.Fatalf("expected LockRound2 + DEMOS, got %+v", d)
		}
	})
}

func TestRegistrationISTBoundary(t *testing.T) {
	ist := time.FixedZone("IST", 19800)
	start := time.Date(2027, 1, 4, 0, 0, 0, 0, ist)
	end := start.Add(7 * 24 * time.Hour)
	s := HackathonSchedule{EditionActive: true, AutoAdvance: true, RegState: "SCHEDULED", RegOpensAt: &start, RegClosesAt: &end}
	if d := NextHackathonDecision(s, start.Add(-time.Nanosecond)); d.NextRegState != "" {
		t.Fatal("opened early")
	}
	if d := NextHackathonDecision(s, start); d.NextRegState != "OPEN" {
		t.Fatal("missed Jan 4")
	}
	s.RegState = "OPEN"
	if d := NextHackathonDecision(s, end.Add(-time.Nanosecond)); d.NextRegState != "" {
		t.Fatal("closed early")
	}
	if d := NextHackathonDecision(s, end); d.NextRegState != "CLOSED" {
		t.Fatal("missed Jan 11 cutoff")
	}
}
