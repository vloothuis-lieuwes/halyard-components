package vocab_test

import (
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"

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
		return blk(id, "bar@1", map[string]any{"span": map[string]any{"start": start, "end": end}})
	}
	msg := func(id string) halyard.Block { return blk(id, "message@1", map[string]any{"author": "Ann"}) }
	metric := blk("m", "metric@1", map[string]any{"value": "5"})
	cases := []struct {
		name string
		page halyard.Page
		want string
	}{
		{"menu", halyard.Page{Lens: "menu@1",
			Blocks: []halyard.Block{blk("sw", "switch@1", nil), blk("who", "avatars@1", nil), blk("a", "menuitem@1", nil), blk("b", "entry@1", nil)},
			Markup: []halyard.Markup{mk("p", "part@1", "a", "a"), mk("s", "section@1", "b", "b")}}, vocab.CheckOK},
		{"menu item at root", halyard.Page{Lens: "menu@1",
			Blocks: []halyard.Block{blk("a", "menuitem@1", nil)}}, vocab.MenuShape},
		{"menu switch after sections", halyard.Page{Lens: "menu@1",
			Blocks: []halyard.Block{blk("a", "menuitem@1", nil), blk("sw", "switch@1", nil)},
			Markup: []halyard.Markup{mk("p", "part@1", "a", "a")}}, vocab.MenuShape},
		{"menu nested markup", halyard.Page{Lens: "menu@1",
			Blocks: []halyard.Block{blk("a", "menuitem@1", nil)},
			Markup: []halyard.Markup{mk("p", "part@1", "a", "a"), {ID: "q", Kind: "part@1", Parent: "p", Start: "a", End: "a"}}}, vocab.MenuShape},
		{"menu card in part", halyard.Page{Lens: "menu@1",
			Blocks: []halyard.Block{blk("a", "card@1", nil)},
			Markup: []halyard.Markup{mk("p", "part@1", "a", "a")}}, vocab.MenuShape},
		{"calendar", halyard.Page{Lens: "calendar@1", Props: map[string]any{"view": "month", "anchor": "2026-12-01"},
			Blocks: []halyard.Block{bar("a", "2026-12-01", "2026-12-03"), bar("b", "2026-12-04T09:00:00Z", "2026-12-04T10:00:00Z"), blk("c", "entry@1", nil)}}, vocab.CheckOK},
		{"calendar bad span", halyard.Page{Lens: "calendar@1",
			Blocks: []halyard.Block{bar("a", "2026-12-03", "2026-12-01")}}, vocab.CalendarShape},
		{"calendar bad anchor", halyard.Page{Lens: "calendar@1", Props: map[string]any{"anchor": "December"}}, vocab.CalendarShape},
		{"calendar with markup", halyard.Page{Lens: "calendar@1",
			Blocks: []halyard.Block{bar("a", "2026-12-01", "2026-12-01")},
			Markup: []halyard.Markup{mk("g", "group@1", "a", "a")}}, vocab.CalendarShape},
		{"dashboard", halyard.Page{Lens: "dashboard@1",
			Blocks: []halyard.Block{metric, blk("c", "chart@1", nil), blk("r", "row@1", nil), blk("e", "entry@1", nil)},
			Markup: []halyard.Markup{mk("t1", "tile@1", "m", "m"), mk("t2", "tile@1", "c", "e")}}, vocab.CheckOK},
		{"dashboard block outside tile", halyard.Page{Lens: "dashboard@1",
			Blocks: []halyard.Block{metric}}, vocab.DashboardShape},
		{"dashboard section", halyard.Page{Lens: "dashboard@1",
			Blocks: []halyard.Block{metric}, Markup: []halyard.Markup{mk("s", "section@1", "m", "m")}}, vocab.DashboardShape},
		{"dashboard message in tile", halyard.Page{Lens: "dashboard@1",
			Blocks: []halyard.Block{msg("x")}, Markup: []halyard.Markup{mk("t", "tile@1", "x", "x")}}, vocab.DashboardShape},
		{"thread", halyard.Page{Lens: "thread@1",
			Blocks: []halyard.Block{msg("a"), msg("b"), blk("c", "entry@1", nil)},
			Markup: []halyard.Markup{mk("d", "group@1", "b", "c")}}, vocab.CheckOK},
		{"thread row", halyard.Page{Lens: "thread@1",
			Blocks: []halyard.Block{blk("a", "row@1", nil)}}, vocab.ThreadShape},
		{"thread nested group", halyard.Page{Lens: "thread@1",
			Blocks: []halyard.Block{msg("a")},
			Markup: []halyard.Markup{mk("d", "group@1", "a", "a"), {ID: "e", Kind: "group@1", Parent: "d", Start: "a", End: "a"}}}, vocab.ThreadShape},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if err := halyard.Validate(&tc.page); err != nil {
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
		return &halyard.Page{Halyard: "2.0", Lens: "board@1",
			Blocks: []halyard.Block{{ID: "c1", Type: "card@1", Label: "One"}, {ID: "c2", Type: "card@1", Label: "Two"}},
			Markup: markup}
	}
	ok := page([]halyard.Markup{
		{ID: "t1", Kind: "tab@1", Label: "A", Start: "c1", End: "c1"},
		{ID: "l1", Kind: "lane@1", Label: "Todo", Axis: "column", Start: "c1", End: "c1", Parent: "t1"},
		{ID: "t2", Kind: "tab@1", Label: "B", Start: "c2", End: "c2"},
		{ID: "l2", Kind: "lane@1", Label: "Done", Axis: "column", Start: "c2", End: "c2", Parent: "t2"},
	})
	if good, code := vocab.CheckLens(ok); !good {
		t.Fatalf("tabbed board = %s", code)
	}
	bad := page([]halyard.Markup{{ID: "t1", Kind: "tab@1", Label: "A", Start: "c1", End: "c2"}})
	if good, code := vocab.CheckLens(bad); good || code != vocab.BoardShape {
		t.Fatalf("tab without lanes = %v %s", good, code)
	}
}
