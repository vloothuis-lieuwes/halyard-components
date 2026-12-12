package tui

import (
	"github.com/charmbracelet/lipgloss"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// drawn lists the types of the vocabulary this client draws. The baseline
// is always drawn. Of the decorations it claims surface@1 only, which it
// draws as a rule (see surfaceOf). shade@1 is left out: the terminal has no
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

var caps = Caps()

// draws reports whether this client draws the type name.
func draws(name string) bool { return caps.Has(name) }

// props decodes the props of b. Known is false for a type this client does
// not draw.
func props(b *halyard.Block) vocab.BlockProps {
	bp := vocab.DecodeBlock(b)
	if !draws(b.Type) {
		bp.Known = false
	}
	return bp
}

var stUnsupported = lipgloss.NewStyle().Faint(true).Italic(true)

// blockLabel is the label of b, marked when this client cannot draw it.
// A block without a label has none; its id is never shown (core 3).
func blockLabel(b *halyard.Block) string {
	if !props(b).Known {
		return b.Label + stUnsupported.Render(" (unsupported "+b.Type+")")
	}
	return b.Label
}

// inputLabel is the label of input block b, or the neutral word "Field"
// without one; never its id (core 3).
func inputLabel(b *halyard.Block) string {
	if b.Label != "" {
		return b.Label
	}
	return "Field"
}

// markupLabel is the label of mk, marked when this client cannot draw it.
func markupLabel(mk *halyard.Markup) string {
	if !vocab.DecodeMarkup(mk).Known || !draws(mk.Kind) {
		return mk.Name() + stUnsupported.Render(" (unsupported "+mk.Kind+")")
	}
	return mk.Name()
}
