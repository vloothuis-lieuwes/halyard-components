package vocab

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
)

// MaxEditChoices is the most choices an inline edit keeps (vocabulary 13).
const MaxEditChoices = 200

// ActionEdit returns the inline edit of field action a, from
// Action.props.edit (vocabulary 5.2). A missing input reads as text, and
// choices past MaxEditChoices are dropped. It fails, and the client draws
// the plain field action, when a is not a field action of kind submit,
// props.edit is not an object, the input is unknown, a choice has no
// choices, or a has a confirm question.
func ActionEdit(a *halyard.Action) (Edit, bool) {
	if a == nil || a.Kind != halyard.KindSubmit || a.Scope.Level != halyard.LevelField || a.Confirm != "" {
		return Edit{}, false
	}
	raw, ok := a.Props["edit"].(map[string]any)
	if !ok {
		return Edit{}, false
	}
	e := EditFromValue(raw)
	if in, has := raw["input"]; !has {
		e.Input = EditInputText
	} else if s, ok := in.(string); !ok || !knownEditInput(s) {
		return Edit{}, false
	}
	if len(e.Choices) > MaxEditChoices {
		e.Choices = e.Choices[:MaxEditChoices]
	}
	if e.Input == EditInputChoice && len(e.Choices) == 0 {
		return Edit{}, false
	}
	return e, true
}

func knownEditInput(s string) bool {
	switch s {
	case EditInputText, EditInputNumber, EditInputDate, EditInputChoice, EditInputBoolean:
		return true
	}
	return false
}

// EditStart returns the value an inline edit starts from for field f
// (vocabulary 5.2): the field's raw value, else its display value. For a
// choice or boolean it is the value of the first choice whose value
// equals raw (with its kind), else whose label equals the field value, else whose value
// equals it.
func EditStart(e Edit, f baseline.Field) string {
	// A raw value counts only with its kind (core 17).
	raw := ""
	if f.Kind != "" {
		raw = f.Raw
	}
	v := f.Value
	if raw != "" {
		v = raw
	}
	if e.Input != EditInputChoice && e.Input != EditInputBoolean {
		return v
	}
	for _, match := range []func(baseline.Choice) bool{
		func(c baseline.Choice) bool { return raw != "" && c.Value == raw },
		func(c baseline.Choice) bool { return c.Label == f.Value },
		func(c baseline.Choice) bool { return c.Value == f.Value },
	} {
		for _, c := range e.Choices {
			if match(c) {
				return c.Value
			}
		}
	}
	return v
}
