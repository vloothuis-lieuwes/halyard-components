// Package palette is the terminal and server side of the reference palette
// of halyard-components (spec/design/palette-slots.md): the one place that
// turns a slot, a tone or a scale into colours. The data comes from
// spec/palette.json; web and SwiftUI generate the same tables.
package palette

//go:generate go run ../cmd/palettegen -in ../../spec/palette.json -go palette_gen.go -ts ../../web/src/palette.gen.ts -swift ../../swift/Sources/HalyardComponents/Palette.gen.swift

import (
	"fmt"
	"math"
	"strconv"
)

// Pair is one colour entry: BG and FG are a tag's background and text, FG
// is also text drawn on the page, and Strong is the colour of dots, bars
// and lines. All are "#rrggbb".
type Pair struct {
	BG, FG, Strong string
}

// Mode is a display mode: light or dark, each normal or more contrast.
type Mode int

// Modes.
const (
	Light Mode = iota
	Dark
	LightMore
	DarkMore
)

// Name is the palette that draws slots and scales: standard, or safe for
// colour vision.
type Name int

// Palettes.
const (
	Standard Name = iota
	Safe
)

// MaxSlots is the highest slot.
const MaxSlots = 12

// Page is the page colour the palette is tested against in mode m.
func Page(m Mode) string { return page[m.index()] }

func (m Mode) index() int {
	if m < Light || m > DarkMore {
		return 0
	}
	return int(m)
}

func (n Name) index() int {
	if n != Safe {
		return 0
	}
	return 1
}

// Slot is the colour of slot s (vocabulary 2.1). A slot outside 1 to
// MaxSlots is slot 0, the neutral grey.
func Slot(n Name, m Mode, s int) Pair {
	if s < 0 || s > MaxSlots {
		s = 0
	}
	return slots[n.index()][m.index()][s]
}

// Tone is the colour of tone t (vocabulary 2.2). An unknown tone is
// neutral.
func Tone(m Mode, t string) Pair {
	if p, ok := tones[m.index()][t]; ok {
		return p
	}
	return tones[m.index()]["neutral"]
}

type anchor struct{ hue, chroma float64 }

type vector struct {
	palette, mode, from, via, to string
	of, step                     int
	bg, fg                       string
}

// Scale is the colour of step of a scale of `of` steps from tone `from`
// to tone `to`, through `via` unless it is neutral (vocabulary 2.2). ok is
// false when step or of is out of range: the value then has no colour.
// Lightness follows the step's position along the mode's L* segments, so
// it changes in one direction whatever the tones; hue and chroma blend
// the tones' anchors in OKLab. FG is black or white, whichever contrasts
// more.
func Scale(n Name, m Mode, step, of int, from, via, to string) (p Pair, ok bool) {
	if of < 2 || of > 9 || step < 1 || step > of {
		return Pair{}, false
	}
	t := float64(step-1) / float64(of-1)
	an := anchors[n.index()]
	ab := func(tone string) (float64, float64) {
		a, ok := an[tone]
		if !ok {
			a = an["neutral"]
		}
		r := a.hue * math.Pi / 180
		return a.chroma * math.Cos(r), a.chroma * math.Sin(r)
	}
	pa, pb := ab(from)
	qa, qb := ab(to)
	u := t
	if _, ok := an[via]; ok && via != "neutral" {
		va, vb := ab(via)
		if t <= 0.5 {
			qa, qb, u = va, vb, t/0.5
		} else {
			pa, pb, u = va, vb, (t-0.5)/0.5
		}
	}
	a := pa + (qa-pa)*u
	b := pb + (qb-pb)*u
	c := math.Hypot(a, b)
	h := math.Atan2(b, a) * 180 / math.Pi
	ls := lstarAt(t, lstar[m.index()])
	var y float64
	if ls > 8 {
		y = math.Pow((ls+16)/116, 3)
	} else {
		y = ls / 903.3
	}
	bg := fit(math.Cbrt(y), c, h)
	fg := "#000000"
	if Contrast(bg, "#000000") < Contrast(bg, "#ffffff") {
		fg = "#ffffff"
	}
	return Pair{BG: bg, FG: fg, Strong: bg}, true
}

func lstarAt(t float64, segs [][2]float64) float64 {
	total := 0.0
	for _, s := range segs {
		total += math.Abs(s[1] - s[0])
	}
	d := t * total
	for _, s := range segs {
		l := math.Abs(s[1] - s[0])
		if d <= l+1e-9 {
			return s[0] + (s[1]-s[0])*(d/l)
		}
		d -= l
	}
	return segs[len(segs)-1][1]
}

// fit is the sRGB colour of OKLCH (l, c, h), with chroma lowered in steps
// of 0.002 until it fits the sRGB gamut.
func fit(l, c, h float64) string {
	in := func(v [3]float64) bool {
		for _, x := range v {
			if x < -1e-4 || x > 1+1e-4 {
				return false
			}
		}
		return true
	}
	for c > 0 && !in(oklchToLinear(l, c, h)) {
		c -= 0.002
	}
	v := oklchToLinear(l, math.Max(c, 0), h)
	return fmt.Sprintf("#%02x%02x%02x", channel(v[0]), channel(v[1]), channel(v[2]))
}

func channel(x float64) int {
	x = math.Min(1, math.Max(0, x))
	var s float64
	if x <= 0.0031308 {
		s = 12.92 * x
	} else {
		s = 1.055*math.Pow(x, 1/2.4) - 0.055
	}
	return int(math.RoundToEven(s * 255))
}

func oklchToLinear(l, c, h float64) [3]float64 {
	r := h * math.Pi / 180
	a, b := c*math.Cos(r), c*math.Sin(r)
	l_ := l + 0.3963377774*a + 0.2158037573*b
	m_ := l - 0.1055613458*a - 0.0638541728*b
	s_ := l - 0.0894841775*a - 1.2914855480*b
	L, M, S := l_*l_*l_, m_*m_*m_, s_*s_*s_
	return [3]float64{
		4.0767416621*L - 3.3077115913*M + 0.2309699292*S,
		-1.2684380046*L + 2.6097574011*M - 0.3413193965*S,
		-0.0041960863*L - 0.7034186147*M + 1.7076147010*S,
	}
}

// Linear is the linear sRGB of "#rrggbb".
func Linear(hex string) [3]float64 {
	var out [3]float64
	for i := range 3 {
		n, _ := strconv.ParseUint(hex[1+2*i:3+2*i], 16, 8)
		c := float64(n) / 255
		if c <= 0.04045 {
			out[i] = c / 12.92
		} else {
			out[i] = math.Pow((c+0.055)/1.055, 2.4)
		}
	}
	return out
}

// Luminance is the WCAG relative luminance of "#rrggbb".
func Luminance(hex string) float64 {
	v := Linear(hex)
	return 0.2126*v[0] + 0.7152*v[1] + 0.0722*v[2]
}

// Contrast is the WCAG 2 contrast ratio of two "#rrggbb" colours.
func Contrast(a, b string) float64 {
	la, lb := Luminance(a), Luminance(b)
	if la < lb {
		la, lb = lb, la
	}
	return (la + 0.05) / (lb + 0.05)
}
