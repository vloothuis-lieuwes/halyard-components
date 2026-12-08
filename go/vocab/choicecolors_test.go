package vocab

import (
	"fmt"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
)

func TestChoiceColors(t *testing.T) {
	d, ok := ChoiceColors([]Choicecolor{
		{Value: "open", Color: &Swatch{Slot: 1, Of: 2}},
		{Value: "open", Color: &Swatch{Slot: 2, Of: 2}},
		{Value: "skip"},
		{Value: "done", Color: &Swatch{Slot: 2, Of: 2}},
	})
	if !ok || d.Name != TypeChoiceColorsV1 {
		t.Fatalf("got %v %v", d, ok)
	}
	v, problems, ok := DecodeChoiceColorsV1(d.Props)
	if !ok || len(problems) > 0 {
		t.Fatalf("decode: %v %v", problems, ok)
	}
	if len(v.Colors) != 2 || v.Colors[0].Value != "open" || v.Colors[0].Color.Slot != 1 || v.Colors[1].Value != "done" || v.Colors[1].Color.Slot != 2 {
		t.Errorf("colors = %+v", v.Colors)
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
		many = append(many, Choicecolor{Value: fmt.Sprint(i), Color: &Swatch{Slot: 1, Of: 1}})
	}
	d, _ := ChoiceColors(many)
	if n := len(d.Props["colors"].([]any)); n != MaxChoiceColors {
		t.Errorf("%d entries, want %d", n, MaxChoiceColors)
	}
}
