package tuilens

import (
	"strings"
	"testing"

	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// TestBoardFoldLanes: when a lane has `collapsed` set, every lane has a
// twisty. Enter on a lane heading opens and closes the lane, right opens a
// closed lane and left closes an open one; the twisty follows.
func TestBoardFoldLanes(t *testing.T) {
	p := fixtureNamed(t, "widgets/board-collapsed.json")
	h := newHarness(t, &p)
	out := ansi.Strip(h.view(100, 20))
	if !strings.Contains(out, "▾ Ready") || !strings.Contains(out, "▸ Won't do") || strings.Contains(out, "TKT-3") {
		t.Fatalf("initial lanes:\n%s", out)
	}
	if !h.v.Select("l:wont") {
		t.Fatal("lane heading not selectable")
	}
	act := h.v.(tui.LensActivator)
	step := func(name string, do func() bool, open bool) {
		t.Helper()
		if !do() {
			t.Fatalf("%s: not handled", name)
		}
		out := ansi.Strip(h.view(100, 20))
		if open != strings.Contains(out, "▾ Won't do") || open != strings.Contains(out, "TKT-3") || open == strings.Contains(out, "▸ Won't do") {
			t.Fatalf("%s: want open %v:\n%s", name, open, out)
		}
	}
	step("enter", func() bool { ok, _ := act.Activate(); return ok }, true)
	step("enter again", func() bool { ok, _ := act.Activate(); return ok }, false)
	step("right", func() bool { ok, _ := h.v.Key("right"); return ok }, true)
	step("left", func() bool { ok, _ := h.v.Key("left"); return ok }, false)
	// Left on a closed lane moves to the lane before it.
	if ok, _ := h.v.Key("left"); !ok || h.v.Selected() == "l:wont" {
		t.Fatalf("left on a closed lane stayed on %q", h.v.Selected())
	}
	// Down does not reach the cards of a closed lane.
	h.v.Select("l:wont")
	h.v.Key("down")
	if h.v.Selected() != "l:wont" {
		t.Fatalf("down went into a closed lane: %q", h.v.Selected())
	}
}

// TestToolbarFormKeepsLens: a table, board or timeline page with a toolbar
// form keeps its lens; the core draws the form as the filter line
// (vocabulary 5.1). Tabs still form a tab bar beside the form.
func TestToolbarFormKeepsLens(t *testing.T) {
	tb := fixtureNamed(t, "widgets/toolbar-filter.json")
	if got := toolbarForm(&tb); got != "form:q" {
		t.Fatalf("toolbar form %q", got)
	}
	if !check(vocab.TypeTableV1)(&tb) {
		t.Fatal("the table check refuses its toolbar form")
	}

	p := fixtureNamed(t, "widgets/board-collapsed.json")
	p.Blocks = append(p.Blocks, halyard.Block{ID: "in:q", Type: "halyard.input@1", Props: map[string]any{"input": "text", "name": "q", "label": "Search"}})
	p.Markup = append(p.Markup, halyard.Markup{ID: "tab:board", Kind: vocab.TypeTabV1, Label: "Board", Start: "TKT-12", End: "TKT-3", Props: map[string]any{"open": true}})
	for i := range p.Markup {
		if p.Markup[i].Kind == vocab.TypeGroupV1 {
			p.Markup[i].Parent = "tab:board"
		}
	}
	p.Markup = append(p.Markup, halyard.Markup{ID: "form:q", Kind: "halyard.form@1", Label: "Filter", Start: "in:q", End: "in:q"})
	p.Actions = append(p.Actions, halyard.Action{ID: "q", Kind: halyard.KindOpen, Label: "Filter", To: "/w/board",
		Form: "form:q", Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: "form:q"}}})
	if !check(vocab.TypeBoardV1)(&p) {
		t.Fatal("the board check refuses its toolbar form")
	}
	h := newHarness(t, &p)
	out := ansi.Strip(h.view(100, 20))
	if !strings.Contains(out, "Board") || !strings.Contains(out, "▾ Ready") || strings.Contains(out, "Search") {
		t.Fatalf("board with tabs and a toolbar form:\n%s", out)
	}

	// A query form with an input that is not a toolbar kind is not one.
	p.Blocks[len(p.Blocks)-1].Props["input"] = "file"
	if toolbarForm(&p) != "" {
		t.Fatal("a file input in a toolbar form")
	}
}
