package vocab

import (
	"fmt"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
)

func TestLooks(t *testing.T) {
	d, ok := Looks([]Look{
		{Key: "open", Color: &Swatch{Slot: 1, Of: 2}},
		{Key: "open", Color: &Swatch{Slot: 2, Of: 2}},
		{Key: "skip"},
		{Key: "done", Color: &Swatch{Slot: 2, Of: 2}},
	})
	if !ok || d.Name != TypeLooksV1 {
		t.Fatalf("got %v %v", d, ok)
	}
	v, problems, ok := DecodeLooksV1(d.Props)
	if !ok || len(problems) > 0 {
		t.Fatalf("decode: %v %v", problems, ok)
	}
	if len(v.Looks) != 2 || v.Looks[0].Key != "open" || v.Looks[0].Color.Slot != 1 || v.Looks[1].Key != "done" || v.Looks[1].Color.Slot != 2 {
		t.Errorf("looks = %+v", v.Looks)
	}
	// The decoration applies to an input and a record, and nowhere else.
	caps, err := manifest.NewCaps(TypeLooksV1)
	if err != nil {
		t.Fatal(err)
	}
	if got := page.DecorFor(Catalog, caps, manifest.KindBlock, "halyard.input@1", []halyard.Decoration{d}); len(got) != 1 {
		t.Errorf("on input: %v", got)
	}
	if got := page.DecorFor(Catalog, caps, manifest.KindBlock, TypeRecordV1, []halyard.Decoration{d}); len(got) != 1 {
		t.Errorf("on record: %v", got)
	}
	if got := page.DecorFor(Catalog, caps, manifest.KindBlock, TypeMetricV1, []halyard.Decoration{d}); len(got) != 0 {
		t.Errorf("on metric: %v", got)
	}
}

// An entry with only an icon stays, for the label of a record's field
// (vocabulary 8).
func TestLooksIcon(t *testing.T) {
	d, ok := Looks([]Look{{Key: "reviewer", Icon: "user"}, {Key: "due"}})
	if !ok {
		t.Fatal("no decoration")
	}
	v, problems, ok := DecodeLooksV1(d.Props)
	if !ok || len(problems) > 0 || len(v.Looks) != 1 || v.Looks[0].Key != "reviewer" || v.Looks[0].Icon != "user" {
		t.Errorf("looks = %+v %v %v", v.Looks, problems, ok)
	}
}

// implied@1 applies to a form, a section and a group (vocabulary 8.4).
func TestImplied(t *testing.T) {
	caps, err := manifest.NewCaps(TypeImpliedV1)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		kind manifest.Kind
		typ  string
		want int
	}{
		{manifest.KindMarkup, "halyard.form@1", 1},
		{manifest.KindMarkup, "halyard.section@1", 1},
		{manifest.KindMarkup, TypeGroupV1, 1},
		{manifest.KindMarkup, TypeTabV1, 0},
		{manifest.KindMarkup, TypeAsideV1, 0},
		{manifest.KindBlock, "halyard.input@1", 0},
		{manifest.KindBlock, TypeRecordV1, 0},
	} {
		if got := page.DecorFor(Catalog, caps, c.kind, c.typ, []halyard.Decoration{Implied()}); len(got) != c.want {
			t.Errorf("on %s: %v, want %d", c.typ, got, c.want)
		}
	}
}

func TestLooksLimits(t *testing.T) {
	if _, ok := Looks(nil); ok {
		t.Error("empty list gave a decoration")
	}
	var many []Look
	for i := range MaxLooks + 5 {
		many = append(many, Look{Key: fmt.Sprint(i), Color: &Swatch{Slot: 1, Of: 1}})
	}
	d, _ := Looks(many)
	if n := len(d.Props["looks"].([]any)); n != MaxLooks {
		t.Errorf("%d entries, want %d", n, MaxLooks)
	}
}
