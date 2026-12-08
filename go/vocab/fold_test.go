package vocab_test

import (
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func TestPartFolds(t *testing.T) {
	part := func(label string, props halyard.Props, kids ...*page.Node) *page.Node {
		return &page.Node{Markup: &halyard.Markup{ID: "p", Kind: vocab.TypeGroupV1, Label: label, Props: props}, Children: kids}
	}
	block := func(typ string) *page.Node { return &page.Node{Block: &halyard.Block{ID: "b", Type: typ}} }
	form := func(kids ...*page.Node) *page.Node {
		return &page.Node{Markup: &halyard.Markup{ID: "f", Kind: "halyard.form@1", Label: "F"}, Children: kids}
	}
	closed := halyard.Props{"collapsed": true}
	row := block(vocab.TypeRecordV1)
	input := block("halyard.input@1")
	open, shut := vocab.Fold{Foldable: true}, vocab.Fold{Foldable: true, Collapsed: true}
	none := vocab.Fold{}
	cases := []struct {
		name  string
		nodes []*page.Node
		want  []vocab.Fold
	}{
		{"no part closed: no twisty", []*page.Node{part("A", nil, row), part("B", nil, row)}, []vocab.Fold{none, none}},
		{"a closed sibling gives every part a twisty", []*page.Node{part("A", nil, row), part("B", closed, row), row}, []vocab.Fold{open, shut, none}},
		{"closed empty part", []*page.Node{part("A", closed)}, []vocab.Fold{shut}},
		{"input child never folds", []*page.Node{part("A", closed, input), part("B", nil, row)}, []vocab.Fold{none, none}},
		{"input in a form in a child part", []*page.Node{part("A", closed, part("C", nil, form(row, input))), part("B", closed)}, []vocab.Fold{none, shut}},
		{"bad prop reads as open", []*page.Node{part("A", halyard.Props{"collapsed": "yes"})}, []vocab.Fold{none}},
		{"no label is layout", []*page.Node{part("", closed, row), part("B", nil, row)}, []vocab.Fold{none, none}},
		{"other kinds", []*page.Node{{Markup: &halyard.Markup{ID: "s", Kind: vocab.TypeSection, Label: "S", Props: closed}}, {Markup: &halyard.Markup{ID: "l", Kind: vocab.TypeTabV1, Label: "L", Props: closed}}, nil}, []vocab.Fold{none, none, none}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := vocab.PartFolds(tc.nodes)
			for i := range tc.want {
				if got[i] != tc.want[i] {
					t.Errorf("node %d: %+v, want %+v", i, got[i], tc.want[i])
				}
			}
		})
	}
}

func TestDecodeMarkupGroupCount(t *testing.T) {
	m := halyard.Markup{ID: "p", Kind: vocab.TypeGroupV1, Props: halyard.Props{"count": 7, "collapsed": true}}
	if got := vocab.DecodeMarkup(&m); !got.Known || got.Count != 7 {
		t.Errorf("got %+v", got)
	}
	m.Props = nil
	if got := vocab.DecodeMarkup(&m); got.Count != -1 || got.Tone != vocab.ToneNeutral {
		t.Errorf("default count = %d, tone %q", got.Count, got.Tone)
	}
	m.Decor = []halyard.Decoration{{Name: vocab.TypeToneV1, Props: halyard.Props{"tone": "danger"}}}
	m.Props = halyard.Props{"tone": "info"}
	if got := vocab.DecodeMarkup(&m); got.Tone != vocab.ToneDanger {
		t.Errorf("tone = %q, want danger from tone@1", got.Tone)
	}
}
