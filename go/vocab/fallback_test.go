package vocab_test

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// fallbackFixture is one file of fixtures/fallback: a page in this
// vocabulary, its outline after the type fallback to the baseline with the
// Go code fallbacks (outline), and with the manifest's expressions only
// (declared).
type fallbackFixture struct {
	Name     string       `json:"name"`
	Outline  string       `json:"outline"`
	Declared string       `json:"declared"`
	Page     halyard.Page `json:"page"`
}

func baselineCaps(t *testing.T) manifest.Caps {
	t.Helper()
	caps, err := manifest.NewCaps()
	if err != nil {
		t.Fatal(err)
	}
	return caps
}

// strict is the fallback a test runs: every problem fails the page.
func strict(code []halyard.CodeFallback) *halyard.Fallback {
	return &halyard.Fallback{Catalog: vocab.Catalog, Code: code, Strict: true}
}

// fallBack applies f for caps and checks that only renderable types are
// left.
func fallBack(t *testing.T, f *halyard.Fallback, caps manifest.Caps, p *halyard.Page) *halyard.Page {
	t.Helper()
	out, err := f.Page(context.Background(), caps, p)
	if err != nil {
		t.Fatalf("fallback: %v", err)
	}
	for _, b := range out.Blocks {
		if !caps.Has(b.Type) {
			t.Errorf("block %s is still %s", b.ID, b.Type)
		}
	}
	for _, m := range out.Markup {
		if !caps.Has(m.Kind) {
			t.Errorf("markup %s is still %s", m.ID, m.Kind)
		}
	}
	for _, l := range out.Links {
		if !caps.Has(l.Kind) {
			t.Errorf("link %s is still %s", l.ID, l.Kind)
		}
	}
	if err := halyard.Validate(out); err != nil {
		t.Errorf("validate: %v", err)
	}
	return out
}

func outline(t *testing.T, p *halyard.Page) string {
	t.Helper()
	s, err := halyard.Outline(p)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// structure lists the tree of p: each block and markup entry by id and
// name, indented by depth, then each link by its ends. It leaves out types,
// fields and text, which the fallback may change.
func structure(t *testing.T, p *halyard.Page) string {
	t.Helper()
	root, err := halyard.Tree(p)
	if err != nil {
		t.Fatal(err)
	}
	var sb strings.Builder
	var walk func(n *halyard.Node, ind string)
	walk = func(n *halyard.Node, ind string) {
		for _, c := range n.Children {
			if c.Markup != nil {
				sb.WriteString(ind + "# " + c.Markup.ID + " " + c.Markup.Name() + "\n")
				walk(c, ind+"  ")
				continue
			}
			sb.WriteString(ind + "- " + c.Block.ID + " " + c.Block.Name() + "\n")
		}
	}
	walk(root, "")
	for _, l := range p.Links {
		sb.WriteString("link " + l.ID + ": " + l.From + " -> " + l.To + "\n")
	}
	return sb.String()
}

// TestFallbackFixtures checks that every type of the vocabulary falls back
// to the baseline with what the user must see (vocabulary section 7):
// the same tree, labels, fields and text.
func TestFallbackFixtures(t *testing.T) {
	files, err := filepath.Glob("../../fixtures/fallback/*.json")
	if err != nil || len(files) == 0 {
		t.Fatalf("no fallback fixtures: %v", err)
	}
	caps := baselineCaps(t)
	seen := map[string]bool{}
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		var fx fallbackFixture
		if err := json.Unmarshal(raw, &fx); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		t.Run(fx.Name, func(t *testing.T) {
			if err := halyard.Validate(&fx.Page); err != nil {
				t.Fatalf("core validate: %v", err)
			}
			for _, b := range fx.Page.Blocks {
				seen[manifest.Canonical(b.Type)] = true
			}
			for _, m := range fx.Page.Markup {
				seen[manifest.Canonical(m.Kind)] = true
			}
			for _, l := range fx.Page.Links {
				seen[manifest.Canonical(l.Kind)] = true
			}
			full := fallBack(t, strict(vocab.Fallbacks), caps, &fx.Page)
			decl := fallBack(t, strict(nil), caps, &fx.Page)
			got, declared := outline(t, full), outline(t, decl)
			if *update {
				fx.Outline, fx.Declared = got, declared
				rewriteFallback(t, f, &fx)
			}
			if got != fx.Outline {
				t.Errorf("outline\n got: %q\nwant: %q", got, fx.Outline)
			}
			if declared != fx.Declared {
				t.Errorf("declared outline\n got: %q\nwant: %q", declared, fx.Declared)
			}
			want := structure(t, &fx.Page)
			if got := structure(t, full); got != want {
				t.Errorf("tree changed\n got: %q\nwant: %q", got, want)
			}
			if got := structure(t, decl); got != want {
				t.Errorf("tree changed (declared)\n got: %q\nwant: %q", got, want)
			}
		})
	}
	for _, k := range []manifest.Kind{manifest.KindBlock, manifest.KindMarkup, manifest.KindLink} {
		for name := range vocab.Manifest.TypesOf(k) {
			if !seen[name] {
				t.Errorf("no fallback fixture for %s", name)
			}
		}
	}
}

// TestFallbackKeepsFixtureTrees runs the lens fixtures through the fallback:
// each keeps its tree, and no item fails.
func TestFallbackKeepsFixtureTrees(t *testing.T) {
	files, _ := filepath.Glob("../../fixtures/*.json")
	caps := baselineCaps(t)
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		var fx fixture
		if err := json.Unmarshal(raw, &fx); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		t.Run(fx.Name, func(t *testing.T) {
			// Selectors and placeholders may become unmatched
			// (spec/manifest.md 6.5): two types that fall back to entry@1
			// can no longer be told apart, and entry@1 has no key for
			// {props.key}. Items themselves must never fail.
			f := &halyard.Fallback{Catalog: vocab.Catalog, Code: vocab.Fallbacks, Report: func(p halyard.FallbackProblem) {
				if p.Reason != halyard.ReasonSelector && p.Reason != halyard.ReasonPlaceholder {
					t.Errorf("problem %+v", p)
				}
			}}
			out := fallBack(t, f, caps, &fx.Page)
			if got, want := structure(t, out), structure(t, &fx.Page); got != want {
				t.Errorf("tree changed\n got: %q\nwant: %q", got, want)
			}
		})
	}
}

// TestFallbackPrefersRow checks the intermediate step: a client that draws
// row@1 but not card@1 gets a row with the same key, fields and text.
func TestFallbackPrefersRow(t *testing.T) {
	caps, _ := manifest.NewCaps(vocab.TypeRowV1)
	p := &halyard.Page{Halyard: halyard.Version, Path: "/b", Position: "p", Blocks: []halyard.Block{{
		ID: "T-1", Type: vocab.TypeCardV1, Label: "Fix",
		Props: vocab.CardV1{Key: "T-1", Text: "x", Category: &vocab.Category{Axis: "status", Value: "ready"}}.Encode(),
	}}}
	out := fallBack(t, strict(vocab.Fallbacks), caps, p)
	r := vocab.DecodeBlock(&out.Blocks[0])
	if out.Blocks[0].Type != vocab.TypeRowV1 || r.Key != "T-1" || r.Text != "x" {
		t.Errorf("got %s %+v", out.Blocks[0].Type, r)
	}
}

func rewriteFallback(t *testing.T, path string, fx *fallbackFixture) {
	t.Helper()
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	if err := enc.Encode(fx); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, buf.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
}

// Code fallbacks read props built by a generated Encode, which holds typed
// Go values, the same as props decoded from JSON.
func TestFallbackReadsEncodedProps(t *testing.T) {
	props := vocab.LogV1{Lines: []string{"one", "two"}, Dropped: 3, Done: true}.Encode()
	var mapFn func(context.Context, halyard.FallbackItem) (string, halyard.Props, error)
	for _, f := range vocab.Fallbacks {
		if f.From == vocab.TypeLogV1 {
			mapFn = f.Map
		}
	}
	_, out, err := mapFn(context.Background(), halyard.FallbackItem{Type: vocab.TypeLogV1, Label: "Job", Props: props})
	if err != nil {
		t.Fatal(err)
	}
	e, _, _ := baseline.DecodeEntryV1(out)
	if !strings.Contains(e.Text, "two") || !strings.Contains(e.Text, "3 earlier") {
		t.Fatalf("log fallback text = %q", e.Text)
	}
}
