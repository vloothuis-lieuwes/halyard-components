package vocab_test

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

type taskVectors struct {
	Cases []struct {
		Name   string `json:"name"`
		Source string `json:"source"`
		Tasks  []struct {
			Line int    `json:"line"`
			Done bool   `json:"done"`
			Text string `json:"text"`
		} `json:"tasks"`
	} `json:"cases"`
	Ticks []struct {
		Name   string  `json:"name"`
		Source string  `json:"source"`
		Task   int     `json:"task"`
		Done   bool    `json:"done"`
		Result *string `json:"result"`
	} `json:"ticks"`
}

func loadTaskVectors(t *testing.T) taskVectors {
	t.Helper()
	b, err := os.ReadFile("../../fixtures/tasks/tasks.json")
	if err != nil {
		t.Fatal(err)
	}
	var v taskVectors
	if err := json.Unmarshal(b, &v); err != nil {
		t.Fatal(err)
	}
	if len(v.Cases) == 0 || len(v.Ticks) == 0 {
		t.Fatal("no vectors")
	}
	return v
}

func TestTasksVectors(t *testing.T) {
	for _, c := range loadTaskVectors(t).Cases {
		got := vocab.Tasks(c.Source)
		if len(got) != len(c.Tasks) {
			t.Errorf("%s: %d task items, want %d: %+v", c.Name, len(got), len(c.Tasks), got)
			continue
		}
		for i, w := range c.Tasks {
			g := got[i]
			if g.Line != w.Line || g.Done != w.Done || g.Text != w.Text {
				t.Errorf("%s: item %d = %d %v %q, want %d %v %q", c.Name, i, g.Line, g.Done, g.Text, w.Line, w.Done, w.Text)
			}
		}
	}
}

func TestTickTaskVectors(t *testing.T) {
	for _, c := range loadTaskVectors(t).Ticks {
		got, ok := vocab.TickTask(c.Source, c.Task, c.Done)
		switch {
		case c.Result == nil && ok:
			t.Errorf("%s: ticked %q", c.Name, got)
		case c.Result != nil && (!ok || got != *c.Result):
			t.Errorf("%s: %q %v, want %q", c.Name, got, ok, *c.Result)
		}
	}
}

func TestTaskLine(t *testing.T) {
	if done, text, ok := vocab.TaskLine("> 2. [X] ship it "); !ok || !done || text != "ship it" {
		t.Errorf("quoted ordered item: %v %q %v", done, text, ok)
	}
	if _, _, ok := vocab.TaskLine("- [ ]"); ok {
		t.Error("a box without a space after it is not a task item")
	}
}

func TestTasksHostile(t *testing.T) {
	// Long lines and many markers stay linear and never panic.
	src := strings.Repeat(">", 100000) + strings.Repeat("- [", 50000) + "\r\r\n\n" + strings.Repeat("- [x] a\n", 20000)
	if got := vocab.Tasks(src); len(got) != 20000 {
		t.Fatalf("%d task items", len(got))
	}
	for _, s := range []string{"-", "- ", "- [", "- [ ", "1", "1.", "1. [x", "\r", ">"} {
		if got := vocab.Tasks(s); len(got) != 0 {
			t.Errorf("%q: %+v", s, got)
		}
	}
}

func TestTickValues(t *testing.T) {
	i, done, text, ok := vocab.TickValues(map[string]any{"task": "12", "done": "true", "text": "a"})
	if !ok || i != 12 || !done || text != "a" {
		t.Fatalf("%d %v %q %v", i, done, text, ok)
	}
	for _, v := range []map[string]any{
		{"task": "", "done": "true"},
		{"task": "-1", "done": "true"},
		{"task": "+1", "done": "true"},
		{"task": "01", "done": "true"},
		{"task": "1e3", "done": "true"},
		{"task": "1234567890", "done": "true"},
		{"task": 1, "done": "true"},
		{"task": "1", "done": "yes"},
		{"task": "1"},
	} {
		if _, _, _, ok := vocab.TickValues(v); ok {
			t.Errorf("%v: accepted", v)
		}
	}
}

func TestTickAction(t *testing.T) {
	a := &halyard.Action{ID: "tick", Kind: halyard.KindSubmit, Label: "Tick", Scope: halyard.Scope{Level: halyard.LevelBlock}, Props: halyard.Props{"tick": true}}
	if !vocab.TickAction(a) {
		t.Fatal("a block submit with props.tick true is a tick")
	}
	bad := map[string]func(a *halyard.Action){
		"string":  func(a *halyard.Action) { a.Props = halyard.Props{"tick": "true"} },
		"false":   func(a *halyard.Action) { a.Props = halyard.Props{"tick": false} },
		"open":    func(a *halyard.Action) { a.Kind = halyard.KindOpen },
		"field":   func(a *halyard.Action) { a.Scope.Level = halyard.LevelField },
		"confirm": func(a *halyard.Action) { a.Confirm = "Sure?" },
	}
	for name, f := range bad {
		b := *a
		f(&b)
		if vocab.TickAction(&b) {
			t.Errorf("%s: a tick", name)
		}
	}
	if vocab.TickAction(nil) {
		t.Error("nil")
	}
}
