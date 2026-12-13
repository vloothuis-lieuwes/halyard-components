package vocab

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

func TestCopyText(t *testing.T) {
	raw, err := os.ReadFile("../../fixtures/copy/text.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Cases []struct {
			Name, Text string
			Repeat     int
			Copied     *string
		}
	}
	if err := json.Unmarshal(raw, &f); err != nil || len(f.Cases) == 0 {
		t.Fatalf("%d cases, %v", len(f.Cases), err)
	}
	for _, c := range f.Cases {
		t.Run(c.Name, func(t *testing.T) {
			n := max(c.Repeat, 1)
			got, ok := CopyText(strings.Repeat(c.Text, n))
			if ok != (c.Copied != nil) || ok && got != strings.Repeat(*c.Copied, n) {
				t.Errorf("got %q %v", got, ok)
			}
		})
	}
}

func TestCopy(t *testing.T) {
	a, ok := Copy("cp", "Copy link", CopyV1{Text: " TKT-12\n", Path: "/item/TKT-12"})
	if !ok || a.Kind != TypeCopyV1 || a.Scope.Level != halyard.LevelPage {
		t.Fatalf("got %+v %v", a, ok)
	}
	v, problems, ok := DecodeCopyV1(a.Props)
	if !ok || len(problems) > 0 || v != (CopyV1{Text: "TKT-12", Path: "/item/TKT-12"}) {
		t.Fatalf("got %+v %v %v", v, problems, ok)
	}
	if a, ok := Copy("cp", "Copy", CopyV1{Text: "x", Path: "//evil.test"}); !ok || len(a.Props) != 1 || a.Props["text"] != "x" {
		t.Errorf("a bad path stayed: %+v %v", a, ok)
	}
	if _, ok := Copy("cp", "Copy", CopyV1{Text: strings.Repeat("x", MaxCopy+1), Path: "evil"}); ok {
		t.Error("an action with nothing to copy")
	}
}
