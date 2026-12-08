package tuilens

import (
	"strconv"
	"testing"
	"time"

	"github.com/charmbracelet/colorprofile"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/palette"
	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// testDisplay is the display of the tests: true colour on a dark
// background, the standard palette.
var testDisplay = Display{Profile: colorprofile.TrueColor}

// withDisplay draws with d for the rest of the test.
func withDisplay(t *testing.T, d Display) {
	t.Helper()
	old := disp()
	setDisplay(d)
	t.Cleanup(func() { setDisplay(old) })
}

func TestChoiceColor(t *testing.T) {
	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	if !r.Caps().Has(vocab.TypeLooksV1) {
		t.Fatal("caps miss looks@1")
	}
	d, _ := vocab.Looks([]vocab.Look{
		{Key: "open", Color: &vocab.Swatch{Slot: 1, Of: 3}},
		{Key: "open", Color: &vocab.Swatch{Slot: 2, Of: 3}},
		{Key: "late", Color: &vocab.Swatch{Slot: 13, Of: 3}},
	})
	d.Props["looks"] = append(d.Props["looks"].([]any), map[string]any{"key": "odd", "color": "chartreuse"}, 42)
	// Core hands the hook the props as DecorFor decodes them.
	ds := page.DecorFor(vocab.Catalog, r.Caps(), manifest.KindBlock, "halyard.input@1", []halyard.Decoration{d})
	if len(ds) != 1 {
		t.Fatalf("decor: %v", ds)
	}
	props := ds[0].Props
	slot := func(s int) tui.TagColor {
		p := palette.Slot(palette.Standard, palette.Dark, s)
		return tui.TagColor{Foreground: p.FG, Background: p.BG}
	}
	if c, ok := choiceColor(props, "open"); !ok || c != slot(1) {
		t.Errorf("open: %v %v", c, ok)
	}
	if c, ok := choiceColor(props, "late"); !ok || c != slot(0) {
		t.Errorf("slot out of range: %v %v, want the neutral grey", c, ok)
	}
	if c, ok := choiceColor(props, "odd"); ok {
		t.Errorf("colour of the wrong type: %v, want none", c)
	}
	if _, ok := choiceColor(props, "done"); ok {
		t.Error("value without an entry got a colour")
	}
	if _, ok := choiceColor(map[string]any{"looks": "x"}, "open"); ok {
		t.Error("bad props gave a colour")
	}
	if c, ok := choiceColor(map[string]any{"looks": []any{42, map[string]any{"key": 1}, map[string]any{"key": "open", "color": map[string]any{"slot": int64(3), "of": int64(4)}}}}, "open"); !ok || c != slot(3) {
		t.Errorf("entries of the wrong type: %v %v", c, ok)
	}

	withDisplay(t, Display{Profile: colorprofile.TrueColor, Light: true, Palette: palette.Safe})
	p := palette.Slot(palette.Safe, palette.Light, 1)
	if c, ok := choiceColor(props, "open"); !ok || c != (tui.TagColor{Foreground: p.FG, Background: p.BG}) {
		t.Errorf("safe light: %v %v", c, ok)
	}
	for _, d := range []Display{{Profile: colorprofile.ASCII}, {Profile: colorprofile.ANSI, Palette: palette.Safe}} {
		setDisplay(d)
		if c, ok := choiceColor(props, "open"); ok {
			t.Errorf("%+v: colour %v, want plain text", d, c)
		}
	}
}

// Core asks the hook once per choice. With a list far over the limit and
// many choices, the hook reads only the first MaxLooks entries.
func TestChoiceColorWorstCase(t *testing.T) {
	list := make([]any, 100_000)
	for i := range list {
		list[i] = map[string]any{"key": "v" + strconv.Itoa(i), "color": map[string]any{"slot": int64(7), "of": int64(8)}}
	}
	props := map[string]any{"looks": list}
	if _, ok := choiceColor(props, "v"+strconv.Itoa(vocab.MaxLooks)); ok {
		t.Error("entry past the limit gave a colour")
	}
	start := time.Now()
	for i := range 1000 {
		choiceColor(props, "x"+strconv.Itoa(i))
	}
	if d := time.Since(start); d > 500*time.Millisecond {
		t.Errorf("1000 lookups took %v", d)
	}
}
