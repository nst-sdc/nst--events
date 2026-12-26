package fest

import "testing"

func TestOperationActions(t *testing.T) {
	for _, tc := range []struct {
		kind, action string
		mine         bool
		qty          int
		valid        bool
	}{
		{"BREAK", "APPROVED", true, 0, false}, {"APPROVAL", "DONE", false, 0, false}, {"REPLACEMENT", "DECLINED", false, 0, true},
		{"INVENTORY", "STOCK", false, -1, false}, {"INVENTORY", "STOCK", true, 12, true}, {"HELP", "DONE", true, 0, true}, {"NOTICE", "APPROVED", false, 0, false},
	} {
		_, _, err := operationTransition(tc.kind, 8, tc.mine, operationInput{Action: tc.action, Quantity: tc.qty})
		if (err == nil) != tc.valid {
			t.Errorf("%+v: %v", tc, err)
		}
	}
}
func TestOperationValidation(t *testing.T) {
	for _, kind := range []string{"INVENTORY", "NOTICE", "HELP", "UNKNOWN"} {
		in := operationInput{Kind: kind, Title: "  HDMI cables ", Quantity: 4}
		if (in.validate() == nil) != (kind == "INVENTORY") {
			t.Errorf("unexpected quantity validation for %s", kind)
		}
	}
}
