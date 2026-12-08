package vocab

import (
	"slices"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/session"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
)

// OptimisticSpan is the optimistic kind this vocabulary adds for drag
// actions (vocabulary section 4).
const OptimisticSpan = "span"

// OptimisticSpanChange returns the page with the span prop of the subject
// bar moved to values.start and values.end. ok is false when the change does
// not apply.
func OptimisticSpanChange(p *halyard.Page, s *halyard.Submit) (out *halyard.Page, ok bool) {
	i := slices.IndexFunc(p.Blocks, func(b halyard.Block) bool { return b.ID == s.Subject })
	if i < 0 {
		return nil, false
	}
	bp := DecodeBlock(&p.Blocks[i])
	if bp.Span == nil {
		return nil, false
	}
	span := *bp.Span
	changed := false
	if v, isStr := s.Values["start"].(string); isStr {
		span.Start, changed = v, true
	}
	if v, isStr := s.Values["end"].(string); isStr {
		span.End, changed = v, true
	}
	if !changed {
		return nil, false
	}
	if _, err := span.Period(); err != nil {
		return nil, false
	}
	out = page.Clone(p)
	props := halyard.Props{}
	for k, v := range out.Blocks[i].Props {
		props[k] = v
	}
	props["span"] = span.Encode()
	out.Blocks[i].Props = props
	return out, true
}

// Optimistic returns the page with the optimistic change of submit s: a core
// kind (session.Optimistic, with this vocabulary's prop types) or a kind of
// this vocabulary.
func Optimistic(p *halyard.Page, s *halyard.Submit) (*halyard.Page, bool) {
	if out, ok := session.Optimistic(p, s, Catalog.PropTypes); ok {
		return out, true
	}
	i := slices.IndexFunc(p.Actions, func(a halyard.Action) bool { return a.ID == s.Action })
	if i < 0 || p.Actions[i].Optimistic != OptimisticSpan {
		return nil, false
	}
	return OptimisticSpanChange(p, s)
}

// Display is session.Display with this vocabulary's prop types and
// optimistic kinds: the confirmed page with each pending change that
// applies, in order.
func Display(confirmed *halyard.Page, pending []halyard.Submit) *halyard.Page {
	cur := confirmed
	for i := range pending {
		if np, ok := Optimistic(cur, &pending[i]); ok {
			cur = np
		}
	}
	return page.Clone(cur)
}
