package tuilens

import (
	"math"
	"strconv"
	"testing"
	"time"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// luminance is the relative luminance of "#rrggbb" (WCAG 2).
func luminance(t *testing.T, hex string) float64 {
	t.Helper()
	if len(hex) != 7 || hex[0] != '#' {
		t.Fatalf("bad colour %q", hex)
	}
	var l [3]float64
	for i := range 3 {
		n, err := strconv.ParseUint(hex[1+2*i:3+2*i], 16, 8)
		if err != nil {
			t.Fatalf("bad colour %q", hex)
		}
		c := float64(n) / 255
		if c <= 0.03928 {
			l[i] = c / 12.92
		} else {
			l[i] = math.Pow((c+0.055)/1.055, 2.4)
		}
	}
	return 0.2126*l[0] + 0.7152*l[1] + 0.0722*l[2]
}

// A tag draws its own background, so its text has the same contrast on a
// light and on a dark terminal.
func TestPaletteContrast(t *testing.T) {
	names := []string{"gray", "red", "orange", "amber", "yellow", "green", "teal", "blue", "indigo", "violet", "purple", "pink"}
	if len(palette) != len(names) {
		t.Errorf("palette has %d colours, want %d", len(palette), len(names))
	}
	for _, n := range names {
		c, ok := palette[n]
		if !ok {
			t.Errorf("no palette colour %s", n)
			continue
		}
		a, b := luminance(t, c.Foreground), luminance(t, c.Background)
		ratio := (math.Max(a, b) + 0.05) / (math.Min(a, b) + 0.05)
		if ratio < 4.5 {
			t.Errorf("%s: %s on %s is %.2f:1, want 4.5:1", n, c.Foreground, c.Background, ratio)
		}
	}
}

func TestChoiceColor(t *testing.T) {
	r := tui.NewRenderers()
	Register(r)
	if !r.Caps().Has(vocab.TypeChoiceColorsV1) {
		t.Fatal("caps miss choice-colors@1")
	}
	d, _ := vocab.ChoiceColors([]vocab.Choicecolor{
		{Value: "open", Color: vocab.ChoicecolorColorBlue},
		{Value: "open", Color: vocab.ChoicecolorColorRed},
	})
	d.Props["colors"] = append(d.Props["colors"].([]any), map[string]any{"value": "odd", "color": "chartreuse"}, 42)
	// Core hands the hook the props as DecorFor decodes them.
	ds := halyard.DecorFor(vocab.Catalog, r.Caps(), manifest.KindBlock, "halyard.input@1", []halyard.Decoration{d})
	if len(ds) != 1 {
		t.Fatalf("decor: %v", ds)
	}
	props := ds[0].Props
	if c, ok := choiceColor(props, "open"); !ok || c != palette["blue"] {
		t.Errorf("open: %v %v", c, ok)
	}
	if c, ok := choiceColor(props, "odd"); !ok || c != palette["gray"] {
		t.Errorf("unknown colour name: %v %v", c, ok)
	}
	if _, ok := choiceColor(props, "done"); ok {
		t.Error("value without an entry got a colour")
	}
	if _, ok := choiceColor(map[string]any{"colors": "x"}, "open"); ok {
		t.Error("bad props gave a colour")
	}
	if c, ok := choiceColor(map[string]any{"colors": []any{42, map[string]any{"value": 1}, map[string]any{"value": "open", "color": 3}}}, "open"); !ok || c != palette["gray"] {
		t.Errorf("entries of the wrong type: %v %v", c, ok)
	}
}

// Core asks the hook once per choice. With a list far over the limit and
// many choices, the hook reads only the first MaxChoiceColors entries.
func TestChoiceColorWorstCase(t *testing.T) {
	list := make([]any, 100_000)
	for i := range list {
		list[i] = map[string]any{"value": "v" + strconv.Itoa(i), "color": "green"}
	}
	props := map[string]any{"colors": list}
	if _, ok := choiceColor(props, "v"+strconv.Itoa(vocab.MaxChoiceColors)); ok {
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
