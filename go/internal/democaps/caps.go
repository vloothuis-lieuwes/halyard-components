// Package democaps holds the demo terminal registry independently of Bubble Tea.
package democaps

import (
	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
)

// drawn lists the types of the vocabulary this client draws. The baseline
// is always drawn. Of the decorations it claims surface@1 only, which it
// draws as a rule. shade@1 is left out: the terminal has no
// way to tint a region, so the server does not send it.
var drawn = []string{
	vocab.TypeBoardV1, vocab.TypeTimelineV1, vocab.TypeTableV1, vocab.TypeItemV1,
	vocab.TypeRecordV1, vocab.TypeTextV1,
	vocab.TypeGroupV1,
	vocab.TypeDependsV1,
	vocab.TypeSurfaceV1,
}

// Caps returns the caps of this client: the types in its registry.
func Caps() manifest.Caps {
	c, err := manifest.NewCaps(drawn...)
	if err != nil {
		panic(err)
	}
	return c
}
