package tuilens

import (
	"fmt"
	"image/color"
	"os"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/colorprofile"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/palette"
	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Display is how the terminal shows colour (palette-slots 5). All colours
// come from package palette; this file turns them into styles.
type Display struct {
	// Profile is the terminal's colour profile. ASCII and below draw text,
	// slot shapes and tone icons only; ANSI draws the six ANSI hues.
	Profile colorprofile.Profile
	// Light is set on a light background; else the dark colours are used.
	Light bool
	// Palette draws slots and scales: palette.Standard, or palette.Safe for
	// colour vision.
	Palette palette.Name
	// HideRecordKeys leaves technical identifiers out of display text.
	HideRecordKeys bool
}

// PaletteEnv is the environment variable that picks the palette when no
// flag does: "standard" or "safe".
const PaletteEnv = "HALYARD_PALETTE"

// ParsePalette reads a palette name: "standard" (or empty) or "safe".
func ParsePalette(s string) (palette.Name, error) {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "", "standard":
		return palette.Standard, nil
	case "safe":
		return palette.Safe, nil
	}
	return palette.Standard, fmt.Errorf("unknown palette %q: want standard or safe", s)
}

// DetectDisplay finds the display of the terminal on in and out with
// environment env. The profile follows colorprofile; NO_COLOR set and not
// empty draws no colour. The background is asked with OSC 11, then read
// from COLORFGBG, else taken as dark. The palette comes from PaletteEnv.
// Call it before the app starts: the OSC 11 query reads from in.
func DetectDisplay(in, out *os.File, env []string) Display {
	d := Display{Profile: colorprofile.Detect(out, env)}
	if lookup(env, "NO_COLOR") != "" {
		d.Profile = min(d.Profile, colorprofile.ASCII)
	}
	d.Light = lightBackground(in, out, env)
	if n, err := ParsePalette(lookup(env, PaletteEnv)); err == nil {
		d.Palette = n
	}
	return d
}

// lightBackground asks the terminal for its background with OSC 11, then
// reads COLORFGBG; without an answer the background is dark.
func lightBackground(in, out *os.File, env []string) bool {
	if in != nil && out != nil {
		if bg, err := lipgloss.BackgroundColor(in, out); err == nil && bg != nil {
			return !isDark(bg)
		}
	}
	light, _ := colorFGBG(lookup(env, "COLORFGBG"))
	return light
}

func lookup(env []string, key string) string {
	v := ""
	for _, e := range env {
		if k, val, ok := strings.Cut(e, "="); ok && k == key {
			v = val
		}
	}
	return v
}

func isDark(c color.Color) bool {
	r, g, b, _ := c.RGBA()
	hex := fmt.Sprintf("#%02x%02x%02x", r>>8, g>>8, b>>8)
	return palette.Luminance(hex) < 0.18
}

// colorFGBG reads COLORFGBG, "fg;bg" or "fg;default;bg": a background of
// ANSI colour 7 or 9 to 15 is light, except 8.
func colorFGBG(v string) (light, ok bool) {
	if v == "" {
		return false, false
	}
	parts := strings.Split(v, ";")
	bg, err := strconv.Atoi(parts[len(parts)-1])
	if err != nil || bg < 0 || bg > 15 {
		return false, false
	}
	return bg == 7 || bg >= 9, true
}

// Option changes how Register sets up the package.
type Option func(*options)

// WithDashboardFieldMinWidth hides a secondary dashboard field in tiles
// narrower than cells. Fields with actions always stay accessible.
func WithDashboardFieldMinWidth(field string, cells int) Option {
	return func(o *options) {
		if o.minWidths == nil {
			o.minWidths = make(map[string]int)
		}
		o.minWidths[field] = cells
	}
}

type options struct {
	minWidths map[string]int
	display   *Display
	palette   *palette.Name
}

// WithDisplay sets the display instead of detecting it.
func WithDisplay(d Display) Option { return func(o *options) { o.display = &d } }

// WithPalette sets the palette, over the detected or given display.
func WithPalette(n palette.Name) Option { return func(o *options) { o.palette = &n } }

// current is the display the views draw with. Views are plain functions,
// so it is package state; Register sets it.
var current atomic.Pointer[Display]

func init() { current.Store(&Display{Profile: colorprofile.TrueColor}) }

func setDisplay(d Display) { current.Store(&d) }

func disp() Display { return *current.Load() }

func (d Display) mode() palette.Mode {
	if d.Light {
		return palette.Light
	}
	return palette.Dark
}

// colour reports whether the terminal draws colour at all.
func (d Display) colour() bool { return d.Profile > colorprofile.ASCII }

// basic reports a 16-colour terminal: the user's theme sets the colours.
func (d Display) basic() bool { return d.Profile == colorprofile.ANSI }

// exact reports a 256-colour or true colour terminal, where the palette's
// colours are drawn.
func (d Display) exact() bool { return d.Profile > colorprofile.ANSI }

// shapes reports whether slot shapes go with slot colours of a set of of
// slots (palette-slots 2.4): with the safe palette, with few or no colours,
// or a set larger than the palette keeps apart.
func (d Display) shapes(of int64) bool {
	kept := int64(8)
	if d.Palette == palette.Safe {
		return true
	}
	return !d.exact() || of > kept
}

// slotShapes are the shapes of slots 1 to 12. None is a tone icon, the
// mark of a marked item (◆) or a step symbol.
var slotShapes = [palette.MaxSlots + 1]string{"", "■", "★", "✚", "♥", "♣", "♠", "□", "☆", "✳", "✿", "✤", "❖"}

// slotANSI are the ANSI colours of slots 1 to 12 in 16 colours: the first
// six are the six hues, so six slots stay apart.
var slotANSI = [palette.MaxSlots + 1]string{"", "4", "3", "5", "6", "1", "2", "2", "1", "4", "3", "5", "6"}

// toneIcons mark a tone other than neutral, so the tone does not rely on
// colour alone (palette-slots 3.1).
var toneIcons = map[string]string{
	vocab.ToneInfo:    "i",
	vocab.ToneActive:  "◐",
	vocab.ToneWaiting: "◷",
	vocab.ToneSuccess: "✓",
	vocab.ToneWarning: "▲",
	vocab.ToneDanger:  "!",
}

// toneANSI are the ANSI colours of the tones in 16 colours.
var toneANSI = map[string]string{
	vocab.ToneInfo:    "4",
	vocab.ToneActive:  "5",
	vocab.ToneWaiting: "3",
	vocab.ToneSuccess: "2",
	vocab.ToneWarning: "3",
	vocab.ToneDanger:  "1",
}

// toneIcon is the icon of tone, or "" for neutral and unknown tones.
func toneIcon(tone string) string { return toneIcons[vocab.KnownTone(tone)] }

func toneStyle(tone string, strong bool) lipgloss.Style {
	d := disp()
	st := lipgloss.NewStyle()
	tone = vocab.KnownTone(tone)
	switch {
	case d.exact():
		p := palette.Tone(d.mode(), tone)
		if strong {
			return st.Foreground(lipgloss.Color(p.Strong))
		}
		return st.Foreground(lipgloss.Color(p.FG))
	case d.basic():
		if c, ok := toneANSI[tone]; ok {
			return st.Foreground(lipgloss.Color(c))
		}
	}
	return st
}

// toneColor is the style of text in tone. An unknown tone is neutral.
func toneColor(tone string) lipgloss.Style { return toneStyle(tone, false) }

// toneBar is the style of the bar or dot of a surface in tone; neutral is
// dim.
func toneBar(tone string) lipgloss.Style {
	if toneIcon(tone) == "" {
		return stDim
	}
	return toneStyle(tone, true)
}

// toneDot is the tone's icon in its colour, or a blank cell for a row
// without a tone, so rows stay aligned without a column of identical dots.
func toneDot(tone string) string {
	sym := toneIcon(tone)
	if sym == "" {
		return " "
	}
	return toneStyle(tone, true).Render(sym)
}

// toneLabel puts the icon of tone before s, both in the tone's colour;
// neutral leaves s as it is.
func toneLabel(tone, s string) string {
	if i := toneIcon(tone); i != "" {
		return toneColor(tone).Render(i + " " + s)
	}
	return s
}

// slotStrong is the style of dots, bars and lines in slot s.
func slotStrong(s int) lipgloss.Style {
	d := disp()
	st := lipgloss.NewStyle()
	switch {
	case d.exact():
		return st.Foreground(lipgloss.Color(palette.Slot(d.Palette, d.mode(), s).Strong))
	case d.basic() && d.Palette != palette.Safe && s > 0:
		return st.Foreground(lipgloss.Color(slotANSI[s]))
	}
	return st
}

// tag draws value with swatch sw (palette-slots 2): on the slot's
// background, with the slot's shape when colour is not enough. No swatch
// draws value plain; the value text is always drawn.
func tag(value string, sw *vocab.Swatch) string {
	if sw == nil {
		return value
	}
	d := disp()
	s := sw.Effective()
	shape := ""
	if s > 0 && d.shapes(sw.Of) {
		shape = slotShapes[s] + " "
	}
	switch {
	case d.exact():
		p := palette.Slot(d.Palette, d.mode(), s)
		return lipgloss.NewStyle().Background(lipgloss.Color(p.BG)).Foreground(lipgloss.Color(p.FG)).Render(" " + shape + value + " ")
	case d.basic() && d.Palette != palette.Safe && s > 0:
		return lipgloss.NewStyle().Foreground(lipgloss.Color(slotANSI[s])).Render(shape + value)
	}
	return shape + value
}

// slotMark is the dot of an item with swatch sw: a dot in the slot's
// colour, or the slot's shape when colour is not enough.
func slotMark(sw vocab.Swatch) string {
	s := sw.Effective()
	sym := "●"
	if s > 0 && disp().shapes(sw.Of) {
		sym = slotShapes[s]
	}
	return slotStrong(s).Render(sym)
}

// mark is the status mark of an item with a tone and a swatch: a tone
// other than neutral wins with its icon, then the swatch.
func mark(sw *vocab.Swatch, tone string) string {
	if toneIcon(tone) != "" || sw == nil {
		return toneDot(tone)
	}
	return slotMark(*sw)
}

// colorStyle is the style of a bar with swatch sw and tone: a tone other
// than neutral wins, then the swatch, then neutral.
func colorStyle(sw *vocab.Swatch, tone string) lipgloss.Style {
	if toneIcon(tone) != "" || sw == nil {
		return toneStyle(tone, true)
	}
	return slotStrong(sw.Effective())
}

// scaleValue draws value on the colour of its step on scale sc
// (palette-slots 3.2). In 16 colours or none it is plain: the value says
// what the step means.
func scaleValue(value string, sc vocab.Scale) string {
	d := disp()
	if !d.exact() {
		return value
	}
	p, ok := palette.Scale(d.Palette, d.mode(), int(sc.Step), int(sc.Of), vocab.KnownTone(sc.From), vocab.KnownTone(sc.Via), vocab.KnownTone(sc.To))
	if !ok {
		return value
	}
	return lipgloss.NewStyle().Background(lipgloss.Color(p.BG)).Foreground(lipgloss.Color(p.FG)).Render(" " + value + " ")
}

// verdictMarks are the marks that verdict@1 gives the choices of a radio
// input, by choice value (vocabulary 8.3): ✓ in the success colour and ✗ in
// the danger colour. The first decoration counts, of its first
// vocab.MaxMarks entries the first for a value. An entry with another mark
// is ignored.
func verdictMarks(decor []page.Decorated) map[string]tui.ChoiceMark {
	i := slices.IndexFunc(decor, func(d page.Decorated) bool { return d.Name == vocab.TypeVerdictV1 })
	if i < 0 {
		return nil
	}
	v, _, _ := vocab.DecodeVerdictV1(decor[i].Props)
	out := map[string]tui.ChoiceMark{}
	for _, m := range v.Marks[:min(len(v.Marks), vocab.MaxMarks)] {
		if _, ok := out[m.Key]; ok {
			continue
		}
		switch m.Mark {
		case vocab.MarkCorrect:
			out[m.Key] = toneMark("✓", vocab.ToneSuccess)
		case vocab.MarkIncorrect:
			out[m.Key] = toneMark("✗", vocab.ToneDanger)
		}
	}
	return out
}

func toneMark(glyph, tone string) tui.ChoiceMark {
	return tui.ChoiceMark{Glyph: glyph, Style: toneColor(tone), GlyphStyle: toneStyle(tone, true).Bold(true)}
}

// choiceColor is the colour that looks@1 gives a value of a choice input
// (core 20.5): the swatch of the first entry for value among the first
// vocab.MaxLooks, drawn as its slot. Tones and scales do not apply to an
// input (vocabulary 8.1). An entry without a
// swatch gives no colour, and one of the wrong form is skipped. Core asks
// once per choice, so it walks the list up to the limit rather than decode
// it again on each call. Without exact colours, or with the safe palette
// in 16 colours, the value is drawn plain.
func choiceColor(props map[string]any, value string) (tui.TagColor, bool) {
	list, _ := props["looks"].([]any)
	for i, e := range list {
		if i == vocab.MaxLooks {
			break
		}
		m, _ := e.(map[string]any)
		if v, ok := m["key"].(string); !ok || v != value {
			continue
		}
		c := vocab.LookFromValue(m)
		d := disp()
		if c.Color == nil || !d.colour() || (d.basic() && d.Palette == palette.Safe) {
			return tui.TagColor{}, false
		}
		p := palette.Slot(d.Palette, d.mode(), c.Color.Effective())
		return tui.TagColor{Foreground: p.FG, Background: p.BG}, true
	}
	return tui.TagColor{}, false
}

func recordKey(key string) string {
	if disp().HideRecordKeys {
		return ""
	}
	return key
}
