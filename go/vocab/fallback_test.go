package vocab_test

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/outline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
	"github.com/vloothuis-lieuwes/halyard/go/server/fit"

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
func strict(code []fit.CodeFallback) *fit.Fallback {
	return &fit.Fallback{Catalog: vocab.Catalog, Code: code, Strict: true}
}

// fallBack applies f for caps and checks that only renderable types are
// left.
func fallBack(t *testing.T, f *fit.Fallback, caps manifest.Caps, p *halyard.Page) *halyard.Page {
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
	if err := page.Validate(out); err != nil {
		t.Errorf("validate: %v", err)
	}
	return out
}

func outlineOf(t *testing.T, p *halyard.Page) string {
	t.Helper()
	s, err := outline.Outline(p)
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
	root, err := page.Tree(p)
	if err != nil {
		t.Fatal(err)
	}
	var sb strings.Builder
	var walk func(n *page.Node, ind string)
	walk = func(n *page.Node, ind string) {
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
			if err := page.Validate(&fx.Page); err != nil {
				t.Fatalf("core validate: %v", err)
			}
			for _, b := range fx.Page.Blocks {
				seen[b.Type] = true
			}
			for _, m := range fx.Page.Markup {
				seen[m.Kind] = true
			}
			for _, l := range fx.Page.Links {
				seen[l.Kind] = true
			}
			full := fallBack(t, strict(vocab.Fallbacks), caps, &fx.Page)
			decl := fallBack(t, strict(nil), caps, &fx.Page)
			got, declared := outlineOf(t, full), outlineOf(t, decl)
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
			if !seen[manifest.FullName(vocab.Manifest.Vocabulary, name)] {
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
			f := &fit.Fallback{Catalog: vocab.Catalog, Code: vocab.Fallbacks, Report: func(p fit.FallbackProblem) {
				if p.Reason != fit.ReasonSelector && p.Reason != fit.ReasonPlaceholder {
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
	props := vocab.LogV1{Lines: []string{"one", "two"}, Dropped: 3, State: vocab.LogV1StateSucceeded}.Encode()
	var mapFn func(context.Context, fit.FallbackItem) (string, halyard.Props, error)
	for _, f := range vocab.Fallbacks {
		if f.From == vocab.TypeLogV1 {
			mapFn = f.Map
		}
	}
	_, out, err := mapFn(context.Background(), fit.FallbackItem{Type: vocab.TypeLogV1, Label: "Job", Props: props})
	if err != nil {
		t.Fatal(err)
	}
	e, _, _ := baseline.DecodeEntryV1(out)
	if !strings.Contains(e.Text, "two") || !strings.Contains(e.Text, "3 earlier") {
		t.Fatalf("log fallback text = %q", e.Text)
	}
	if len(e.Fields) != 1 || e.Fields[0].Value != "succeeded" {
		t.Fatalf("log fallback status = %+v", e.Fields)
	}
	for state, want := range map[string]string{vocab.LogV1StateFailed: "failed", vocab.LogV1StateRunning: "running", "bogus": "running"} {
		_, out, _ := mapFn(context.Background(), fit.FallbackItem{Type: vocab.TypeLogV1, Label: "Job", Props: halyard.Props{"state": state}})
		if e, _, _ := baseline.DecodeEntryV1(out); len(e.Fields) != 1 || e.Fields[0].Value != want {
			t.Errorf("state %q: %+v, want %q", state, e.Fields, want)
		}
	}
}

type langKey struct{}

// dutch is a test translation of the labels; Status is left out so it
// falls back to English.
func dutch(ctx context.Context) vocab.Labels {
	if ctx.Value(langKey{}) != "nl" {
		return vocab.Labels{}
	}
	return vocab.Labels{Key: "Sleutel", Current: "Huidig", Running: "bezig",
		EarlierLines: func(n int64) string { return "(" + strconv.FormatInt(n, 10) + " eerdere regels)" }}
}

// TestFallbacksWithLabels checks that FallbacksWith writes the labels the
// caller gives for the request's context, English for an empty field, and
// English for every label of Fallbacks.
func TestFallbacksWithLabels(t *testing.T) {
	caps := baselineCaps(t)
	page := func() *halyard.Page {
		return &halyard.Page{Halyard: halyard.Version, Path: "/x", Position: "p", Blocks: []halyard.Block{
			{ID: "c", Type: vocab.TypeRecordV1, Label: "Fix", Props: vocab.RecordV1{Key: "T-1"}.Encode()},
			{ID: "s", Type: vocab.TypePlacesV1, Label: "Space", Props: vocab.PlacesV1{
				Options: []vocab.Option{{Label: "Home", Path: "/home"}}, Selected: 0}.Encode()},
			{ID: "l", Type: vocab.TypeLogV1, Label: "Job", Props: vocab.LogV1{Lines: []string{"a"}, Dropped: 2}.Encode()},
		}}
	}
	fields := func(ctx context.Context, code []fit.CodeFallback) string {
		f := strict(code)
		out, err := f.Page(ctx, caps, page())
		if err != nil {
			t.Fatal(err)
		}
		var sb strings.Builder
		for _, b := range out.Blocks {
			e, _, _ := baseline.DecodeEntryV1(b.Props)
			for _, fl := range e.Fields {
				sb.WriteString(fl.Label + "=" + fl.Value + ";")
			}
			sb.WriteString(e.Text + "|")
		}
		return sb.String()
	}
	nl := context.WithValue(context.Background(), langKey{}, "nl")
	en := "Key=T-1;|Current=Home;Home=/home;|Status=running;(2 earlier lines)\na|"
	for _, c := range []struct {
		name string
		ctx  context.Context
		code []fit.CodeFallback
		want string
	}{
		{"dutch", nl, vocab.FallbacksWith(dutch), "Sleutel=T-1;|Huidig=Home;Home=/home;|Status=bezig;(2 eerdere regels)\na|"},
		{"empty labels are English", context.Background(), vocab.FallbacksWith(dutch), en},
		{"Fallbacks are English", nl, vocab.Fallbacks, en},
	} {
		t.Run(c.name, func(t *testing.T) {
			if got := fields(c.ctx, c.code); got != c.want {
				t.Errorf("\n got: %q\nwant: %q", got, c.want)
			}
		})
	}
}
