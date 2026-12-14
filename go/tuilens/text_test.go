package tuilens

import (
	"strings"
	"testing"

	"github.com/charmbracelet/colorprofile"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// drawText draws a text@1 block with label and decor, as lens views do.
func drawText(t *testing.T, label string, titled bool, decor ...halyard.Decoration) string {
	t.Helper()
	r := tui.NewRenderers()
	Register(r, WithDisplay(disp()))
	return r.DrawBlockTitled(&halyard.Block{ID: "the-id", Type: vocab.TypeTextV1, Label: label,
		Props: halyard.Props{"text": "One two three four five six", "markdown": "One two **three** four five six"}, Decor: decor}, 20, false, titled)
}

func surface(variant, tone string) halyard.Decoration {
	return halyard.Decoration{Name: vocab.TypeSurfaceV1, Props: vocab.SurfaceV1{Variant: variant, Tone: tone}.Encode()}
}

// text@1 shows its label as a title, once: not where a header just above
// has the same name, and never an id in its place.
func TestTextTitle(t *testing.T) {
	withDisplay(t, testDisplay)
	for _, tc := range []struct {
		label  string
		titled bool
		want   string
	}{
		{"Question 3", false, "Question 3\nOne two three four\nfive six"},
		{"Question 3", true, "One two three four\nfive six"},
		{"", false, "One two three four\nfive six"},
	} {
		if got := ansi.Strip(drawText(t, tc.label, tc.titled)); got != tc.want {
			t.Errorf("label %q titled %v: %q, want %q", tc.label, tc.titled, got, tc.want)
		}
	}
}

// The lead of a lens is view text: its label is not shown (vocabulary 15).
func TestLeadTextHasNoTitle(t *testing.T) {
	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	l := &tabbed{env: tui.LensEnv{Renderers: r}, lead: []*halyard.Block{{ID: "x", Type: vocab.TypeTextV1, Label: "Intro", Props: halyard.Props{"text": "Body"}}}}
	if got := ansi.Strip(strings.Join(l.leadLines(40, 0), "\n")); got != "Body" {
		t.Errorf("lead %q, want only the body", got)
	}
}

// A tone colours the title and puts its icon before it. A card or a well
// has a bar in its tone on every line, inside the width.
func TestTextTone(t *testing.T) {
	withDisplay(t, testDisplay)
	tone := halyard.Decoration{Name: vocab.TypeToneV1, Props: vocab.ToneV1{Tone: vocab.ToneWarning}.Encode()}
	out := drawText(t, "Once more", false, tone)
	if title := toneColor(vocab.ToneWarning).Bold(true).Render("Once more"); !strings.HasPrefix(out, toneDot(vocab.ToneWarning)+" "+title) {
		t.Errorf("tone: %q", out)
	}
	out = drawText(t, "Wrong", false, surface(vocab.SurfaceV1VariantWell, vocab.SurfaceV1ToneDanger))
	if !strings.Contains(out, toneColor(vocab.ToneDanger).Bold(true).Render("Wrong")) {
		t.Errorf("the title is not in the surface's tone: %q", out)
	}
	bar := toneStyle(vocab.ToneDanger, true).Render("┃")
	for _, l := range strings.Split(out, "\n") {
		if !strings.HasPrefix(l, bar+" ") || ansi.StringWidth(l) > 20 {
			t.Errorf("line %q: want a bar and at most 20 cells", l)
		}
	}
	if out := ansi.Strip(drawText(t, "Plain", false, surface(vocab.SurfaceV1VariantPlain, vocab.SurfaceV1ToneDanger))); strings.Contains(out, "┃") {
		t.Errorf("a plain surface has a bar: %q", out)
	}
	if out := ansi.Strip(drawText(t, "", false, surface(vocab.SurfaceV1VariantPill, vocab.SurfaceV1ToneSuccess))); !strings.HasPrefix(out, "● One") {
		t.Errorf("pill: %q", out)
	}
	setDisplay(Display{Profile: colorprofile.ASCII})
	if out := ansi.Strip(drawText(t, "Wrong", false, surface(vocab.SurfaceV1VariantWell, vocab.SurfaceV1ToneDanger))); !strings.HasPrefix(out, "┃ Wrong\n┃ One") {
		t.Errorf("without colour: %q", out)
	}
}

// verdict@1 gives a radio's choices ✓ and ✗ in the colours of success and
// danger; the glyphs stay without colour. The first entry for a value
// counts and other marks are ignored.
func TestVerdictMarks(t *testing.T) {
	withDisplay(t, testDisplay)
	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	for _, n := range []string{vocab.TypeVerdictV1, vocab.TypeSurfaceV1} {
		if !r.Caps().Has(n) {
			t.Errorf("caps miss %s", n)
		}
	}
	marks := func(list ...any) map[string]tui.ChoiceMark {
		return verdictMarks(page.DecorFor(vocab.Catalog, r.Caps(), manifest.KindBlock, "halyard.input@1",
			[]halyard.Decoration{{Name: vocab.TypeVerdictV1, Props: halyard.Props{"marks": list}}}))
	}
	entry := func(key, mark string) any { return map[string]any{"key": key, "mark": mark} }
	got := marks(entry("a", "incorrect"), entry("b", "correct"), entry("a", "correct"), entry("c", "maybe"))
	if len(got) != 2 || got["a"].Glyph != "✗" || got["b"].Glyph != "✓" {
		t.Fatalf("marks %v", got)
	}
	if got["b"].Style.Render("x") != toneColor(vocab.ToneSuccess).Render("x") || got["a"].Style.Render("x") != toneColor(vocab.ToneDanger).Render("x") {
		t.Error("marks are not in the success and danger colours")
	}
	many := make([]any, 0, vocab.MaxMarks+1)
	for range vocab.MaxMarks {
		many = append(many, entry("a", "correct"))
	}
	if got := marks(append(many, entry("z", "correct"))...); len(got) != 1 {
		t.Errorf("%d marks, want the entries past the limit left out", len(got))
	}
	if got := verdictMarks(nil); got != nil {
		t.Errorf("marks without the decoration: %v", got)
	}
	setDisplay(Display{Profile: colorprofile.ASCII})
	if m := marks(entry("a", "incorrect"))["a"]; m.Glyph != "✗" || m.Style.Render("x") != "x" {
		t.Errorf("without colour: %+v", m)
	}
}

// A terminal draws every label: it has no separate text for assistive
// technology (vocabulary 8.4).
func TestNoImpliedLabels(t *testing.T) {
	r := tui.NewRenderers()
	Register(r)
	if r.Caps().Has(vocab.TypeImpliedV1) {
		t.Error("caps hold implied@1")
	}
}
