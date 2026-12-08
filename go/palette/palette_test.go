package palette

import (
	"fmt"
	"math"
	"strconv"
	"testing"
)

var (
	modes    = []Mode{Light, Dark, LightMore, DarkMore}
	toneList = []string{"neutral", "info", "active", "waiting", "success", "warning", "danger"}
	modeName = map[string]Mode{"light": Light, "dark": Dark, "lightMore": LightMore, "darkMore": DarkMore}
	palName  = map[string]Name{"standard": Standard, "safe": Safe}
)

func need(m Mode) float64 {
	if m == LightMore || m == DarkMore {
		return 7
	}
	return 4.5
}

// Text on its background and on the page meets 4.5:1, or 7:1 in more
// contrast mode (spec/design/palette-slots.md section 6).
func TestContrast(t *testing.T) {
	for _, n := range []Name{Standard, Safe} {
		for _, m := range modes {
			for s := range MaxSlots + 1 {
				p := Slot(n, m, s)
				if c := Contrast(p.BG, p.FG); c < need(m) {
					t.Errorf("palette %d mode %d slot %d: text on tag %.2f", n, m, s, c)
				}
				if c := Contrast(p.FG, Page(m)); c < need(m) {
					t.Errorf("palette %d mode %d slot %d: text on page %.2f", n, m, s, c)
				}
			}
		}
	}
	for _, m := range modes {
		for _, tone := range toneList {
			p := Tone(m, tone)
			if c := Contrast(p.BG, p.FG); c < need(m) {
				t.Errorf("mode %d tone %s: text on tag %.2f", m, tone, c)
			}
			if c := Contrast(p.FG, Page(m)); c < need(m) {
				t.Errorf("mode %d tone %s: text on page %.2f", m, tone, c)
			}
		}
	}
}

// In the colour vision palette the first 6 slots stay apart under
// protanopia and deuteranopia: CIEDE2000 at least 8 between the strong
// colours.
func TestSafeDistinct(t *testing.T) {
	for _, m := range modes {
		for name, sim := range map[string][3][3]float64{"protan": protan, "deutan": deutan} {
			for i := 1; i <= 6; i++ {
				for j := i + 1; j <= 6; j++ {
					a, b := Slot(Safe, m, i).Strong, Slot(Safe, m, j).Strong
					if d := de2000(lab(simulate(a, sim)), lab(simulate(b, sim))); d < 8 {
						t.Errorf("mode %d %s: slots %d and %d differ by %.1f", m, name, i, j, d)
					}
				}
			}
		}
	}
}

// Every step of every scale meets the contrast rules, and lightness moves
// one way: at least 5 L* between steps for normal vision, and at least 3
// in the colour vision palette under simulated protanopia and
// deuteranopia.
func TestScales(t *testing.T) {
	if testing.Short() {
		t.Skip("walks every scale")
	}
	for _, n := range []Name{Standard, Safe} {
		for _, m := range modes {
			sign := -1.0
			if m == Dark || m == DarkMore {
				sign = 1
			}
			for _, from := range toneList {
				for _, via := range toneList {
					for _, to := range toneList {
						for of := 2; of <= 9; of++ {
							var cols []string
							for st := 1; st <= of; st++ {
								p, ok := Scale(n, m, st, of, from, via, to)
								if !ok {
									t.Fatalf("step %d of %d refused", st, of)
								}
								if c := Contrast(p.BG, p.FG); c < need(m) {
									t.Errorf("scale %d %d %s-%s-%s %d/%d: %.2f", n, m, from, via, to, st, of, c)
								}
								cols = append(cols, p.BG)
							}
							check := func(sim [3][3]float64, min float64, label string) {
								for i := 1; i < len(cols); i++ {
									d := (lab(simulate(cols[i], sim))[0] - lab(simulate(cols[i-1], sim))[0]) * sign
									if d < min {
										t.Errorf("scale %d %d %s-%s-%s of %d %s: step %d moves L* by %.2f", n, m, from, via, to, of, label, i+1, d)
										return
									}
								}
							}
							check(identity, 5, "normal")
							if n == Safe {
								check(protan, 3, "protan")
								check(deutan, 3, "deutan")
							}
						}
					}
				}
			}
		}
	}
}

func TestScaleRange(t *testing.T) {
	for _, c := range [][2]int{{0, 3}, {4, 3}, {1, 1}, {1, 10}, {-1, 5}} {
		if _, ok := Scale(Standard, Light, c[0], c[1], "success", "neutral", "danger"); ok {
			t.Errorf("step %d of %d accepted", c[0], c[1])
		}
	}
	if Slot(Standard, Light, 13) != Slot(Standard, Light, 0) || Slot(Standard, Light, -2) != Slot(Standard, Light, 0) {
		t.Error("slot out of range is not neutral")
	}
	if Tone(Dark, "attention") != Tone(Dark, "neutral") {
		t.Error("unknown tone is not neutral")
	}
}

// The Go scale matches the reference within one unit per channel; web and
// SwiftUI test the same vectors.
func TestVectors(t *testing.T) {
	for _, v := range vectors {
		p, ok := Scale(palName[v.palette], modeName[v.mode], v.step, v.of, v.from, v.via, v.to)
		if !ok || !near(p.BG, v.bg) || p.FG != v.fg {
			t.Errorf("%+v: got %+v %v", v, p, ok)
		}
	}
}

func near(a, b string) bool {
	for i := 1; i < 7; i += 2 {
		x, _ := strconv.ParseInt(a[i:i+2], 16, 0)
		y, _ := strconv.ParseInt(b[i:i+2], 16, 0)
		if x-y > 1 || y-x > 1 {
			return false
		}
	}
	return true
}

// Machado, Oliveira and Fernandes (2009), severity 1.0, on linear RGB.
var (
	identity = [3][3]float64{{1, 0, 0}, {0, 1, 0}, {0, 0, 1}}
	protan   = [3][3]float64{{0.152286, 1.052583, -0.204868}, {0.114503, 0.786281, 0.099216}, {-0.003882, -0.048116, 1.051998}}
	deutan   = [3][3]float64{{0.367322, 0.860646, -0.227968}, {0.280085, 0.672501, 0.047413}, {-0.011820, 0.042940, 0.968881}}
)

func simulate(hex string, m [3][3]float64) [3]float64 {
	v := Linear(hex)
	var o [3]float64
	for i := range 3 {
		o[i] = math.Min(1, math.Max(0, m[i][0]*v[0]+m[i][1]*v[1]+m[i][2]*v[2]))
	}
	return o
}

// lab is CIE L*a*b* (D65) of linear sRGB.
func lab(v [3]float64) [3]float64 {
	r, g, b := v[0], v[1], v[2]
	x := (0.4124*r + 0.3576*g + 0.1805*b) / 0.95047
	y := 0.2126*r + 0.7152*g + 0.0722*b
	z := (0.0193*r + 0.1192*g + 0.9505*b) / 1.08883
	f := func(t float64) float64 {
		if t > 0.008856 {
			return math.Cbrt(t)
		}
		return 7.787*t + 16.0/116
	}
	return [3]float64{116*f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))}
}

func de2000(p, q [3]float64) float64 {
	rad := func(d float64) float64 { return d * math.Pi / 180 }
	deg := func(r float64) float64 { return r * 180 / math.Pi }
	L1, a1, b1 := p[0], p[1], p[2]
	L2, a2, b2 := q[0], q[1], q[2]
	cb := (math.Hypot(a1, b1) + math.Hypot(a2, b2)) / 2
	g := 0.5 * (1 - math.Sqrt(math.Pow(cb, 7)/(math.Pow(cb, 7)+math.Pow(25, 7))))
	a1p, a2p := (1+g)*a1, (1+g)*a2
	c1p, c2p := math.Hypot(a1p, b1), math.Hypot(a2p, b2)
	h1p := math.Mod(deg(math.Atan2(b1, a1p))+360, 360)
	h2p := math.Mod(deg(math.Atan2(b2, a2p))+360, 360)
	dLp, dCp := L2-L1, c2p-c1p
	dhp := 0.0
	if c1p*c2p != 0 {
		dhp = h2p - h1p
		if dhp > 180 {
			dhp -= 360
		} else if dhp < -180 {
			dhp += 360
		}
	}
	dHp := 2 * math.Sqrt(c1p*c2p) * math.Sin(rad(dhp/2))
	lbp, cbp := (L1+L2)/2, (c1p+c2p)/2
	var hbp float64
	switch {
	case c1p*c2p == 0:
		hbp = h1p + h2p
	case math.Abs(h1p-h2p) <= 180:
		hbp = (h1p + h2p) / 2
	case h1p+h2p < 360:
		hbp = (h1p + h2p + 360) / 2
	default:
		hbp = (h1p + h2p - 360) / 2
	}
	tt := 1 - 0.17*math.Cos(rad(hbp-30)) + 0.24*math.Cos(rad(2*hbp)) + 0.32*math.Cos(rad(3*hbp+6)) - 0.20*math.Cos(rad(4*hbp-63))
	dth := 30 * math.Exp(-math.Pow((hbp-275)/25, 2))
	rc := 2 * math.Sqrt(math.Pow(cbp, 7)/(math.Pow(cbp, 7)+math.Pow(25, 7)))
	sl := 1 + 0.015*math.Pow(lbp-50, 2)/math.Sqrt(20+math.Pow(lbp-50, 2))
	sc := 1 + 0.045*cbp
	sh := 1 + 0.015*cbp*tt
	rt := -math.Sin(rad(2*dth)) * rc
	return math.Sqrt(math.Pow(dLp/sl, 2) + math.Pow(dCp/sc, 2) + math.Pow(dHp/sh, 2) + rt*(dCp/sc)*(dHp/sh))
}

func Example() {
	p, _ := Scale(Standard, Light, 5, 5, "success", "warning", "danger")
	fmt.Println(Slot(Standard, Light, 1).BG, Tone(Light, "danger").FG != "", p.FG)
	// Output: #dfedff true #ffffff
}
