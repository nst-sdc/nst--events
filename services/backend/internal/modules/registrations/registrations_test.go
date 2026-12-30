package registrations

import "testing"

func TestValidateFieldValue(t *testing.T) {
	t.Parallel()
	if err := validateFieldValue("NUMBER", nil, "Age", "42"); err != nil {
		t.Fatalf("valid number rejected: %v", err)
	}
	if err := validateFieldValue("NUMBER", nil, "Age", "abc"); err == nil {
		t.Fatal("expected invalid number error")
	}
	if err := validateFieldValue("URL", nil, "GitHub", "https://github.com/nst"); err != nil {
		t.Fatalf("valid URL rejected: %v", err)
	}
	if err := validateFieldValue("URL", nil, "GitHub", "not-a-url"); err == nil {
		t.Fatal("expected invalid URL error")
	}
	if err := validateFieldValue("BOOLEAN", nil, "Consent", "true"); err != nil {
		t.Fatalf("valid boolean rejected: %v", err)
	}
	if err := validateFieldValue("BOOLEAN", nil, "Consent", "maybe"); err == nil {
		t.Fatal("expected invalid boolean error")
	}
	if err := validateFieldValue("SELECT", []string{"A", "B"}, "Track", "A"); err != nil {
		t.Fatalf("valid select rejected: %v", err)
	}
	if err := validateFieldValue("SELECT", []string{"A", "B"}, "Track", "C"); err == nil {
		t.Fatal("expected invalid select error")
	}
	if err := validateFieldValue("MULTISELECT", []string{"Go", "TS"}, "Skills", `["Go"]`); err != nil {
		t.Fatalf("valid multiselect rejected: %v", err)
	}
	if err := validateFieldValue("MULTISELECT", []string{"Go", "TS"}, "Skills", `["Rust"]`); err == nil {
		t.Fatal("expected invalid multiselect error")
	}
}

func TestRegistrationAnswerTypes(t *testing.T) {
	for _, tc := range []struct {
		kind, value string
		valid       bool
	}{
		{"RADIO", "X", false}, {"RADIO", "A", true}, {"MULTI_SELECT", `["A","B"]`, true},
		{"MULTI_SELECT", `["X"]`, false}, {"MULTI_SELECT", `[ ]`, false}, {"MULTI_SELECT", "null", false},
		{"NUMBER", "NaN", false}, {"NUMBER", "3.5", true}, {"EMAIL", "not-an-email", false},
		{"EMAIL", "student@example.org", true}, {"PHONE", "+91 12345 67890", true}, {"PHONE", "ABC", false},
	} {
		err := validateFieldValue(tc.kind, []string{"A", "B"}, "Question", tc.value)
		if (err == nil) != tc.valid {
			t.Errorf("%s %q: unexpected error %v", tc.kind, tc.value, err)
		}
	}
}

func BenchmarkRegistrationAnswers(b *testing.B) {
	for _, tc := range []struct{ kind, value string }{{"NUMBER", "42"}, {"RADIO", "A"}, {"MULTI_SELECT", `["A","B"]`}} {
		b.Run(tc.kind, func(b *testing.B) {
			options := []string{"A", "B"}
			for b.Loop() {
				if err := validateFieldValue(tc.kind, options, "Question", tc.value); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
