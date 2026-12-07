package vocab

import (
	"fmt"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
)

func TestChoiceColors(t *testing.T) {
	d, ok := ChoiceColors([]Choicecolor{
		{Value: "open", Color: ChoicecolorColorBlue},
		{Value: "open", Color: ChoicecolorColorRed},
		{Value: "done", Color: "chartreuse"},
	})
	if !ok || d.Name != TypeChoiceColorsV1 {
		t.Fatalf("got %v %v", d, ok)
	}
	v, problems, ok := DecodeChoiceColorsV1(d.Props)
	if !ok || len(problems) > 0 {
		t.Fatalf("decode: %v %v", problems, ok)
	}
	want := []Choicecolor{{Value: "open", Color: "blue"}, {Value: "done", Color: "gray"}}
	if fmt.Sprint(v.Colors) != fmt.Sprint(want) {
		t.Errorf("colors = %v, want %v", v.Colors, want)
	}
	// The decoration applies to an input block, and only there.
	caps, err := manifest.NewCaps(TypeChoiceColorsV1)
	if err != nil {
		t.Fatal(err)
	}
	if got := halyard.DecorFor(Catalog, caps, manifest.KindBlock, "halyard.input@1", []halyard.Decoration{d}); len(got) != 1 {
		t.Errorf("on input: %v", got)
	}
	if got := halyard.DecorFor(Catalog, caps, manifest.KindBlock, TypeCardV1, []halyard.Decoration{d}); len(got) != 0 {
		t.Errorf("on card: %v", got)
	}
}

func TestChoiceColorsLimits(t *testing.T) {
	if _, ok := ChoiceColors(nil); ok {
		t.Error("empty list gave a decoration")
	}
	var many []Choicecolor
	for i := range MaxChoiceColors + 5 {
		many = append(many, Choicecolor{Value: fmt.Sprint(i), Color: ChoicecolorColorGreen})
	}
	d, _ := ChoiceColors(many)
	if n := len(d.Props["colors"].([]any)); n != MaxChoiceColors {
		t.Errorf("%d entries, want %d", n, MaxChoiceColors)
	}
}
