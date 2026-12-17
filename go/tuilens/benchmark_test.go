package tuilens

import (
	"strings"
	"testing"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// BenchmarkLargePage reuses the stress-test pages but measures each stage
// independently. The steady-state redraw alternates two adjacent selections.
func BenchmarkLargePage(b *testing.B) {
	for _, ref := range vocab.Manifest.Names() {
		if !vocab.Lens(ref.Name) {
			continue
		}
		b.Run(strings.TrimPrefix(ref.Name, vocab.Name+"."), func(b *testing.B) {
			p := worst(ref.Name, 10000)
			if len(p.Blocks) < 10000 || !check(ref.Name)(p) {
				b.Fatalf("missing large page for %s", ref.Name)
			}
			b.Run("check", func(b *testing.B) {
				for b.Loop() {
					if ok, code := vocab.CheckLens(p); !ok {
						b.Fatal(code)
					}
				}
			})
			b.Run("first-frame", func(b *testing.B) {
				for b.Loop() {
					newHarness(b, p).view(160, 45)
				}
			})
			b.Run("redraw", func(b *testing.B) {
				h := newHarness(b, p)
				h.view(160, 45)
				key, back := "down", "up"
				for b.Loop() {
					h.v.Key(key)
					h.view(160, 45)
					key, back = back, key
				}
			})
		})
	}
}
