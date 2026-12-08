package tuilens

import (
	"strings"
	"testing"
)

func TestIdleSelection(t *testing.T) {
	sel := highlight("row", true, 5)
	if selSGR == "" || !strings.HasPrefix(sel, selSGR) {
		t.Fatalf("selSGR %q does not start %q", selSGR, sel)
	}
	if got := idle(sel, true); got != sel {
		t.Fatalf("focused pane changed: %q", got)
	}
	got := idle(sel, false)
	if strings.Contains(got, selSGR) || !strings.Contains(got, idleSGR) {
		t.Fatalf("unfocused pane: %q", got)
	}
}
