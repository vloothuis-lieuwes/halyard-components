package tuilens

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
)

// toolbarInputs are the input kinds of a toolbar form (vocabulary 5.1).
var toolbarInputs = map[string]bool{
	"text": true, "choice": true, action.InputMultichoice: true,
	"date": true, "number": true, action.InputBoolean: true,
}

// toolbarForm returns the id of the toolbar form of page p, or "": its
// first query form, when every input of it is a toolbar kind and it is
// not the period controls (vocabulary 5.1). The core client draws that
// form as the filter line, which `/` opens, so a table, board or timeline
// claims it and the page keeps its lens.
func toolbarForm(p *halyard.Page) string {
	res, err := action.NewResolver(p)
	if err != nil {
		return ""
	}
	for i := range p.Markup {
		id := p.Markup[i].ID
		query := false
		for _, a := range res.MarkupActions(id) {
			if res.IsFormAction(a, id) && res.IsQueryForm(a, id) {
				query = true
				break
			}
		}
		if !query {
			continue
		}
		names := map[string]bool{}
		for _, b := range res.FormInputs(id) {
			in, _, _ := baseline.DecodeInputV1(b.Props)
			if !toolbarInputs[in.Input] {
				return ""
			}
			names[in.Name] = true
		}
		if names["view"] && names["anchor"] {
			return ""
		}
		return id
	}
	return ""
}
