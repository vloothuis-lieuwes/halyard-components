package vocab_test

import (
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func blk(id, typ string, props map[string]any) halyard.Block {
	return halyard.Block{ID: id, Type: typ, Props: props}
}

func mk(id, kind, start, end string) halyard.Markup {
	return halyard.Markup{ID: id, Kind: kind, Start: start, End: end}
}

func TestCheckLensNewLenses(t *testing.T) {
	bar := func(id, start, end string) halyard.Block {
		return blk(id, "halyard-components.record@1", map[string]any{"span": map[string]any{"start": start, "end": end}})
	}
	msg := func(id string) halyard.Block {
		return blk(id, "halyard-components.message@1", map[string]any{"author": "Ann"})
	}
	metric := blk("m", "halyard-components.metric@1", map[string]any{"value": "5"})
	cases := []struct {
		name string
		page halyard.Page
		want string
	}{
		{"nav", halyard.Page{Lens: "halyard-components.nav@1",
			Blocks: []halyard.Block{blk("sw", "halyard-components.places@1", nil), blk("who", "halyard-components.presence@1", nil), blk("a", "halyard-components.record@1", nil), blk("b", "halyard.entry@1", nil)},
			Markup: []halyard.Markup{mk("p", "halyard-components.group@1", "a", "a"), mk("s", "halyard.section@1", "b", "b")}}, vocab.CheckOK},
		{"nav entry at root", halyard.Page{Lens: "halyard-components.nav@1",
			Blocks: []halyard.Block{blk("a", "halyard-components.record@1", nil)}}, vocab.NavShape},
		{"nav switch after sections", halyard.Page{Lens: "halyard-components.nav@1",
			Blocks: []halyard.Block{blk("a", "halyard-components.record@1", nil), blk("sw", "halyard-components.places@1", nil)},
			Markup: []halyard.Markup{mk("p", "halyard-components.group@1", "a", "a")}}, vocab.NavShape},
		{"nav nested groups indent", halyard.Page{Lens: "halyard-components.nav@1",
			Blocks: []halyard.Block{blk("a", "halyard-components.record@1", nil)},
			Markup: []halyard.Markup{mk("p", "halyard-components.group@1", "a", "a"), {ID: "q", Kind: "halyard-components.group@1", Parent: "p", Start: "a", End: "a"}}}, vocab.CheckOK},
		{"nav too deep", halyard.Page{Lens: "halyard-components.nav@1",
			Blocks: []halyard.Block{blk("a", "halyard-components.record@1", nil)},
			Markup: []halyard.Markup{mk("p", "halyard-components.group@1", "a", "a"),
				{ID: "q1", Kind: "halyard-components.group@1", Parent: "p", Start: "a", End: "a"},
				{ID: "q2", Kind: "halyard-components.group@1", Parent: "q1", Start: "a", End: "a"},
				{ID: "q3", Kind: "halyard-components.group@1", Parent: "q2", Start: "a", End: "a"},
				{ID: "q4", Kind: "halyard-components.group@1", Parent: "q3", Start: "a", End: "a"}}}, vocab.NavShape},
		{"nav metric in group", halyard.Page{Lens: "halyard-components.nav@1",
			Blocks: []halyard.Block{metric},
			Markup: []halyard.Markup{mk("p", "halyard-components.group@1", "m", "m")}}, vocab.NavShape},
		{"calendar", halyard.Page{Lens: "halyard-components.calendar@1", Props: map[string]any{"view": "month", "anchor": "2026-12-01"},
			Blocks: []halyard.Block{bar("a", "2026-12-01", "2026-12-03"), bar("b", "2026-12-04T09:00:00Z", "2026-12-04T10:00:00Z"), blk("c", "halyard.entry@1", nil)}}, vocab.CheckOK},
		{"calendar bad span", halyard.Page{Lens: "halyard-components.calendar@1",
			Blocks: []halyard.Block{bar("a", "2026-12-03", "2026-12-01")}}, vocab.CalendarShape},
		{"calendar bad anchor", halyard.Page{Lens: "halyard-components.calendar@1", Props: map[string]any{"anchor": "December"}}, vocab.CalendarShape},
		{"calendar with markup", halyard.Page{Lens: "halyard-components.calendar@1",
			Blocks: []halyard.Block{bar("a", "2026-12-01", "2026-12-01")},
			Markup: []halyard.Markup{mk("g", "halyard-components.group@1", "a", "a")}}, vocab.CalendarShape},
		{"dashboard", halyard.Page{Lens: "halyard-components.dashboard@1",
			Blocks: []halyard.Block{metric, blk("c", "halyard-components.chart@1", nil), blk("r", "halyard-components.record@1", nil), blk("e", "halyard.entry@1", nil)},
			Markup: []halyard.Markup{mk("t1", "halyard-components.group@1", "m", "m"), mk("t2", "halyard-components.group@1", "c", "e")}}, vocab.CheckOK},
		{"dashboard block outside tile", halyard.Page{Lens: "halyard-components.dashboard@1",
			Blocks: []halyard.Block{metric}}, vocab.DashboardShape},
		{"dashboard section", halyard.Page{Lens: "halyard-components.dashboard@1",
			Blocks: []halyard.Block{metric}, Markup: []halyard.Markup{mk("s", "halyard.section@1", "m", "m")}}, vocab.DashboardShape},
		{"dashboard message in tile", halyard.Page{Lens: "halyard-components.dashboard@1",
			Blocks: []halyard.Block{msg("x")}, Markup: []halyard.Markup{mk("t", "halyard-components.group@1", "x", "x")}}, vocab.DashboardShape},
		{"thread", halyard.Page{Lens: "halyard-components.thread@1",
			Blocks: []halyard.Block{msg("a"), msg("b"), blk("c", "halyard.entry@1", nil)},
			Markup: []halyard.Markup{mk("d", "halyard-components.group@1", "b", "c")}}, vocab.CheckOK},
		{"thread steps first", halyard.Page{Lens: "halyard-components.thread@1",
			Blocks: []halyard.Block{blk("s", "halyard-components.steps@1", nil), blk("t", "halyard-components.steps@1", nil), msg("a"), msg("b")},
			Markup: []halyard.Markup{mk("d", "halyard-components.group@1", "b", "b")}}, vocab.CheckOK},
		{"thread steps after a message", halyard.Page{Lens: "halyard-components.thread@1",
			Blocks: []halyard.Block{msg("a"), blk("s", "halyard-components.steps@1", nil)}}, vocab.ThreadShape},
		{"thread steps in a group", halyard.Page{Lens: "halyard-components.thread@1",
			Blocks: []halyard.Block{blk("s", "halyard-components.steps@1", nil), msg("a")},
			Markup: []halyard.Markup{mk("d", "halyard-components.group@1", "s", "a")}}, vocab.ThreadShape},
		{"thread row", halyard.Page{Lens: "halyard-components.thread@1",
			Blocks: []halyard.Block{blk("a", "halyard-components.record@1", nil)}}, vocab.ThreadShape},
		{"thread nested group", halyard.Page{Lens: "halyard-components.thread@1",
			Blocks: []halyard.Block{msg("a")},
			Markup: []halyard.Markup{mk("d", "halyard-components.group@1", "a", "a"), {ID: "e", Kind: "halyard-components.group@1", Parent: "d", Start: "a", End: "a"}}}, vocab.ThreadShape},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if err := page.Validate(&tc.page); err != nil {
				t.Fatalf("core validate: %v", err)
			}
			ok, code := vocab.CheckLens(&tc.page)
			if code != tc.want || ok != (tc.want == vocab.CheckOK) {
				t.Errorf("got %v %q, want %q", ok, code, tc.want)
			}
		})
	}
}

func TestCheckLensTabbedPages(t *testing.T) {
	page := func(markup []halyard.Markup) *halyard.Page {
		return &halyard.Page{Halyard: "2.0", Lens: "halyard-components.board@1",
			Blocks: []halyard.Block{{ID: "c1", Type: "halyard-components.record@1", Label: "One"}, {ID: "c2", Type: "halyard-components.record@1", Label: "Two"}},
			Markup: markup}
	}
	ok := page([]halyard.Markup{
		{ID: "t1", Kind: "halyard-components.tab@1", Label: "A", Start: "c1", End: "c1"},
		{ID: "l1", Kind: "halyard-components.group@1", Label: "Todo", Start: "c1", End: "c1", Parent: "t1"},
		{ID: "t2", Kind: "halyard-components.tab@1", Label: "B", Start: "c2", End: "c2"},
		{ID: "l2", Kind: "halyard-components.group@1", Label: "Done", Start: "c2", End: "c2", Parent: "t2"},
	})
	if good, code := vocab.CheckLens(ok); !good {
		t.Fatalf("tabbed board = %s", code)
	}
	bad := page([]halyard.Markup{{ID: "t1", Kind: "halyard-components.tab@1", Label: "A", Start: "c1", End: "c2"}})
	if good, code := vocab.CheckLens(bad); good || code != vocab.BoardShape {
		t.Fatalf("tab without lanes = %v %s", good, code)
	}
}

// A closed tab may be empty markup (section 1): the shape check skips it,
// and a page whose tabs are all empty is checked as an empty page.
func TestCheckLensEmptyClosedTabs(t *testing.T) {
	item := &halyard.Page{Halyard: "2.0", Lens: "halyard-components.item@1", Subject: "T-1",
		Blocks: []halyard.Block{{ID: "h", Type: "halyard-components.record@1", Label: "Fix login"}},
		Markup: []halyard.Markup{
			{ID: "t1", Kind: "halyard-components.tab@1", Label: "Overview", Start: "h", End: "h"},
			{ID: "t2", Kind: "halyard-components.tab@1", Label: "History"},
			{ID: "t3", Kind: "halyard-components.tab@1", Label: "Files"},
		}}
	if good, code := vocab.CheckLens(item); !good {
		t.Fatalf("item with empty closed tabs = %s", code)
	}
	empty := &halyard.Page{Halyard: "2.0", Lens: "halyard-components.item@1", Subject: "T-1",
		Markup: []halyard.Markup{
			{ID: "t1", Kind: "halyard-components.tab@1", Label: "Overview"},
			{ID: "t2", Kind: "halyard-components.tab@1", Label: "History"},
		}}
	if good, code := vocab.CheckLens(empty); !good {
		t.Fatalf("item with only empty tabs = %s", code)
	}
}

// Lane forms (section 5.1) are page forms: the board shape check leaves
// them out, also on a board with swimlanes, while a form inside a lane is
// markup in a lane.
func TestCheckLensBoardLaneForms(t *testing.T) {
	in := func(id string) halyard.Block {
		return blk(id, "halyard.input@1", map[string]any{"name": "title", "input": "text"})
	}
	form := func(id, input string) halyard.Markup {
		return halyard.Markup{ID: id, Kind: "halyard.form@1", Label: "Add a card", Start: input, End: input}
	}
	add := func(id, form, lane string) halyard.Action {
		return halyard.Action{ID: id, Kind: halyard.KindSubmit, Label: "Add card", Weight: "main",
			Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: form}}, Props: map[string]any{"lane": lane}}
	}
	card := blk("c", "halyard-components.record@1", nil)
	cases := []struct {
		name string
		page halyard.Page
		want string
	}{
		{"lanes", halyard.Page{Lens: "halyard-components.board@1",
			Blocks:  []halyard.Block{card, in("i1"), in("i2")},
			Markup:  []halyard.Markup{mk("l", "halyard-components.group@1", "c", "c"), form("f1", "i1"), form("f2", "i2")},
			Actions: []halyard.Action{add("a1", "f1", "l"), add("a2", "f2", "")}}, vocab.CheckOK},
		{"swimlanes", halyard.Page{Lens: "halyard-components.board@1",
			Blocks: []halyard.Block{card, in("i1")},
			Markup: []halyard.Markup{mk("g", "halyard-components.group@1", "c", "c"), {ID: "l", Kind: "halyard-components.group@1", Parent: "g", Start: "c", End: "c"},
				form("f1", "i1")},
			Actions: []halyard.Action{add("a1", "f1", "l")}}, vocab.CheckOK},
		{"form in a lane", halyard.Page{Lens: "halyard-components.board@1",
			Blocks:  []halyard.Block{card, in("i1")},
			Markup:  []halyard.Markup{mk("l", "halyard-components.group@1", "c", "i1"), {ID: "f1", Kind: "halyard.form@1", Label: "Add", Parent: "l", Start: "i1", End: "i1"}},
			Actions: []halyard.Action{add("a1", "f1", "l")}}, vocab.BoardShape},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if err := page.Validate(&tc.page); err != nil {
				t.Fatalf("core validate: %v", err)
			}
			ok, code := vocab.CheckLens(&tc.page)
			if code != tc.want || ok != (tc.want == vocab.CheckOK) {
				t.Errorf("got %v %q, want %q", ok, code, tc.want)
			}
		})
	}
}

func TestCheckLensLead(t *testing.T) {
	const (
		text   = "halyard-components.text@1"
		record = "halyard-components.record@1"
		group  = "halyard-components.group@1"
		board  = "halyard-components.board@1"
	)
	lane := []halyard.Markup{mk("l", group, "a", "a")}
	for _, tc := range []struct {
		name string
		page halyard.Page
		want string
	}{
		{"board lead", halyard.Page{Lens: board, Blocks: []halyard.Block{
			blk("x", text, nil), blk("s", "halyard-components.steps@1", nil),
			blk("w", "halyard-components.presence@1", nil), blk("p", "halyard-components.places@1", nil),
			blk("a", record, nil)}, Markup: lane}, vocab.CheckOK},
		{"board text after the body", halyard.Page{Lens: board, Blocks: []halyard.Block{
			blk("a", record, nil), blk("x", text, nil)}, Markup: lane}, vocab.BoardShape},
		{"board metric in the lead", halyard.Page{Lens: board, Blocks: []halyard.Block{
			blk("m", "halyard-components.metric@1", nil), blk("a", record, nil)}, Markup: lane}, vocab.BoardShape},
		{"item record after the lead", halyard.Page{Lens: "halyard-components.item@1", Subject: "a",
			Blocks: []halyard.Block{blk("x", text, nil), blk("a", record, nil)}}, vocab.CheckOK},
		{"item text only", halyard.Page{Lens: "halyard-components.item@1", Subject: "x",
			Blocks: []halyard.Block{blk("x", text, nil)}}, vocab.CheckOK},
		{"item message first", halyard.Page{Lens: "halyard-components.item@1", Subject: "x",
			Blocks: []halyard.Block{blk("m", "halyard-components.message@1", nil), blk("a", record, nil)}}, vocab.CheckOK},
		{"item no blocks", halyard.Page{Lens: "halyard-components.item@1", Subject: "x"}, vocab.CheckOK},
		{"item no subject", halyard.Page{Lens: "halyard-components.item@1",
			Blocks: []halyard.Block{blk("a", record, nil)}}, vocab.ItemShape},
		{"thread text first", halyard.Page{Lens: "halyard-components.thread@1",
			Blocks: []halyard.Block{blk("x", text, nil), blk("a", "halyard-components.message@1", nil)}}, vocab.CheckOK},
	} {
		tc.page.Halyard, tc.page.Path, tc.page.Title, tc.page.Position = "2.0", "/x", "x", "p1"
		if _, got := vocab.CheckLens(&tc.page); got != tc.want {
			t.Errorf("%s: got %q, want %q", tc.name, got, tc.want)
		}
	}
}
