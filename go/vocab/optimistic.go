package vocab

import (
	"slices"

	halyard "github.com/sourcehaven-bv/halyard/go"
)

// OptimisticSpan is the optimistic kind this vocabulary adds for drag
// actions (section 3, drag facet).
const OptimisticSpan = "span"

// OptimisticSpanChange returns the page with the subject's span facet
// moved to values.start and values.end. ok is false when the change does
// not apply (section 3).
func OptimisticSpanChange(p *halyard.Page, s *halyard.Submit) (out *halyard.Page, ok bool) {
	i := slices.IndexFunc(p.Blocks, func(b halyard.Block) bool { return b.ID == s.Subject })
	if i < 0 {
		return nil, false
	}
	var span map[string]any
	if raw, has := p.Blocks[i].Facets[FacetSpan]; !has || !decode(raw, &span) || span == nil {
		return nil, false
	}
	changed := false
	for _, k := range []string{"start", "end"} {
		if v, isStr := s.Values[k].(string); isStr {
			span[k], changed = v, true
		}
	}
	if !changed {
		return nil, false
	}
	if _, valid := ParseSpan(span); !valid {
		return nil, false
	}
	out = halyard.Clone(p)
	out.Blocks[i].Facets[FacetSpan] = span
	return out, true
}

// Optimistic returns the page with the optimistic change of submit s: a core
// kind (halyard.Optimistic) or a kind of this vocabulary.
func Optimistic(p *halyard.Page, s *halyard.Submit) (*halyard.Page, bool) {
	if out, ok := halyard.Optimistic(p, s); ok {
		return out, true
	}
	i := slices.IndexFunc(p.Actions, func(a halyard.Action) bool { return a.ID == s.Action })
	if i < 0 || p.Actions[i].Optimistic != OptimisticSpan {
		return nil, false
	}
	return OptimisticSpanChange(p, s)
}

// Display is halyard.Display with this vocabulary's optimistic kinds: the
// confirmed page with each pending change that applies, in order.
func Display(confirmed *halyard.Page, pending []halyard.Submit) *halyard.Page {
	cur := confirmed
	for i := range pending {
		if np, ok := Optimistic(cur, &pending[i]); ok {
			cur = np
		}
	}
	return halyard.Clone(cur)
}
