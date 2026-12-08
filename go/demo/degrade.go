package demo

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/server/fit"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// degrade rewrites p for a client that renders caps. The lens stays only
// when caps has it and every type on the page. Each other type outside caps
// becomes its fallback from spec/manifest: a block becomes entry@1,
// lane, group and part become section@1, and depends becomes related@1.
// A decoration outside caps, or one that no longer applies after the
// fallback, is dropped. Block ids never change, so a submit maps to the
// same ticket under any caps.
func degrade(p *halyard.Page, caps manifest.Caps) {
	if p.Lens != "" && !(caps.Has(p.Lens) && allIn(p, caps)) {
		p.Lens, p.Props = "", nil
	}
	for i := range p.Blocks {
		if b := &p.Blocks[i]; !caps.Has(b.Type) {
			*b = entryOf(b)
		}
	}
	for i := range p.Markup {
		if m := &p.Markup[i]; !caps.Has(m.Kind) {
			m.Kind, m.Props = vocab.TypeSection, nil
		}
	}
	for i := range p.Links {
		if l := &p.Links[i]; !caps.Has(l.Kind) {
			l.Label, l.Kind, l.Props = "depends", vocab.TypeRelated, nil
		}
	}
	for i := range p.Actions {
		if t := p.Actions[i].Scope.Target; t != nil && t.Selector != nil {
			t.Selector = degradeSelector(t.Selector, caps)
		}
	}
	fit.TrimDecor(p, vocab.Catalog, caps)
}

func allIn(p *halyard.Page, caps manifest.Caps) bool {
	for _, b := range p.Blocks {
		if !caps.Has(b.Type) {
			return false
		}
	}
	for _, m := range p.Markup {
		if !caps.Has(m.Kind) {
			return false
		}
	}
	for _, l := range p.Links {
		if !caps.Has(l.Kind) {
			return false
		}
	}
	return true
}

// entryOf gives b as entry@1 with a Key field first. The demo is in
// English, so the label is vocab.English.Key; a server in another language
// uses vocab.FallbacksWith instead.
func entryOf(b *halyard.Block) halyard.Block {
	bp := vocab.DecodeBlock(b)
	var fields []baseline.Field
	if bp.Key != "" {
		fields = append(fields, baseline.Field{Label: vocab.English.Key, Value: bp.Key})
	}
	fields = append(fields, bp.Fields...)
	return halyard.Block{ID: b.ID, Type: vocab.TypeEntry, Label: b.Label, Class: b.Class, V: b.V, Decor: b.Decor,
		Props: baseline.EntryV1{Text: bp.Text, Fields: fields}.Encode()}
}

func degradeSelector(sel map[string]string, caps manifest.Caps) map[string]string {
	out := map[string]string{}
	for k, v := range sel {
		switch {
		case k == "type" && !caps.Has(v):
			v = vocab.TypeEntry
		case k == "kind" && !caps.Has(v):
			v = vocab.TypeSection
		}
		out[k] = v
	}
	return out
}
