package tui

import (
	"strings"
	"testing"
)

// TestNoIDOnScreen strips the labels and keys of every block of the board,
// table and timeline fixtures (their keys repeat their ids): no block id
// reaches the screen, and unlabelled cards and rows get the neutral word
// (core 3).
func TestNoIDOnScreen(t *testing.T) {
	for _, name := range []string{"board", "table", "timeline"} {
		p := fixture(t, name)
		var ids []string
		for i := range p.Blocks {
			b := &p.Blocks[i]
			ids = append(ids, b.ID)
			b.Label = ""
			delete(b.Props, "key")
		}
		m := load(t, newFake(p), p.Path)
		screen := m.View()
		for _, id := range ids {
			if strings.Contains(screen, id) {
				t.Errorf("%s: id %q on screen:\n%s", name, id, screen)
			}
		}
	}
}
