package tuilens

import (
	"slices"
	"testing"

	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
)

// moves reach a lens without being listed in Keys.
var moves = []string{"up", "down", "left", "right", "j", "k", "g", "G", "home", "end", "pgup", "pgdown", "ctrl+d", "ctrl+u"}

// TestKeysListsEveryKeyALensTakes: on each fixture, a lens takes no key
// beyond the movement keys that its Keys does not list, since the app
// passes it only those (core proposal context-key-bar).
func TestKeysListsEveryKeyALensTakes(t *testing.T) {
	candidates := []string{"o", "x", "n", "N", "c", "+", "=", "-", "[", "]", "<", ">", "h", "l", "s", "d", "f", "1"}
	for _, f := range fixtures(t) {
		if _, ok := lenses[f.Page.Lens]; !ok {
			continue
		}
		listed := map[string]bool{}
		for _, h := range newHarness(t, &f.Page).v.Keys() {
			for _, k := range h.Keys {
				listed[k] = true
			}
		}
		for _, k := range candidates {
			if listed[k] || slices.Contains(moves, k) {
				continue
			}
			p := f.Page
			if ok, _ := newHarness(t, &p).v.Key(k); ok {
				t.Errorf("%s: lens %s takes %q but Keys does not list it", f.Name, f.Page.Lens, k)
			}
		}
	}
}

func TestKeyLabelsInDutch(t *testing.T) {
	for en, nl := range keyLabels {
		if en == "" || nl == "" {
			t.Errorf("empty label %q → %q", en, nl)
		}
	}
	if got := hint("lane", "h", "l"); got.Label != say("lane") || len(got.Keys) != 2 {
		t.Fatalf("hint %+v", got)
	}
	var _ tui.KeyHint = hint("tab", "<")
}
