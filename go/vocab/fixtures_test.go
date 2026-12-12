package vocab_test

import (
	"bytes"
	"encoding/json"
	"flag"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/outline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

var update = flag.Bool("update", false, "rewrite the outline and check of each fixture")

type fixture struct {
	Name    string       `json:"name"`
	Check   string       `json:"check"`
	Outline string       `json:"outline"`
	Page    halyard.Page `json:"page"`
}

func TestFixtures(t *testing.T) {
	files, err := filepath.Glob("../../fixtures/*.json")
	if err != nil || len(files) == 0 {
		t.Fatalf("no fixtures: %v", err)
	}
	widgets, err := filepath.Glob("../../fixtures/widgets/*.json")
	if err != nil || len(widgets) == 0 {
		t.Fatalf("no widget fixtures: %v", err)
	}
	files = append(files, widgets...)
	failing := 0
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		var fx fixture
		if err := json.Unmarshal(raw, &fx); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		t.Run(filepath.Base(f), func(t *testing.T) {
			if err := page.Validate(&fx.Page); err != nil {
				t.Fatalf("core validate: %v", err)
			}
			got, err := outline.Outline(&fx.Page)
			if err != nil {
				t.Fatal(err)
			}
			ok, code := vocab.CheckLens(&fx.Page)
			if *update {
				fx.Outline, fx.Check = got, code
				rewrite(t, f, raw, got, code)
			}
			if fx.Name == "" {
				t.Error("fixture needs a name")
			}
			if got != fx.Outline {
				t.Errorf("outline\n got: %q\nwant: %q", got, fx.Outline)
			}
			if code != fx.Check || ok != (fx.Check == vocab.CheckOK) {
				t.Errorf("CheckLens = %v %q, want %q", ok, code, fx.Check)
			}
			lens, _ := vocab.EffectiveLens(&fx.Page, nil)
			want := ""
			if ok && fx.Page.Lens != "" {
				want = fx.Page.Lens
			}
			if lens != want {
				t.Errorf("EffectiveLens = %q, want %q", lens, want)
			}
		})
		if fx.Check != vocab.CheckOK {
			failing++
		}
	}
	if failing < 2 {
		t.Errorf("want at least two failing fixtures, have %d", failing)
	}
}

var (
	checkLine   = regexp.MustCompile(`(?m)^  "check": .*,$`)
	outlineLine = regexp.MustCompile(`(?m)^  "outline": .*,$`)
)

// rewrite replaces the check and outline lines, keeping the layout.
func rewrite(t *testing.T, path string, raw []byte, outline, check string) {
	t.Helper()
	enc := func(s string) []byte {
		var buf bytes.Buffer
		e := json.NewEncoder(&buf)
		e.SetEscapeHTML(false)
		if err := e.Encode(s); err != nil {
			t.Fatal(err)
		}
		return bytes.TrimSpace(buf.Bytes())
	}
	out := checkLine.ReplaceAllLiteral(raw, append(append([]byte(`  "check": `), enc(check)...), ','))
	out = outlineLine.ReplaceAllLiteral(out, append(append([]byte(`  "outline": `), enc(outline)...), ','))
	if err := os.WriteFile(path, out, 0o644); err != nil {
		t.Fatal(err)
	}
}

// TestGenerated fails when the generated code is stale or the manifest has
// a breaking change against the released snapshot.
func TestGenerated(t *testing.T) {
	if testing.Short() {
		t.Skip("runs the generator")
	}
	gen := exec.Command("go", "run", "github.com/vloothuis-lieuwes/halyard/go/cmd/halyard",
		"gen", "-check", "-go", "vocab_gen.go", "-package", "vocab",
		"-ts", "../../web/src/vocab.gen.ts",
		"-swift", "../../swift/Sources/HalyardComponents/Vocabulary.gen.swift", "-swift-name", "Components",
		"../../spec/manifest")
	if out, err := gen.CombinedOutput(); err != nil {
		t.Fatalf("gen -check: %v\n%s", err, out)
	}
	diff := exec.Command("go", "run", "github.com/vloothuis-lieuwes/halyard/go/cmd/halyard",
		"diff", "../../spec/manifest.released.json", "../../spec/manifest")
	if out, err := diff.CombinedOutput(); err != nil {
		t.Fatalf("diff against released: %v\n%s", err, out)
	}
}
