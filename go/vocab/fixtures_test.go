package vocab_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	halyard "github.com/sourcehaven-bv/halyard/go"

	"github.com/sourcehaven-bv/halyard-components/go/vocab"
)

type fixture struct {
	Name    string       `json:"name"`
	Page    halyard.Page `json:"page"`
	Outline string       `json:"outline"`
	Check   string       `json:"check"`
}

func TestFixtures(t *testing.T) {
	files, err := filepath.Glob("../../fixtures/*.json")
	if err != nil || len(files) == 0 {
		t.Fatalf("no fixtures: %v", err)
	}
	failing := 0
	for _, f := range files {
		t.Run(filepath.Base(f), func(t *testing.T) {
			raw, err := os.ReadFile(f)
			if err != nil {
				t.Fatal(err)
			}
			var fx fixture
			if err := json.Unmarshal(raw, &fx); err != nil {
				t.Fatal(err)
			}
			if fx.Name == "" || fx.Check == "" {
				t.Fatal("fixture needs name and check")
			}
			if err := halyard.Validate(&fx.Page); err != nil {
				t.Fatalf("core validate: %v", err)
			}
			got, err := halyard.Outline(&fx.Page)
			if err != nil {
				t.Fatal(err)
			}
			if got != fx.Outline {
				t.Errorf("outline\n got: %q\nwant: %q", got, fx.Outline)
			}
			ok, code := vocab.CheckLens(&fx.Page)
			if code != fx.Check || ok != (fx.Check == vocab.CheckOK) {
				t.Errorf("CheckLens = %v %q, want %q", ok, code, fx.Check)
			}
			lens, _ := vocab.EffectiveLens(&fx.Page)
			if ok && lens != fx.Page.Lens || !ok && lens != vocab.LensList {
				t.Errorf("EffectiveLens = %q", lens)
			}
		})
		if raw, _ := os.ReadFile(f); json.Valid(raw) {
			var fx fixture
			_ = json.Unmarshal(raw, &fx)
			if fx.Check != vocab.CheckOK {
				failing++
			}
		}
	}
	if failing < 2 {
		t.Errorf("want at least two failing fixtures, have %d", failing)
	}
}
