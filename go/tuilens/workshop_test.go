package tuilens

import (
	"strings"
	"testing"

	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func TestWorkshopPlacement(t *testing.T) {
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "session"
	p.Blocks = []halyard.Block{{ID: "notes", Class: "sortable", Label: "Notes", Type: vocab.TypeClustersV1, Props: halyard.Props{
		"items":  []any{map[string]any{"id": "a", "label": "A shorter review"}},
		"groups": []any{map[string]any{"id": "team", "label": "Team"}},
		"move":   "place",
	}}}
	p.Classes = map[string]halyard.Class{"sortable": {Actions: []string{"place"}}}
	p.Actions = []halyard.Action{{ID: "place", Label: "Move", Kind: halyard.KindSubmit, Scope: halyard.Scope{Level: halyard.LevelBlock}}}
	h := newHarness(t, p)
	h.v.Select("notes")
	if ok, _ := h.v.Key("x"); !ok || len(h.choices) != 1 || h.choices[0].Label != "A shorter review" {
		t.Fatalf("items: %v", h.choices)
	}
	h.choices[0].Run()
	if len(h.choices) != 1 || h.choices[0].Label != "Team" {
		t.Fatalf("destinations: %v", h.choices)
	}
	h.choices[0].Run()
	if len(h.submitted) != 1 || h.submitted[0] != `place notes {"destination":"team","item":"a"}` {
		t.Fatalf("submission: %v", h.submitted)
	}
	p.Actions = nil
	h = newHarness(t, p)
	h.v.Select("notes")
	if ok, _ := h.v.Key("x"); ok {
		t.Fatal("read-only board offered a move")
	}
}

func TestWorkshopViews(t *testing.T) {
	p := lensPage(vocab.TypeItemV1)
	p.Subject = "session"
	p.Blocks = []halyard.Block{
		{ID: "nav", Type: vocab.TypeStepsV1, Props: halyard.Props{"phases": []any{map[string]any{"label": "Prepare", "path": "/prepare"}}, "steps": []any{map[string]any{"label": "Discuss"}}}},
		{ID: "graph", Type: vocab.TypeDiagramV1, Props: halyard.Props{"nodes": []any{map[string]any{"id": "a", "label": "Draft"}, map[string]any{"id": "b", "label": "Review"}}, "edges": []any{map[string]any{"from": "a", "to": "b"}}}},
		{ID: "matrix", Type: vocab.TypeMatrixV1, Props: halyard.Props{"columns": []any{"Low"}, "rows": []any{"High"}, "cells": []any{map[string]any{"id": "a", "label": "Quick win"}}, "items": []any{map[string]any{"id": "n", "label": "Checklist", "destination": "a", "votes": []any{"a"}}}, "total": 3}},
	}
	h := newHarness(t, p)
	out := ansi.Strip(h.view(100, 30))
	for _, want := range []string{"Prepare", "Discuss", "Draft → Review", "Checklist → Quick win  (1/3)"} {
		if !strings.Contains(out, want) {
			t.Fatalf("missing %s in %s", want, out)
		}
	}
	h.v.Select("nav")
	if ok, _ := h.v.Key("o"); !ok || len(h.choices) != 1 {
		t.Fatal("missing phase navigation")
	}
}

func TestQRWidth(t *testing.T) {
	it := tui.Item[vocab.QrV1]{Block: &halyard.Block{Label: "Join"}, Props: vocab.QrV1{Value: "https://example.org"}, Width: 60}
	if !strings.Contains(viewQR(it), "█") {
		t.Fatal("missing symbol")
	}
	it.Width = 20
	if out := viewQR(it); out != "Join\nhttps://example.org" {
		t.Fatal(out)
	}
}

func TestPhaseStepsLines(t *testing.T) {
	ph := func(label, state, path string) vocab.Step { return vocab.Step{Label: label, State: state, Path: path} }
	p := vocab.StepsV1{
		Phases: []vocab.Step{ph("Plan", vocab.StepStateDone, ""), ph("Meet", vocab.StepStateCurrent, ""), ph("Act", vocab.StepStateTodo, "/act")},
		Steps:  []vocab.Step{ph("Discuss", vocab.StepStateDone, ""), ph("Decide", vocab.StepStateCurrent, "")},
	}
	out := ansi.Strip(strings.Join(stepsLines("Flow", p, 0), "\n"))
	for _, want := range []string{"2. Meet", "Phase 2 · Meet", "2.1. Discuss", "2.2. Decide", "Next: Act"} {
		if !strings.Contains(out, want) {
			t.Fatalf("missing %q in %q", want, out)
		}
	}
	p.Phases[2].Path = "javascript:x"
	if out := ansi.Strip(strings.Join(stepsLines("", p, 0), "\n")); strings.Contains(out, "Next:") {
		t.Fatalf("unsafe next phase linked: %q", out)
	}
	p.Phases[1].State = vocab.StepStateTodo
	out = ansi.Strip(strings.Join(stepsLines("", p, 0), "\n"))
	if strings.Contains(out, "Phase ") || strings.Contains(out, "2.1") || !strings.Contains(out, "1. Discuss") {
		t.Fatalf("no current phase drew a lead or prefix: %q", out)
	}
}
