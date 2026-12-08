package tuilens

import (
	"strings"
	"testing"
	"time"

	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// clock replaces the aids' clock for a test.
func navClock(t *testing.T) *time.Time {
	t.Helper()
	at := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	now = func() time.Time { return at }
	t.Cleanup(func() { now = time.Now })
	return &at
}

func (h *harness) keys(ks ...string) {
	for _, k := range ks {
		h.v.Key(k)
	}
}

func TestNavStepsThroughChanges(t *testing.T) {
	navClock(t)
	p := fixtureNamed(t, "item-review.json")
	h := newHarness(t, &p)
	out := ansi.Strip(h.view(100, 30))
	if !strings.Contains(out, "9 changes") || !strings.Contains(out, "g c contents") {
		t.Fatalf("status before a move: %s", out)
	}
	h.keys("g", "n")
	out = ansi.Strip(h.view(100, 30))
	if !strings.Contains(out, "Change 1 of 9") || !strings.Contains(out, "▶ + support") || !strings.Contains(out, "Name of the processing") {
		t.Fatalf("first change: %s", out)
	}
	h.keys("g", "n", "g", "n", "g", "N")
	if v := h.v.(*itemLens); v.nav.cur != 1 || v.nav.detail.block != "d:purpose" {
		t.Fatalf("cur %d detail %+v", v.nav.cur, v.nav.detail)
	}
	// The change in the collapsed part opens the part.
	h.keys("g", "l")
	if len(h.choices) != 9 || !strings.HasPrefix(h.choices[1].Label, "› 2. Purpose: ") {
		t.Fatalf("change list: %+v", h.choices)
	}
	h.choices[6].Run()
	h.keys("left")
	out = ansi.Strip(h.view(100, 30))
	if !strings.Contains(out, "▾ Measures") || !strings.Contains(out, "Change 7 of 9") {
		t.Fatalf("back in the list: %s", out)
	}
}

func TestNavContentsAndPrefix(t *testing.T) {
	navClock(t)
	p := fixtureNamed(t, "item-review.json")
	h := newHarness(t, &p)
	h.keys("down", "down")
	before := h.v.Selected()
	h.keys("g", "c")
	if h.v.Selected() != before {
		t.Fatalf("g c moved the cursor to %q", h.v.Selected())
	}
	if len(h.choices) != 10 || h.choices[0].Label != "Basic details •" || h.choices[1].Label != "  Name of the processing •" || h.choices[3].Label != "Legal basis" {
		t.Fatalf("contents: %+v", h.choices)
	}
	h.choices[6].Run() // Measures, in a collapsed part: shown and selected
	if h.v.Selected() != "p:measures" {
		t.Fatalf("selected %q", h.v.Selected())
	}
	h.keys("g", "c")
	if h.choices[6].Label != "›   Measures •" {
		t.Fatalf("current entry: %q", h.choices[6].Label)
	}
	// g alone still goes to the top.
	h.keys("g")
	if h.v.Selected() != "header" {
		t.Fatalf("g: %q", h.v.Selected())
	}
}

func TestNavRecountKeepsCurrent(t *testing.T) {
	at := navClock(t)
	p := fixtureNamed(t, "item-review.json")
	h := newHarness(t, &p)
	h.keys("g", "n", "g", "n", "g", "n", "g", "n", "g", "n") // the second 30 → 90
	v := h.v.(*itemLens)
	if v.nav.cur != 4 || v.nav.change.Nth != 1 {
		t.Fatalf("cur %d %+v", v.nav.cur, v.nav.change)
	}
	// A frame adds a change before it: still current, now 6 of 10.
	edit := func(f func(*halyard.Block)) {
		for i := range p.Blocks {
			if p.Blocks[i].ID == "d:name" {
				f(&p.Blocks[i])
			}
		}
		*at = at.Add(time.Second)
		h.set(&p)
	}
	edit(func(b *halyard.Block) {
		b.Props = halyard.Props{"hunks": []any{map[string]any{"op": "insert", "text": "New "}, map[string]any{"op": "equal", "text": "x "}, map[string]any{"op": "delete", "text": "y"}}}
	})
	out := ansi.Strip(h.view(100, 30))
	if !strings.Contains(out, "Change 6 of 10") || v.nav.detail == nil || v.nav.detail.block != "d:retention" {
		t.Fatalf("after a frame: %s", out)
	}
	// Recounts wait 250 ms: a frame right after is counted later.
	for i := range p.Blocks {
		if p.Blocks[i].ID == "d:retention" {
			p.Blocks[i].Props = halyard.Props{"hunks": []any{map[string]any{"op": "delete", "text": "30"}, map[string]any{"op": "insert", "text": "90"}}}
		}
	}
	*at = at.Add(100 * time.Millisecond)
	h.set(&p)
	if !strings.Contains(ansi.Strip(h.view(100, 30)), "Change 6 of 10") {
		t.Fatal("recounted within 250 ms")
	}
	*at = at.Add(200 * time.Millisecond)
	out = ansi.Strip(h.view(100, 30))
	if !strings.Contains(out, "8 changes") || v.nav.cur != -1 {
		t.Fatalf("the second 30 → 90 is gone, so n clears: %s", out)
	}
	// A frame that drops the open diff leaves the detail view open.
	var kept []halyard.Block
	for _, b := range p.Blocks {
		if b.ID != "d:retention" {
			kept = append(kept, b)
		}
	}
	p.Blocks = kept
	for i := range p.Markup {
		if p.Markup[i].ID == "s:retention" {
			p.Markup[i].End = "t:ret"
		}
	}
	*at = at.Add(time.Second)
	h.set(&p)
	out = ansi.Strip(h.view(100, 30))
	if v.nav.detail == nil || !strings.Contains(out, "This change is no longer on the page.") {
		t.Fatalf("after the diff went away: %s", out)
	}
}

func TestNavWrongType(t *testing.T) {
	navClock(t)
	p := fixtureNamed(t, "item-review.json")
	p.Props = halyard.Props{"navigate": "contents"}
	h := newHarness(t, &p)
	if out := ansi.Strip(h.view(100, 30)); strings.Contains(out, "9 changes") || strings.Contains(out, "g c contents") {
		t.Fatalf("a navigate of the wrong type offers nothing: %s", out)
	}
}

func TestNavNoChangesAndIncomplete(t *testing.T) {
	navClock(t)
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "h"
	p.Props = halyard.Props{"navigate": []any{"changes"}}
	var hunks []any
	for range vocab.MaxDiffHunks + 1 {
		hunks = append(hunks, map[string]any{"op": "equal", "text": "x"})
	}
	p.Blocks = []halyard.Block{
		{ID: "h", Type: vocab.TypeRecordV1, Label: "Doc"},
		{ID: "d", Type: vocab.TypeDiffV1, Label: "Body", Props: halyard.Props{"hunks": hunks}},
	}
	h := newHarness(t, p)
	out := ansi.Strip(h.view(100, 20))
	if !strings.Contains(out, "No changes (incomplete)") || strings.Contains(out, "g n") || strings.Contains(out, "contents") {
		t.Fatalf("status: %s", out)
	}
	h.keys("g", "n")
	if h.v.(*itemLens).nav.detail != nil {
		t.Fatal("g n with no changes opened the detail view")
	}
}

func TestNavDutch(t *testing.T) {
	navClock(t)
	was := lang
	lang = func() string { return "nl" }
	t.Cleanup(func() { lang = was })
	p := fixtureNamed(t, "item-review.json")
	h := newHarness(t, &p)
	h.keys("g", "n")
	if out := ansi.Strip(h.view(100, 30)); !strings.Contains(out, "Wijziging 1 van 9") {
		t.Fatalf("nl: %s", out)
	}
}
