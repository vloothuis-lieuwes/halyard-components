package vocab

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
)

// LaneForms are the page forms a board draws in its lanes (vocabulary 5.1).
type LaneForms struct {
	// ByLane holds the id of each lane's quick add form, by lane id.
	ByLane map[string]string
	// AddColumn is the id of the add-column form, or "".
	AddColumn string
}

// IDs returns the ids of every lane form.
func (lf LaneForms) IDs() []string {
	var out []string
	if lf.AddColumn != "" {
		out = append(out, lf.AddColumn)
	}
	for _, id := range lf.ByLane {
		out = append(out, id)
	}
	return out
}

// BoardLaneForms returns the lane forms of the page r resolves: each quick
// add (a root form with one text input whose submit form action has
// `props.lane` naming a lane on the page) and the add-column form
// (`props.lane` the empty string). The first form for a lane, and the
// first add-column form, count. lane is compared as an exact id only, as
// the web and Swift boards do.
func BoardLaneForms(r *halyard.Resolver) LaneForms {
	out := LaneForms{ByLane: map[string]string{}}
	lanes := map[string]bool{}
	var walk func(n *halyard.Node)
	walk = func(n *halyard.Node) {
		for _, c := range n.Children {
			if c.Markup != nil {
				if c.Markup.Kind == TypeLaneV1 {
					lanes[c.Markup.ID] = true
				}
				walk(c)
			}
		}
	}
	walk(r.Root())
	for _, c := range r.Root().Children {
		if c.Markup == nil || c.Markup.Kind != baseline.TypeFormV1 {
			continue
		}
		id := c.Markup.ID
		ins := r.FormInputs(id)
		if len(ins) != 1 {
			continue
		}
		p, _, ok := baseline.DecodeInputV1(ins[0].Props)
		if !ok || (p.Input != "" && p.Input != "text") {
			continue
		}
		var lane any
		found := false
		for _, a := range r.MarkupActions(id) {
			if a.Kind == halyard.KindSubmit && r.IsFormAction(a, id) {
				lane, found = a.Props["lane"], true
				break
			}
		}
		l, isStr := lane.(string)
		if !found || !isStr {
			continue
		}
		switch {
		case l == "":
			if out.AddColumn == "" {
				out.AddColumn = id
			}
		case lanes[l]:
			if _, dup := out.ByLane[l]; !dup {
				out.ByLane[l] = id
			}
		}
	}
	return out
}
