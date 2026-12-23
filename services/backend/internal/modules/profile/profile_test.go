package profile

import "testing"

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
