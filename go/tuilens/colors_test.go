package tuilens

import (
	"fmt"
	"strings"
	"testing"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/colorprofile"
	"github.com/charmbracelet/x/ansi"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"

	"github.com/vloothuis-lieuwes/halyard-components/go/palette"
	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// bgOf is the SGR parameters of background "#rrggbb".
func bgOf(hex string) string {
	r, g, b, _ := lipgloss.Color(hex).RGBA()
	return fmt.Sprintf("48;2;%d;%d;%dm", r>>8, g>>8, b>>8)
}

func sw(slot, of int64) *vocab.Swatch { return &vocab.Swatch{Slot: slot, Of: of} }

// The first entry for a field counts; a tone other than neutral wins over
// a scale, a scale over a swatch. Tags win over looks, and a link keeps
// the look.
func TestFieldLookPrecedence(t *testing.T) {
	withDisplay(t, testDisplay)
	scale := &vocab.Scale{Step: 2, Of: 3, From: vocab.ToneSuccess, To: vocab.ToneDanger}
	f := baseline.Field{Field: "due", Label: "Due", Value: "Friday"}
	cases := []struct {
		name  string
		looks []vocab.Look
		want  string // plain text
		bg    string // a background the value must have, or ""
	}{
		{"tone wins", []vocab.Look{{Key: "due", Tone: vocab.ToneWarning, Scale: scale, Color: sw(1, 2)}}, "▲ Friday", ""},
		{"scale over swatch", []vocab.Look{{Key: "due", Tone: vocab.ToneNeutral, Scale: scale, Color: sw(1, 2)}}, " Friday ", func() string {
			p, _ := palette.Scale(palette.Standard, palette.Dark, 2, 3, "success", "neutral", "danger")
			return p.BG
		}()},
		{"swatch", []vocab.Look{{Key: "due", Color: sw(2, 4)}}, " Friday ", palette.Slot(palette.Standard, palette.Dark, 2).BG},
		{"scale out of range falls to swatch", []vocab.Look{{Key: "due", Scale: &vocab.Scale{Step: 4, Of: 3}, Color: sw(2, 4)}}, " Friday ", palette.Slot(palette.Standard, palette.Dark, 2).BG},
		{"swatch out of range is grey", []vocab.Look{{Key: "due", Color: sw(13, 4)}}, " Friday ", palette.Slot(palette.Standard, palette.Dark, 0).BG},
		{"slot without of is grey", []vocab.Look{{Key: "due", Color: sw(3, 0)}}, " Friday ", palette.Slot(palette.Standard, palette.Dark, 0).BG},
		{"unknown tone is neutral", []vocab.Look{{Key: "due", Tone: "attention"}}, "Friday", ""},
		{"first entry counts", []vocab.Look{{Key: "due", Tone: vocab.ToneDanger}, {Key: "due", Tone: vocab.ToneSuccess}}, "! Friday", ""},
		{"other field", []vocab.Look{{Key: "other", Tone: vocab.ToneDanger}}, "Friday", ""},
	}
	for _, c := range cases {
		got := look{looks: c.looks}.value(f)
		if ansi.Strip(got) != c.want {
			t.Errorf("%s: %q, want %q", c.name, ansi.Strip(got), c.want)
		}
		if c.bg != "" && !strings.Contains(got, bgOf(c.bg)) {
			t.Errorf("%s: %q lacks background %s", c.name, got, c.bg)
		}
	}
	// Past MaxLooks entries nothing counts.
	many := make([]vocab.Look, vocab.MaxLooks)
	for i := range many {
		many[i].Key = "x"
	}
	many = append(many, vocab.ToneLook("due", vocab.ToneDanger))
	if got := ansi.Strip(look{looks: many}.value(f)); got != "Friday" {
		t.Errorf("entry past the limit: %q", got)
	}

	lk := look{
		looks: []vocab.Look{vocab.ToneLook("due", vocab.ToneDanger)},
		links: []vocab.Fieldlink{{Field: "due", Href: "https://x.example"}},
	}
	if got := ansi.Strip(lk.value(f)); got != "! Friday <https://x.example>" {
		t.Errorf("link: %q", got)
	}
	lk.tags = []vocab.Fieldtag{{Field: "due", Label: "soon", Color: sw(1, 2)}}
	if got := ansi.Strip(lk.value(f)); got != " soon " {
		t.Errorf("tags: %q", got)
	}
	// A table cell keeps room for the icon.
	if got := ansi.Strip(lk.cell([]baseline.Field{f}, "other", 10, false)); got != "" {
		t.Errorf("empty cell: %q", got)
	}
	lk.tags = nil
	if got := ansi.Strip(lk.cell([]baseline.Field{f}, "due", 6, false)); got != "! Fri…" {
		t.Errorf("cell: %q", got)
	}
}

// Slot shapes come only when colour is not enough (palette-slots 2.4).
func TestSlotShapes(t *testing.T) {
	cases := []struct {
		d    Display
		s    *vocab.Swatch
		want string
		esc  bool
	}{
		{testDisplay, sw(1, 5), " Ada ", true},
		{testDisplay, sw(1, 9), " ■ Ada ", true}, // more than the palette keeps apart
		{Display{Profile: colorprofile.ANSI256, Palette: palette.Safe}, sw(2, 5), " ★ Ada ", true},
		{Display{Profile: colorprofile.ANSI}, sw(1, 5), "■ Ada", true},
		{Display{Profile: colorprofile.ANSI, Palette: palette.Safe}, sw(1, 5), "■ Ada", false},
		{Display{Profile: colorprofile.ASCII}, sw(3, 5), "✚ Ada", false},
		{Display{Profile: colorprofile.NoTTY}, sw(0, 5), "Ada", false},
		{Display{Profile: colorprofile.ASCII}, nil, "Ada", false},
		{testDisplay, nil, "Ada", false},
	}
	for _, c := range cases {
		withDisplay(t, c.d)
		got := tag("Ada", c.s)
		if ansi.Strip(got) != c.want || (got != ansi.Strip(got)) != c.esc {
			t.Errorf("%+v %+v: %q, want %q (escapes %v)", c.d, c.s, got, c.want, c.esc)
		}
	}
	withDisplay(t, Display{Profile: colorprofile.ANSI})
	if got := tag("Ada", sw(1, 5)); !strings.Contains(got, "\x1b[34m") {
		t.Errorf("16 colours: %q, want ANSI blue", got)
	}
	if got := toneDot(vocab.ToneDanger); !strings.Contains(got, "\x1b[31m") {
		t.Errorf("16 colours: %q, want ANSI red", got)
	}
	icons := map[string]bool{}
	for _, i := range toneIcons {
		icons[i] = true
	}
	seen := map[string]bool{}
	for s, sh := range slotShapes[1:] {
		if lipgloss.Width(sh) != 1 || icons[sh] || seen[sh] || sh == "◆" || sh == "●" {
			t.Errorf("slot %d: shape %q", s+1, sh)
		}
		seen[sh] = true
	}
}

// Without colour, tone icons stay and scales draw plain text.
func TestNoColour(t *testing.T) {
	withDisplay(t, Display{Profile: colorprofile.ASCII})
	f := baseline.Field{Field: "f", Value: "high"}
	cases := map[string]vocab.Look{
		"▲ high": vocab.ToneLook("f", vocab.ToneWarning),
		"high":   vocab.ScaleLooks("f", 3, vocab.ToneSuccess, vocab.ToneNeutral, vocab.ToneDanger, []int{3})[0],
	}
	for want, l := range cases {
		if got := (look{looks: []vocab.Look{l}}).value(f); got != want {
			t.Errorf("%q, want %q", got, want)
		}
	}
	for tone, icon := range toneIcons {
		if got := toneDot(tone); got != icon {
			t.Errorf("%s: %q", tone, got)
		}
	}
	if got := toneDot(vocab.ToneNeutral); got != " " {
		t.Errorf("neutral: %q", got)
	}
	if got := mark(sw(2, 3), vocab.ToneNeutral); got != "★" {
		t.Errorf("mark: %q", got)
	}
	if got := mark(sw(2, 3), vocab.ToneSuccess); got != "✓" {
		t.Errorf("mark with tone: %q", got)
	}
}

func TestDetectDisplay(t *testing.T) {
	base := []string{"TERM=xterm-256color", "COLORTERM=truecolor", "CLICOLOR_FORCE=1"}
	env := func(more ...string) []string { return append(append([]string{}, base...), more...) }
	if d := DetectDisplay(nil, nil, env()); !d.colour() || d.Light || d.Palette != palette.Standard {
		t.Errorf("default: %+v", d)
	}
	for _, v := range []string{"1", "yes", "0"} {
		if d := DetectDisplay(nil, nil, env("NO_COLOR="+v)); d.colour() {
			t.Errorf("NO_COLOR=%s: %+v", v, d)
		}
	}
	if d := DetectDisplay(nil, nil, env("NO_COLOR=")); !d.colour() {
		t.Errorf("empty NO_COLOR: %+v", d)
	}
	if d := DetectDisplay(nil, nil, env("COLORFGBG=0;15")); !d.Light {
		t.Errorf("COLORFGBG light: %+v", d)
	}
	if d := DetectDisplay(nil, nil, env("COLORFGBG=15;default;0")); d.Light {
		t.Errorf("COLORFGBG dark: %+v", d)
	}
	if d := DetectDisplay(nil, nil, env(PaletteEnv+"=safe")); d.Palette != palette.Safe {
		t.Errorf("palette: %+v", d)
	}
	if d := DetectDisplay(nil, nil, env(PaletteEnv+"=neon")); d.Palette != palette.Standard {
		t.Errorf("bad palette: %+v", d)
	}
	if _, err := ParsePalette("neon"); err == nil {
		t.Error("ParsePalette took neon")
	}
}

// Register takes the given display and palette.
func TestRegisterDisplay(t *testing.T) {
	old := disp()
	t.Cleanup(func() { setDisplay(old) })
	Register(tui.NewRenderers(), WithDisplay(Display{Profile: colorprofile.ANSI, Light: true}), WithPalette(palette.Safe))
	if d := disp(); d != (Display{Profile: colorprofile.ANSI, Light: true, Palette: palette.Safe}) {
		t.Errorf("display %+v", d)
	}
}

func TestRecordKeyVisibility(t *testing.T) {
	defer setDisplay(disp())
	setDisplay(Display{HideRecordKeys: true})
	if recordKey("internal") != "" {
		t.Fatal("displayed a hidden key")
	}
	setDisplay(Display{})
	if recordKey("public") != "public" {
		t.Fatal("missing default key")
	}
}
