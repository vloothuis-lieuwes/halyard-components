package palette

//go:generate go run ../cmd/themegen -in ../../spec/themes/openvwr.json -css ../../web/demo/themes/openvwr.css -swift ../../swift/Tests/HalyardComponentsTests/OpenVWRTheme.gen.swift

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"strings"
)

// A brand theme (spec/design/brand-theme.md): one or two seed colours
// become the colour roles of an app theme, in every mode, with every
// text, accent and focus role at its contrast target.

// ThemeSpec is a theme file: a name and the seed colours.
type ThemeSpec struct {
	// Name gives the root class hy-<name>.
	Name string `json:"name"`
	// Primary is the brand colour, "#rrggbb".
	Primary string `json:"primary"`
	// Neutral is the colour the greys lean towards; empty for a faint
	// tint of the primary hue.
	Neutral string `json:"neutral,omitempty"`
	// Secondary is reserved for a second brand colour. It is checked but
	// not used.
	Secondary string `json:"secondary,omitempty"`
}

// MaxThemeFile is the largest theme file ReadThemeSpec accepts.
const MaxThemeFile = 4096

var (
	themeNameRE = regexp.MustCompile(`^[a-z][a-z0-9-]{0,31}$`)
	seedRE      = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
)

// ReadThemeSpec reads and checks a theme file: one JSON object with the
// members of ThemeSpec and nothing else.
func ReadThemeSpec(r io.Reader) (ThemeSpec, error) {
	raw, err := io.ReadAll(io.LimitReader(r, MaxThemeFile+1))
	if err != nil {
		return ThemeSpec{}, err
	}
	if len(raw) > MaxThemeFile {
		return ThemeSpec{}, fmt.Errorf("theme file larger than %d bytes", MaxThemeFile)
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var s ThemeSpec
	if err := dec.Decode(&s); err != nil {
		return ThemeSpec{}, fmt.Errorf("theme file: %w", err)
	}
	if dec.More() {
		return ThemeSpec{}, errors.New("theme file: more than one value")
	}
	return s, s.Validate()
}

// Validate checks the name and the seeds.
func (s ThemeSpec) Validate() error {
	if !themeNameRE.MatchString(s.Name) {
		return fmt.Errorf("theme name %q: want a lowercase letter, then up to 31 lowercase letters, digits or -", s.Name)
	}
	if !seedRE.MatchString(s.Primary) {
		return fmt.Errorf("primary %q: want #rrggbb", s.Primary)
	}
	for _, c := range []struct{ name, v string }{{"neutral", s.Neutral}, {"secondary", s.Secondary}} {
		if c.v != "" && !seedRE.MatchString(c.v) {
			return fmt.Errorf("%s %q: want #rrggbb", c.name, c.v)
		}
	}
	return nil
}

// Role is a colour role of a theme.
type Role int

// Roles, in the order of the generated files.
const (
	RoleBG Role = iota
	RoleBGRaised
	RoleBGSunken
	RolePageBG
	RoleBGHover
	RoleBGActive
	RoleSidebarBG
	RoleSidebarHover
	RoleSidebarActive
	RoleBorder
	RoleBorderRaised
	RoleBorderStrong
	RoleBGSelected
	RoleText
	RoleTextMuted
	RoleTextSubtle
	RoleTextInverse
	RoleAccent
	RoleAccentHover
	RoleAccentText
	RoleFocus
	roleCount
)

var roleNames = [roleCount]struct{ prop, swift string }{
	{"--rl-color-bg", "bg"},
	{"--rl-color-bg-raised", "bgRaised"},
	{"--rl-color-bg-sunken", "bgSunken"},
	{"--hy-page-bg", "pageBG"},
	{"--rl-color-bg-hover", "bgHover"},
	{"--rl-color-bg-active", "bgActive"},
	{"--rl-color-sidebar-bg", "sidebarBG"},
	{"--rl-color-sidebar-hover", "sidebarHover"},
	{"--rl-color-sidebar-active", "sidebarActive"},
	{"--rl-color-border", "border"},
	{"--rl-color-border-raised", "borderRaised"},
	{"--rl-color-border-strong", "borderStrong"},
	{"--rl-color-bg-selected", "bgSelected"},
	{"--rl-color-text", "text"},
	{"--rl-color-text-muted", "textMuted"},
	{"--rl-color-text-subtle", "textSubtle"},
	{"--rl-color-text-inverse", "textInverse"},
	{"--rl-color-accent", "accent"},
	{"--rl-color-accent-hover", "accentHover"},
	{"--hy-accent-text", "accentText"},
	{"--rl-color-focus", "focus"},
}

// Roles lists every role.
func Roles() []Role {
	out := make([]Role, roleCount)
	for i := range out {
		out[i] = Role(i)
	}
	return out
}

// Property is the CSS custom property of r in the app theme contract
// (web/DESIGN-lit.md section 8).
func (r Role) Property() string { return roleNames[r].prop }

// SwiftName is the member name of r in HalyardTheme.Colors.
func (r Role) SwiftName() string { return roleNames[r].swift }

var modeNames = [4]string{"light", "dark", "light, more contrast", "dark, more contrast"}

// Modes lists the modes in table order.
func Modes() []Mode { return []Mode{Light, Dark, LightMore, DarkMore} }

// Theme is the colour of every role in every mode.
type Theme struct {
	Spec ThemeSpec
	// Warnings are design concerns that do not stop the theme, such as an
	// accent close to the danger colour.
	Warnings []string
	colors   [4][roleCount]string
}

// Color is the colour of role r in mode m, "#rrggbb".
func (t Theme) Color(m Mode, r Role) string { return t.colors[m.index()][r] }

// Contrast targets (WCAG 2). Normal modes, then more contrast.
const (
	textTarget, textTargetMore   = 7.0, 10.0
	minorTarget, minorTargetMore = 4.5, 7.0
	focusTarget                  = 3.0
	dangerDistance               = 10.0
	lightStep                    = 0.005
	hoverStep                    = 0.04
)

type lch struct{ l, c, h float64 }

// surface lightness per role: light, then dark.
var surfaceL = map[Role][2]float64{
	RoleBG:            {1, 0.16},
	RoleBGRaised:      {1, 0.20},
	RoleBGSunken:      {0.985, 0.12},
	RolePageBG:        {0.97, 0.12},
	RoleSidebarBG:     {0.97, 0.12},
	RoleBGHover:       {0.96, 0.22},
	RoleBGActive:      {0.935, 0.26},
	RoleSidebarHover:  {0.94, 0.22},
	RoleSidebarActive: {0.91, 0.27},
	RoleBorder:        {0.91, 0.30},
	RoleBorderRaised:  {0.91, 0.30},
	RoleBorderStrong:  {0.86, 0.36},
}

// The surfaces text and accents are drawn on.
var pageSurfaces = []Role{RoleBG, RoleBGRaised, RoleBGSunken, RolePageBG, RoleSidebarBG, RoleBGHover, RoleBGActive, RoleSidebarHover, RoleSidebarActive}

// NewTheme derives every role in every mode from the seeds of s.
func NewTheme(s ThemeSpec) (Theme, error) {
	if err := s.Validate(); err != nil {
		return Theme{}, err
	}
	s.Primary = strings.ToLower(s.Primary)
	s.Neutral = strings.ToLower(s.Neutral)
	s.Secondary = strings.ToLower(s.Secondary)
	p := toOKLCH(s.Primary)
	n := lch{c: 0.01, h: p.h}
	if s.Neutral != "" {
		n = toOKLCH(s.Neutral)
		n.c = math.Min(n.c, 0.03)
	}
	t := Theme{Spec: s}
	for _, m := range Modes() {
		c, err := modeColors(m, s.Primary, p, n)
		if err != nil {
			return Theme{}, fmt.Errorf("theme %s, mode %d: %w", s.Name, m, err)
		}
		t.colors[m.index()] = c
	}
	for _, m := range Modes() {
		accent, danger := t.Color(m, RoleAccent), Tone(m, "danger").Strong
		if d := de2000(lab(Linear(accent)), lab(Linear(danger))); d < dangerDistance {
			t.Warnings = append(t.Warnings, fmt.Sprintf("mode %s: the accent %s is %.1f (CIEDE2000) from the danger colour %s; danger actions must not rely on colour alone", modeNames[m.index()], accent, d, danger))
		}
	}
	return t, nil
}

func modeColors(m Mode, seed string, p, n lch) ([roleCount]string, error) {
	var out [roleCount]string
	dark := m == Dark || m == DarkMore
	more := m == LightMore || m == DarkMore
	side, dir := 0, -1.0
	if dark {
		side, dir = 1, 1.0
	}
	neutral := func(l float64) string { return fit(l, n.c*math.Min(1, 4*l*(1-l)), n.h) }
	for r, l := range surfaceL {
		out[r] = neutral(l[side])
	}
	soft := lch{l: 0.955, c: math.Min(p.c, 0.035), h: p.h}
	if dark {
		soft = lch{l: 0.28, c: math.Min(p.c, 0.05), h: p.h}
	}
	out[RoleBGSelected] = fit(soft.l, soft.c, soft.h)
	out[RoleTextInverse] = "#ffffff"
	if dark {
		out[RoleTextInverse] = out[RoleBG]
	}
	pages := make([]string, 0, len(pageSurfaces)+1)
	for _, r := range pageSurfaces {
		pages = append(pages, out[r])
	}
	withSelected := append(pages, out[RoleBGSelected])

	text, minor := textTarget, minorTarget
	textStart := [2]float64{0.25, 0.93}
	if more {
		text, minor = textTargetMore, minorTargetMore
		textStart = [2]float64{0.18, 0.97}
	}
	var err error
	set := func(r Role, from lch, need float64, on []string) {
		if err != nil {
			return
		}
		var ok bool
		out[r], ok = reach(from, need, on, dir)
		if from == p && minContrast(seed, on) >= need {
			out[r], ok = seed, true
		}
		if !ok {
			err = fmt.Errorf("%s cannot reach %.1f:1", r.Property(), need)
		}
	}
	tn := func(l float64) lch { return lch{l, n.c * math.Min(1, 4*l*(1-l)), n.h} }
	set(RoleText, tn(textStart[side]), text, withSelected)
	set(RoleTextMuted, tn([2]float64{0.5, 0.75}[side]), minor, withSelected)
	out[RoleTextSubtle] = out[RoleTextMuted]
	fill := []string{out[RoleTextInverse], out[RoleBG]}
	set(RoleAccent, p, minor, fill)
	if err == nil {
		a := toOKLCH(out[RoleAccent])
		set(RoleAccentHover, lch{a.l + dir*hoverStep, p.c, p.h}, minor, fill)
	}
	set(RoleAccentText, p, minor, withSelected)
	set(RoleFocus, p, focusTarget, withSelected)
	return out, err
}

// reach is the colour on the ramp of from, starting at its lightness and
// moving in steps towards black (dir -1) or white (dir 1), that first
// reaches need against every colour of on. ok is false when not even
// black or white does.
func reach(from lch, need float64, on []string, dir float64) (string, bool) {
	l := math.Min(1, math.Max(0, from.l))
	for {
		x := fit(l, from.c, from.h)
		if minContrast(x, on) >= need {
			return x, true
		}
		if (dir < 0 && l <= 0) || (dir > 0 && l >= 1) {
			return x, false
		}
		l = math.Min(1, math.Max(0, l+dir*lightStep))
	}
}

func minContrast(x string, on []string) float64 {
	low := math.Inf(1)
	for _, o := range on {
		low = math.Min(low, Contrast(x, o))
	}
	return low
}

// toOKLCH is OKLCH of "#rrggbb", hue in degrees.
func toOKLCH(hex string) lch {
	v := Linear(hex)
	l := math.Cbrt(0.4122214708*v[0] + 0.5363325363*v[1] + 0.0514459929*v[2])
	m := math.Cbrt(0.2119034982*v[0] + 0.6806995451*v[1] + 0.1073969566*v[2])
	s := math.Cbrt(0.0883024619*v[0] + 0.2817188376*v[1] + 0.6299787005*v[2])
	L := 0.2104542553*l + 0.7936177850*m - 0.0040720468*s
	a := 1.9779984951*l - 2.4285922050*m + 0.4505937099*s
	b := 0.0259040371*l + 0.7827717662*m - 0.8086757660*s
	return lch{L, math.Hypot(a, b), math.Mod(math.Atan2(b, a)*180/math.Pi+360, 360)}
}
