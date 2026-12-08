package vocab

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// MaxChoiceColors is the most entries a server sends in one
// choice-colors@1 (vocabulary 13).
const MaxChoiceColors = 200

// ChoiceColors returns the decoration choice-colors@1 (vocabulary 8.1)
// that gives each choice value in colors its swatch (vocabulary 2.1), for
// the decor of a choice input. It keeps the first entry for a value and
// the first MaxChoiceColors entries, and drops an entry without a swatch.
// ok is false when colors is empty, so the input gets no decoration.
// Send it only when the client's caps include TypeChoiceColorsV1 (core
// 20.2).
func ChoiceColors(colors []Choicecolor) (d halyard.Decoration, ok bool) {
	seen := map[string]bool{}
	var list []Choicecolor
	for _, c := range colors {
		if seen[c.Value] {
			continue
		}
		if c.Color == nil {
			continue
		}
		seen[c.Value] = true
		list = append(list, c)
		if len(list) == MaxChoiceColors {
			break
		}
	}
	if len(list) == 0 {
		return halyard.Decoration{}, false
	}
	return halyard.Decoration{Name: TypeChoiceColorsV1, Props: ChoiceColorsV1{Colors: list}.Encode()}, true
}
