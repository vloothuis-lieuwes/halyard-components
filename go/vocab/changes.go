package vocab

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// Limits of changes@1 (vocabulary 13).
const (
	MaxChangeRows  = 100
	MaxChangeLabel = 200
	MaxChangeValue = 2000
)

// ChangesInput returns the multichoice input that goes right after a
// changes@1 block (vocabulary 11.13): one choice per row with a key, named
// name and labelled label, with every row chosen. The block's Input must
// be name.
func ChangesInput(name, label string, rows []Change) halyard.Block {
	choices := make([]any, 0, len(rows))
	values := make([]any, 0, len(rows))
	seen := map[string]bool{}
	for _, r := range rows {
		if r.Key == "" || seen[r.Key] {
			continue
		}
		seen[r.Key] = true
		choices = append(choices, map[string]any{"value": r.Key, "label": r.Label})
		values = append(values, r.Key)
	}
	return halyard.Block{ID: "in:" + name, Type: "halyard.input@1", Label: label, Props: halyard.Props{
		"name": name, "input": "multichoice", "values": values, "choices": choices,
	}}
}
