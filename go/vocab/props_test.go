package vocab_test

import (
	"strings"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func TestDecodeBlock(t *testing.T) {
	cases := []struct {
		name  string
		block halyard.Block
		known bool
		tone  string
		text  string
	}{
		{"record", halyard.Block{Type: "halyard-components.record@1", Props: halyard.Props{"text": "x"}, Decor: []halyard.Decoration{{Name: vocab.TypeToneV1, Props: halyard.Props{"tone": "success"}}}}, true, vocab.ToneSuccess, "x"},
		{"card bare name", halyard.Block{Type: "card", Props: halyard.Props{"key": "T-1"}}, false, vocab.ToneNeutral, ""},
		{"entry", halyard.Block{Type: "halyard.entry@1", Props: halyard.Props{"text": "hi"}}, true, vocab.ToneNeutral, "hi"},
		{"text", halyard.Block{Type: "halyard-components.text@1", Props: halyard.Props{"text": "a", "markdown": "*a*"}}, true, vocab.ToneNeutral, "a"},
		{"bad tone", halyard.Block{Type: "halyard-components.record@1", Decor: []halyard.Decoration{{Name: vocab.TypeToneV1, Props: halyard.Props{"tone": "purple"}}}}, true, vocab.ToneNeutral, ""},
		{"unknown type", halyard.Block{Type: "halyard-components.gauge@1"}, false, vocab.ToneNeutral, ""},
		{"record without span", halyard.Block{Type: "halyard-components.record@1"}, true, vocab.ToneNeutral, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := vocab.DecodeBlock(&tc.block)
			if got.Known != tc.known {
				t.Fatalf("known = %v, problems %v", got.Known, got.Problems)
			}
			if tc.known && (got.Tone != tc.tone || got.Text != tc.text) {
				t.Errorf("got %+v", got)
			}
		})
	}
}

func TestDecodeMarkup(t *testing.T) {
	lane := vocab.DecodeMarkup(&halyard.Markup{Kind: "halyard-components.group@1", Props: halyard.Props{"count": 4}})
	if !lane.Known || lane.Count != 4 {
		t.Errorf("lane %+v", lane)
	}
	sec := vocab.DecodeMarkup(&halyard.Markup{Kind: "halyard.section@1"})
	if !sec.Known || sec.Count != -1 {
		t.Errorf("section %+v", sec)
	}
	if vocab.DecodeMarkup(&halyard.Markup{Kind: "halyard-components.fold@1"}).Known {
		t.Error("unknown kind known")
	}
	g := &halyard.Markup{Kind: "halyard-components.group@1", Props: halyard.Props{"span": map[string]any{"start": "2026-12-01", "end": "2026-12-02"}}}
	if p, ok := vocab.MarkupPeriod(g); !ok || p.HasProgress {
		t.Errorf("group period %+v %v", p, ok)
	}
}

func TestSpanPeriod(t *testing.T) {
	cases := []struct {
		name string
		span vocab.Span
		ok   bool
		date bool
	}{
		{"dates", vocab.Span{Start: "2026-12-01", End: "2026-12-03", Progress: 0.5}, true, true},
		{"same day", vocab.Span{Start: "2026-12-01", End: "2026-12-01", Progress: -1}, true, true},
		{"date-times", vocab.Span{Start: "2026-12-01T10:00:00Z", End: "2026-12-01T12:00:00Z", Progress: -1}, true, false},
		{"reversed", vocab.Span{Start: "2026-12-03", End: "2026-12-01", Progress: -1}, false, false},
		{"bad progress", vocab.Span{Start: "2026-12-01", End: "2026-12-03", Progress: 2}, false, false},
		{"missing end", vocab.Span{Start: "2026-12-01", Progress: -1}, false, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			p, err := tc.span.Period()
			if (err == nil) != tc.ok || tc.ok && p.DateOnly != tc.date {
				t.Fatalf("got %+v %v", p, err)
			}
			if tc.ok && p.Span() != tc.span {
				t.Errorf("round trip %+v", p.Span())
			}
		})
	}
}

func TestBlockPeriod(t *testing.T) {
	b := &halyard.Block{Type: "halyard-components.record@1", Props: halyard.Props{"span": map[string]any{"start": "2026-12-01", "end": "2026-12-04", "progress": 0.25}}}
	if p, ok := vocab.BlockPeriod(b); !ok || p.Progress != 0.25 {
		t.Errorf("period %+v %v", p, ok)
	}
	if _, ok := vocab.BlockPeriod(&halyard.Block{Type: "halyard-components.record@1"}); ok {
		t.Error("a record without a span has a period")
	}
}

func TestColumnsDrag(t *testing.T) {
	p := &halyard.Page{Lens: "halyard-components.table@1", Props: halyard.Props{"columns": []any{map[string]any{"field": "a", "label": "A", "align": "end"}}}}
	if cs, ok := vocab.PageColumns(p); !ok || cs[0].Align != vocab.ColumnAlignEnd {
		t.Errorf("columns %+v", cs)
	}
	if _, ok := vocab.PageColumns(&halyard.Page{Props: halyard.Props{"columns": []any{map[string]any{"label": "A"}}}}); ok {
		t.Error("column without field")
	}
	a := &halyard.Action{Props: halyard.Props{"drag": map[string]any{"axis": "time"}}}
	if d, ok := vocab.ActionDrag(a); !ok || d.Mode != vocab.DragModeMove {
		t.Errorf("drag %+v", d)
	}
	if _, ok := vocab.ActionDrag(&halyard.Action{Props: halyard.Props{"drag": map[string]any{"mode": "spin"}}}); ok {
		t.Error("unknown mode")
	}
}

func TestEffectiveLens(t *testing.T) {
	item := []halyard.Block{{ID: "h", Type: "halyard-components.record@1"}}
	cases := []struct {
		name    string
		page    halyard.Page
		renders func(string) bool
		want    string
	}{
		{"no lens", halyard.Page{Blocks: item}, nil, ""},
		{"newer major", halyard.Page{Lens: "halyard-components.item@2", Subject: "x", Blocks: item}, nil, ""},
		{"unknown lens", halyard.Page{Lens: "halyard-components.gantt@1"}, nil, ""},
		{"item", halyard.Page{Lens: "halyard-components.item@1", Subject: "x", Blocks: item}, nil, vocab.TypeItemV1},
		{"bare name", halyard.Page{Lens: "item", Subject: "x", Blocks: item}, nil, ""},
		{"not rendered", halyard.Page{Lens: "halyard-components.item@1", Subject: "x", Blocks: item}, func(string) bool { return false }, ""},
		{"empty board", halyard.Page{Lens: "halyard-components.board@1"}, nil, vocab.TypeBoardV1},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got, _ := vocab.EffectiveLens(&tc.page, tc.renders); got != tc.want {
				t.Errorf("got %q", got)
			}
		})
	}
}

func TestCheckLensBoardDepth(t *testing.T) {
	g := "halyard-components.group@1"
	rec := func(id string) halyard.Block { return halyard.Block{ID: id, Type: "halyard-components.record@1"} }
	p := &halyard.Page{Lens: "halyard-components.board@1", Blocks: []halyard.Block{rec("a")},
		Markup: []halyard.Markup{
			{ID: "s", Kind: g, Start: "a", End: "a"},
			{ID: "l", Kind: g, Parent: "s", Start: "a", End: "a"},
		}}
	if ok, code := vocab.CheckLens(p); !ok {
		t.Errorf("swimlane board: %q", code)
	}
	// Three levels: a lane may not hold a group.
	p.Markup = append(p.Markup, halyard.Markup{ID: "x", Kind: g, Parent: "l", Start: "a", End: "a"})
	if ok, code := vocab.CheckLens(p); ok || code != vocab.BoardShape {
		t.Errorf("three levels: got %v %q", ok, code)
	}
	// A mix: one root group holds blocks, another a group.
	p.Blocks = []halyard.Block{rec("a"), rec("b")}
	p.Markup = []halyard.Markup{
		{ID: "l1", Kind: g, Start: "a", End: "a"},
		{ID: "s", Kind: g, Start: "b", End: "b"},
		{ID: "l2", Kind: g, Parent: "s", Start: "b", End: "b"},
	}
	if ok, code := vocab.CheckLens(p); ok || code != vocab.BoardShape {
		t.Errorf("mix: got %v %q", ok, code)
	}
	node := func(id string, kids ...*page.Node) *page.Node {
		return &page.Node{Markup: &halyard.Markup{ID: id, Kind: g}, Children: kids}
	}
	var ids []string
	for _, l := range vocab.BoardLanes(&page.Node{Children: []*page.Node{node("s1", node("a"), node("b")), node("s2", node("c"))}}) {
		ids = append(ids, l.Markup.ID)
	}
	if strings.Join(ids, " ") != "a b c" {
		t.Errorf("swimlane lanes %v", ids)
	}
	p.Blocks = []halyard.Block{rec("a")}
	p.Markup = []halyard.Markup{{ID: "l", Kind: "halyard-components.group@1", Start: "a", End: "zz"}}
	if _, code := vocab.CheckLens(p); code != page.ErrUnknownBlock {
		t.Errorf("invalid page code %q", code)
	}
}
