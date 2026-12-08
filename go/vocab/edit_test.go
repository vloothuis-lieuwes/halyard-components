package vocab_test

import (
	"strings"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func editAction(edit any) *halyard.Action {
	return &halyard.Action{ID: "e", Kind: halyard.KindSubmit, Label: "Set", Scope: halyard.Scope{Level: halyard.LevelField, Field: "qty"}, Props: halyard.Props{"edit": edit}}
}

func TestActionEdit(t *testing.T) {
	e, ok := vocab.ActionEdit(editAction(map[string]any{}))
	if !ok || e.Input != vocab.EditInputText {
		t.Fatalf("missing input reads as text: %+v %v", e, ok)
	}
	e, ok = vocab.ActionEdit(editAction(map[string]any{"input": "number", "min": "0", "max": "24", "step": "0.5"}))
	if !ok || e.Input != vocab.EditInputNumber || e.Min != "0" || e.Max != "24" || e.Step != "0.5" {
		t.Fatalf("number: %+v %v", e, ok)
	}
	many := make([]any, 250)
	for i := range many {
		many[i] = map[string]any{"value": "v", "label": "L"}
	}
	if e, ok = vocab.ActionEdit(editAction(map[string]any{"input": "choice", "choices": many})); !ok || len(e.Choices) != vocab.MaxEditChoices {
		t.Fatalf("choices are capped: %d %v", len(e.Choices), ok)
	}
	bad := map[string]*halyard.Action{
		"no edit":       {Kind: halyard.KindSubmit, Scope: halyard.Scope{Level: halyard.LevelField}},
		"not an object": editAction("number"),
		"unknown input": editAction(map[string]any{"input": "relation"}),
		"input type":    editAction(map[string]any{"input": 3}),
		"no choices":    editAction(map[string]any{"input": "choice"}),
	}
	open := editAction(map[string]any{})
	open.Kind = halyard.KindOpen
	bad["open"] = open
	block := editAction(map[string]any{})
	block.Scope.Level = halyard.LevelBlock
	bad["block level"] = block
	confirm := editAction(map[string]any{})
	confirm.Confirm = "Sure?"
	bad["confirm"] = confirm
	for name, a := range bad {
		if _, ok := vocab.ActionEdit(a); ok {
			t.Errorf("%s: offered", name)
		}
	}
}

func TestEditStart(t *testing.T) {
	text := vocab.Edit{Input: vocab.EditInputNumber}
	if v := vocab.EditStart(text, baseline.Field{Value: "€ 1,500.00", Kind: "money", Raw: "1500.00"}); v != "1500.00" {
		t.Errorf("raw first: %q", v)
	}
	if v := vocab.EditStart(text, baseline.Field{Value: "3"}); v != "3" {
		t.Errorf("value: %q", v)
	}
	unit := vocab.Edit{Input: vocab.EditInputChoice, Choices: []baseline.Choice{{Value: "h", Label: "hours"}, {Value: "d", Label: "days"}}}
	if v := vocab.EditStart(unit, baseline.Field{Value: "days"}); v != "d" {
		t.Errorf("by label: %q", v)
	}
	if v := vocab.EditStart(unit, baseline.Field{Value: "h"}); v != "h" {
		t.Errorf("by value after an optimistic set: %q", v)
	}
	if v := vocab.EditStart(unit, baseline.Field{Value: "weeks"}); v != "weeks" {
		t.Errorf("no match keeps the value: %q", v)
	}
	yes := vocab.Edit{Input: vocab.EditInputBoolean, Choices: []baseline.Choice{{Value: "true", Label: "Yes"}, {Value: "false", Label: "No"}}}
	if v := vocab.EditStart(yes, baseline.Field{Value: "Yes", Raw: "false"}); v != "true" {
		t.Errorf("boolean label: %q", v)
	}
	if v := vocab.EditStart(vocab.Edit{Input: vocab.EditInputText}, baseline.Field{Value: strings.Repeat("x", 3)}); v != "xxx" {
		t.Errorf("text: %q", v)
	}
}

func TestNumberProblem(t *testing.T) {
	e := vocab.Edit{Input: vocab.EditInputNumber, Min: "0", Max: "24", Step: "0.25"}
	for v, want := range map[string]string{
		"": "", "7.5": "", "0": "", "24": "", "x": "Enter a number.", "Inf": "Enter a number.", "NaN": "Enter a number.",
		"-1": "At least 0.", "25": "At most 24.", "7.3": "Use steps of 0.25.",
	} {
		if got := vocab.NumberProblem(e, v); got != want {
			t.Errorf("%q: %q, want %q", v, got, want)
		}
	}
	if vocab.NumberProblem(vocab.Edit{Input: vocab.EditInputNumber, Min: "x"}, "-5") != "" {
		t.Error("a hint that is not a number passes")
	}
	if vocab.NumberProblem(vocab.Edit{Input: vocab.EditInputText}, "x") != "" {
		t.Error("only numbers are checked")
	}
}
