package tuilens

import (
	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"testing"
)

func TestMarkContentMatchesExplicitReference(t *testing.T) {
	p := &halyard.Page{Blocks: []halyard.Block{{ID: "unrelated", Type: vocab.TypeMessageV1, Props: vocab.MessageV1{Text: "Hello", Mark: "passage"}.Encode()}}}
	if markContent(p, "passage") != "Hello" || markContent(p, "unrelated") != "" {
		t.Fatal("expected only the referenced message")
	}
}

func TestDraftPresentation(t *testing.T) {
	visible := conditionExpr{Op: ">", Args: []conditionExpr{{Op: "field", Text: "value"}, {Op: "number", Text: "2"}}}
	props := halyard.Props{"halyard-components.conditions": map[string]any{
		"prefix": "p:", "kinds": map[string]string{"value": "decimal"},
		"rules": []any{map[string]any{"name": "note", "confirm": "clear", "visible": visible, "always": true}},
	}}
	draft := map[string]any{"p:value": "3"}
	state := draftPresentation(props, draft)
	if !state["note"].Required || !state["clear"].Hidden {
		t.Fatal(state)
	}
	draft["p:value"] = "1"
	state = draftPresentation(props, draft)
	if !state["note"].Hidden || !state["clear"].Required {
		t.Fatal(state)
	}
	draft["p:value"] = "-"
	if len(draftPresentation(props, draft)) != 0 {
		t.Fatal("incomplete number should not hide fields")
	}
}

func TestRecurrenceControl(t *testing.T) {
	for _, s := range []string{"FREQ=DAILY;COUNT=4", "FREQ=WEEKLY;BYDAY=2MO", "DTSTART:20260230T000000Z\nFREQ=DAILY", "FREQ=WEEKLY;FREQ=MONTHLY"} {
		if recurrenceEditor("x-rrule", s) != nil {
			t.Errorf("must keep raw value %s", s)
		}
	}
	const rule = "DTSTART:20261221T000000Z\nFREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE"
	editor := recurrenceEditor("x-rrule", rule)
	if editor == nil || len(editor.Fields) != 6 {
		t.Fatal("missing controls")
	}
	values := map[string]any{}
	for _, f := range editor.Fields {
		values[f.Props.Name] = f.Props.Value
		if f.Props.Input == "multichoice" {
			var days []any
			for _, d := range f.Props.Values {
				days = append(days, d)
			}
			values[f.Props.Name] = days
		}
	}
	if got, err := editor.Encode(values); err != nil || got != rule {
		t.Fatal(got, err)
	}
}
