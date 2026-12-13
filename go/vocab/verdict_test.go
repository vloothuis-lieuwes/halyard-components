package vocab

import (
	"fmt"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
)

func TestVerdict(t *testing.T) {
	d, ok := Verdict([]Mark{
		{Key: "a", Mark: MarkIncorrect},
		{Key: "a", Mark: MarkCorrect},
		{Key: "", Mark: MarkCorrect},
		{Key: "b", Mark: "maybe"},
		{Key: "c", Mark: MarkCorrect},
	})
	if !ok || d.Name != TypeVerdictV1 {
		t.Fatalf("got %v %v", d, ok)
	}
	v, problems, ok := DecodeVerdictV1(d.Props)
	if !ok || len(problems) > 0 {
		t.Fatalf("decode: %v %v", problems, ok)
	}
	want := []Mark{{Key: "a", Mark: MarkIncorrect}, {Key: "c", Mark: MarkCorrect}}
	if fmt.Sprint(v.Marks) != fmt.Sprint(want) {
		t.Errorf("marks = %+v, want %+v", v.Marks, want)
	}
	// The decoration applies to an input only.
	caps, err := manifest.NewCaps(TypeVerdictV1)
	if err != nil {
		t.Fatal(err)
	}
	if got := page.DecorFor(Catalog, caps, manifest.KindBlock, "halyard.input@1", []halyard.Decoration{d}); len(got) != 1 {
		t.Errorf("on input: %v", got)
	}
	if got := page.DecorFor(Catalog, caps, manifest.KindBlock, TypeRecordV1, []halyard.Decoration{d}); len(got) != 0 {
		t.Errorf("on record: %v", got)
	}
}

func TestVerdictDecodeDropsUnknownMark(t *testing.T) {
	props := map[string]any{"marks": []any{
		map[string]any{"key": "a", "mark": "maybe"},
		map[string]any{"key": "b", "mark": "correct"},
	}}
	v, _, ok := DecodeVerdictV1(props)
	if !ok || len(v.Marks) != 1 || v.Marks[0].Key != "b" {
		t.Errorf("got %+v %v", v.Marks, ok)
	}
}

func TestVerdictLimits(t *testing.T) {
	if _, ok := Verdict(nil); ok {
		t.Error("empty list gave a decoration")
	}
	if _, ok := Verdict([]Mark{{Key: "a", Mark: "maybe"}}); ok {
		t.Error("only unknown marks gave a decoration")
	}
	var many []Mark
	for i := range MaxMarks + 5 {
		many = append(many, Mark{Key: fmt.Sprint(i), Mark: MarkCorrect})
	}
	d, _ := Verdict(many)
	if n := len(d.Props["marks"].([]any)); n != MaxMarks {
		t.Errorf("%d entries, want %d", n, MaxMarks)
	}
}
