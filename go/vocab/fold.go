package vocab

import (
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
)

// Fold is how the item lens draws a part (vocabulary 2, `collapsed`).
type Fold struct {
	// Foldable is set when the part has a twisty.
	Foldable bool
	// Collapsed is the part's `collapsed` prop: closed until the user opens it.
	Collapsed bool
}

// PartFolds returns the fold of each of nodes, the children of one node. A
// labelled group@1 whose subtree holds no input block can fold. It has a
// twisty when it, or another part among nodes that can fold, has
// `collapsed` set. A part that holds an input never folds and its
// `collapsed` is ignored, because core 6.5 lets no prop hide an input whose
// value is sent. A part without a label is layout (core 4.6).
func PartFolds(nodes []*page.Node) []Fold {
	out := make([]Fold, len(nodes))
	can := make([]bool, len(nodes))
	someClosed := false
	for i, n := range nodes {
		if n == nil || n.Markup == nil || n.Markup.Kind != TypeGroupV1 || n.Markup.Label == "" || holdsInput(n) {
			continue
		}
		p, _, _ := DecodeGroupV1(map[string]any(n.Markup.Props))
		can[i], out[i].Collapsed = true, p.Collapsed
		someClosed = someClosed || p.Collapsed
	}
	for i := range nodes {
		out[i].Foldable = can[i] && someClosed
	}
	return out
}

func holdsInput(n *page.Node) bool {
	if n.Block != nil && n.Block.Type == baseline.TypeInputV1 {
		return true
	}
	for _, c := range n.Children {
		if holdsInput(c) {
			return true
		}
	}
	return false
}
