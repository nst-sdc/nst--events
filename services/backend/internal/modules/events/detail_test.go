package events

import (
	"encoding/json"
	"testing"
	"time"
)

func TestTeamDetailSchedule(t *testing.T) {
	start := time.Date(2026, 12, 27, 6, 30, 0, 0, time.UTC)
	closeAt := start.Add(36 * time.Hour)
	event := eventDetail{RegistrationType: "TEAM", State: "PUBLISHED", RegistrationMode: "REQUIRED", RegistrationStartTime: &start, RegistrationEndTime: &closeAt, StartTime: closeAt, EndTime: closeAt.Add(24 * time.Hour)}
	for _, tc := range []struct {
		when time.Time
		want string
	}{
		{start.Add(-time.Second), "UPCOMING"}, {start, "OPEN"}, {closeAt.Add(-time.Second), "OPEN"}, {closeAt, "CLOSED"},
	} {
		event.applySchedule(tc.when)
		if event.RegistrationStatus != tc.want {
			t.Errorf("%s got %s, want %s", tc.when, event.RegistrationStatus, tc.want)
		}
	}
	raw, err := json.Marshal(event)
	if err != nil {
		t.Fatal(err)
	}
	var wire struct {
		Type       string    `json:"registrationType"`
		LegacyType string    `json:"registration_type"`
		Start      time.Time `json:"startTime"`
		End        time.Time `json:"endTime"`
	}
	if err := json.Unmarshal(raw, &wire); err != nil {
		t.Fatal(err)
	}
	if wire.Type != "TEAM" || wire.LegacyType != wire.Type || wire.End.Sub(wire.Start) != 24*time.Hour {
		t.Fatalf("detail contract: %s", raw)
	}
	event.IsLocked = true
	event.applySchedule(start)
	if event.LockState != "MANUALLY_LOCKED" || event.RegistrationStatus != "CLOSED" {
		t.Fatalf("locked event: %+v", event)
	}
	event.applySchedule(event.EndTime.Add(24 * time.Hour))
	if event.LockState != "PERMANENTLY_LOCKED" {
		t.Fatal(event.LockState)
	}
	event.IsLocked = false
	event.RegistrationEndTime = nil
	event.applySchedule(start)
	if event.RegistrationStatus != "CLOSED" {
		t.Fatal("missing deadline must not admit registrations")
	}
}

func BenchmarkEventSchedule(b *testing.B) {
	now := time.Now()
	end := now.Add(time.Hour)
	e := eventDetail{State: "PUBLISHED", RegistrationMode: "REQUIRED", RegistrationStartTime: &now, RegistrationEndTime: &end, EndTime: end}
	for b.Loop() {
		e.applySchedule(now)
	}
}
