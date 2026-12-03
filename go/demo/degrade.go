package demo

import (
	"slices"

	halyard "github.com/sourcehaven-bv/halyard/go"
	"github.com/sourcehaven-bv/halyard/go/baseline"
	"github.com/sourcehaven-bv/halyard/go/manifest"

	"github.com/sourcehaven-bv/halyard-components/go/vocab"
)

// degrade rewrites p for a client that renders caps. The lens stays only
// when caps has it and every type on the page. Each other type outside caps
// becomes its fallback from spec/manifest.json: a block becomes entry@1,
// lane, group and part become section@1, depends becomes related@1, and
// highlight is left out. Block ids never change, so a submit maps to the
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
	p.Markup = degradeMarkup(p.Markup, caps)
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

func entryOf(b *halyard.Block) halyard.Block {
	bp := vocab.DecodeBlock(b)
	var fields []baseline.Field
	if bp.Key != "" {
		fields = append(fields, baseline.Field{Label: "Key", Value: bp.Key})
	}
	fields = append(fields, bp.Fields...)
	return halyard.Block{ID: b.ID, Type: vocab.TypeEntry, Label: b.Label, Class: b.Class, V: b.V,
		Props: baseline.EntryV1{Text: bp.Text, Fields: fields}.Encode()}
}

func degradeMarkup(ms []halyard.Markup, caps manifest.Caps) []halyard.Markup {
	parent := map[string]string{}
	out := ms[:0:0]
	for _, m := range ms {
		if caps.Has(m.Kind) {
			out = append(out, m)
			continue
		}
		if manifest.SameType(m.Kind, vocab.TypeHighlightV1) {
			parent[m.ID] = m.Parent
			continue
		}
		m.Kind, m.Props = vocab.TypeSection, nil
		out = append(out, m)
	}
	for i := range out {
		for {
			p, gone := parent[out[i].Parent]
			if !gone {
				break
			}
			out[i].Parent = p
		}
	}
	return slices.Clip(out)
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
