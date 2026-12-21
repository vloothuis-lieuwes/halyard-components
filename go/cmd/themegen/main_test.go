package main

import (
	"bytes"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/vloothuis-lieuwes/halyard-components/go/palette"
)

// The generated files in the repository match their theme files. Run
// go generate ./palette after changing a theme file or the algorithm.
func TestGeneratedUpToDate(t *testing.T) {
	th := load(t, "../../../spec/themes/openvwr.json")
	for path, want := range map[string][]byte{
		"../../../web/demo/themes/openvwr.css":                               CSS(th, "openvwr.json"),
		"../../../swift/Tests/HalyardComponentsTests/OpenVWRTheme.gen.swift": Swift(th, "openvwr.json"),
	} {
		got, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(got, want) {
			t.Errorf("%s is out of date: run go generate ./palette", filepath.Base(path))
		}
	}
}

// Every declaration in the stylesheet is a role property with a colour,
// and every selector is the theme class; nothing else reaches it.
func TestCSSShape(t *testing.T) {
	th := load(t, "../../../spec/themes/openvwr.json")
	props := map[string]bool{}
	for _, r := range palette.Roles() {
		props[r.Property()] = true
	}
	decl := regexp.MustCompile(`^\s*(--[a-z-]+): #[0-9a-f]{6};$`)
	sel := regexp.MustCompile(`^\s*(:root\.hy-openvwr(\.dark|:not\(\.light\))?|@media \(prefers-(color-scheme: dark|contrast: more)\)) \{$`)
	inComment := false
	for line := range strings.SplitSeq(strings.TrimSpace(string(CSS(th, "openvwr.json"))), "\n") {
		switch {
		case strings.HasPrefix(line, "/*"):
			inComment = !strings.HasSuffix(line, "*/")
		case inComment:
			inComment = !strings.HasSuffix(line, "*/")
		case strings.TrimSpace(line) == "}":
		case sel.MatchString(line):
		default:
			m := decl.FindStringSubmatch(line)
			if m == nil || !props[m[1]] {
				t.Errorf("unexpected line %q", line)
			}
		}
	}
}

func TestCamel(t *testing.T) {
	for in, want := range map[string]string{"openvwr": "openvwr", "open-vwr": "openVwr", "a-b-c2": "aBC2", "a--b": "aB"} {
		if got := camel(in); got != want {
			t.Errorf("camel(%q) = %q, want %q", in, got, want)
		}
	}
}

func load(t *testing.T, path string) palette.Theme {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	s, err := palette.ReadThemeSpec(f)
	if err != nil {
		t.Fatal(err)
	}
	th, err := palette.NewTheme(s)
	if err != nil {
		t.Fatal(err)
	}
	return th
}
