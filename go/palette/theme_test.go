package palette

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// check tests every contrast target of spec/design/brand-theme.md section
// 6 on t, independently of how NewTheme reaches them.
func check(t *testing.T, th Theme) {
	t.Helper()
	for _, m := range Modes() {
		more := m == LightMore || m == DarkMore
		text, minor := 7.0, 4.5
		if more {
			text, minor = 10, 7
		}
		c := func(r Role) string { return th.Color(m, r) }
		var pages []string
		for _, r := range pageSurfaces {
			pages = append(pages, c(r))
		}
		withSelected := append(append([]string{}, pages...), c(RoleBGSelected))
		need := func(r Role, ratio float64, on []string) {
			for _, o := range on {
				if got := Contrast(c(r), o); got < ratio {
					t.Errorf("%s mode %d: %s %s on %s is %.2f, want %.1f", th.Spec.Primary, m, r.Property(), c(r), o, got, ratio)
					return
				}
			}
		}
		need(RoleText, text, withSelected)
		need(RoleTextMuted, minor, withSelected)
		need(RoleTextSubtle, minor, withSelected)
		need(RoleAccent, minor, []string{c(RoleTextInverse), c(RoleBG)})
		need(RoleAccentHover, minor, []string{c(RoleTextInverse), c(RoleBG)})
		need(RoleAccentText, minor, withSelected)
		need(RoleFocus, 3, withSelected)
		for _, r := range Roles() {
			if !seedRE.MatchString(c(r)) || c(r) != strings.ToLower(c(r)) {
				t.Errorf("mode %d: %s is %q", m, r.Property(), c(r))
			}
		}
	}
}

// Every seed on a grid of 36 hues, 10 lightness values and 3 chroma values
// gives a theme that meets every target, with and without a neutral seed.
func TestThemeGrid(t *testing.T) {
	for h := 0; h < 360; h += 10 {
		for li := range 10 {
			for _, ch := range []float64{0.02, 0.1, 0.2} {
				seed := fit(0.05+0.1*float64(li), ch, float64(h))
				for _, neutral := range []string{"", "#6b7280", seed} {
					th, err := NewTheme(ThemeSpec{Name: "grid", Primary: seed, Neutral: neutral})
					if err != nil {
						t.Fatalf("seed %s neutral %q: %v", seed, neutral, err)
					}
					check(t, th)
				}
			}
		}
	}
	for _, seed := range []string{"#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff", "#ffff00", "#808080"} {
		th, err := NewTheme(ThemeSpec{Name: "edge", Primary: seed})
		if err != nil {
			t.Fatalf("seed %s: %v", seed, err)
		}
		check(t, th)
	}
}

// A seed that already meets its targets is kept: today's default accent.
func TestThemeKeepsSeed(t *testing.T) {
	th, err := NewTheme(ThemeSpec{Name: "default", Primary: "#5564BF"})
	if err != nil {
		t.Fatal(err)
	}
	if got := th.Color(Light, RoleAccent); got != "#5564bf" {
		t.Errorf("light accent %s, want #5564bf", got)
	}
	coral, _ := NewTheme(ThemeSpec{Name: "openvwr", Primary: "#F84F39"})
	if got := coral.Color(Dark, RoleAccent); got != "#f84f39" {
		t.Errorf("dark coral accent %s, want the seed", got)
	}
}

// An accent near the danger red gives a warning; a blue one does not.
func TestThemeDangerWarning(t *testing.T) {
	coral, _ := NewTheme(ThemeSpec{Name: "openvwr", Primary: "#F84F39"})
	if len(coral.Warnings) == 0 || !strings.Contains(coral.Warnings[0], "danger") {
		t.Errorf("coral warnings %q", coral.Warnings)
	}
	blue, _ := NewTheme(ThemeSpec{Name: "blue", Primary: "#5564bf"})
	if len(blue.Warnings) != 0 {
		t.Errorf("blue warnings %q", blue.Warnings)
	}
}

func TestReadThemeSpec(t *testing.T) {
	good := `{"name": "openvwr", "primary": "#F84F39", "neutral": "#6b7280"}`
	s, err := ReadThemeSpec(strings.NewReader(good))
	if err != nil || s.Name != "openvwr" || s.Neutral != "#6b7280" {
		t.Fatalf("%+v %v", s, err)
	}
	bad := []string{
		`{"name": "x} body{", "primary": "#F84F39"}`,
		`{"name": "Open", "primary": "#F84F39"}`,
		`{"name": "", "primary": "#F84F39"}`,
		`{"name": "1a", "primary": "#F84F39"}`,
		`{"name": "` + strings.Repeat("a", 33) + `", "primary": "#F84F39"}`,
		`{"name": "a\n", "primary": "#F84F39"}`,
		`{"name": "a\u2028", "primary": "#F84F39"}`,
		`{"name": "a", "primary": "#F84F39\u0085"}`,
		`{"name": 7, "primary": "#F84F39"}`,
		`{"name": "a", "primary": ["#F84F39"]}`,
		`{"name": "a", "primary": "red"}`,
		`{"name": "a", "primary": "#fff"}`,
		`{"name": "a", "primary": "#12345g"}`,
		`{"name": "a", "primary": "#123456; background: url(x)"}`,
		`{"name": "a", "primary": "var(--x)"}`,
		`{"name": "a", "primary": "#123456", "neutral": "grey"}`,
		`{"name": "a", "primary": "#123456", "secondary": "#12"}`,
		`{"name": "a", "primary": "#123456", "css": "body{}"}`,
		`{"name": "a", "primary": "#123456"} {"name": "b"}`,
		`[]`,
		`{"name": "a", "primary": "#123456", "neutral": "#123456"}` + strings.Repeat(" ", MaxThemeFile),
	}
	for _, b := range bad {
		if _, err := ReadThemeSpec(strings.NewReader(b)); err == nil {
			t.Errorf("accepted %.60q", b)
		}
	}
	if _, err := NewTheme(ThemeSpec{Name: "a", Primary: "#123456;"}); err == nil {
		t.Error("NewTheme accepted a bad seed")
	}
}

// The theme files in the repository meet every target.
func TestRepositoryThemes(t *testing.T) {
	files, err := filepath.Glob("../../spec/themes/*.json")
	if err != nil || len(files) == 0 {
		t.Fatalf("theme files: %v %v", files, err)
	}
	for _, f := range files {
		r, err := os.Open(f)
		if err != nil {
			t.Fatal(err)
		}
		s, err := ReadThemeSpec(r)
		r.Close()
		if err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		th, err := NewTheme(s)
		if err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		check(t, th)
	}
}

// The seeds with the longest searches (white in light modes, black in dark
// modes) finish quickly.
func TestThemeTime(t *testing.T) {
	for _, seed := range []string{"#ffffff", "#000000", "#ffff00", "#0000ff"} {
		start := time.Now()
		if _, err := NewTheme(ThemeSpec{Name: "t", Primary: seed, Neutral: seed}); err != nil {
			t.Fatal(err)
		}
		if d := time.Since(start); d > time.Second {
			t.Errorf("%s took %v", seed, d)
		}
	}
}

func ExampleNewTheme() {
	th, _ := NewTheme(ThemeSpec{Name: "openvwr", Primary: "#F84F39", Neutral: "#6b7280"})
	fmt.Println(th.Color(Light, RoleAccent), th.Color(Dark, RoleAccent), RoleAccentText.Property())
	// Output: #de3420 #f84f39 --hy-accent-text
}
