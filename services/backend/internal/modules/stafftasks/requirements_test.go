package stafftasks

import (
	"strings"
	"testing"
)

func TestTaskSteps(t *testing.T) {
	previous := []taskStep{{Text: "Setup", Done: true}, {Text: "Replace", Done: true}}
	steps, err := taskSteps([]string{"New", " Setup "}, previous)
	if err != nil || len(steps) != 2 || steps[0].Done || !steps[1].Done || steps[1].Text != "Setup" {
		t.Fatalf("preserve completed steps by label: %+v %v", steps, err)
	}
	for _, bad := range [][]string{{" "}, {"Setup", " Setup "}, {strings.Repeat("a", 161)}, make([]string, 31)} {
		if _, err := taskSteps(bad, previous); err == nil {
			t.Errorf("accepted invalid steps: %v", bad)
		}
	}
}
func BenchmarkTaskSteps(b *testing.B) {
	input := []string{"Find badges", "Check QR scanner", "Test printer", "Open gate"}
	b.ReportAllocs()
	for b.Loop() {
		if _, err := taskSteps(input, nil); err != nil {
			b.Fatal(err)
		}
	}
}
