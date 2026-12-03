package vocab_test

import (
	"encoding/json"
	"testing"
	"time"

	halyard "github.com/sourcehaven-bv/halyard/go"

	"github.com/sourcehaven-bv/halyard-components/go/vocab"
)

func TestTone(t *testing.T) {
	cases := []struct {
		name string
		in   any
		want string
	}{
		{"known", "done", vocab.ToneDone},
		{"unknown", "purple", vocab.ToneNeutral},
		{"absent", nil, vocab.ToneNeutral},
		{"not a string", 3, vocab.ToneNeutral},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := vocab.Tone(halyard.Props{"tone": tc.in}); got != tc.want {
				t.Errorf("got %q", got)
			}
		})
	}
}

func TestCount(t *testing.T) {
	cases := []struct {
		name string
		in   any
		want int
		ok   bool
	}{
		{"json number", float64(12), 12, true},
		{"int", 3, 3, true},
		{"fraction", 1.5, 0, false},
		{"negative", float64(-1), 0, false},
		{"string", "4", 0, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := vocab.Count(halyard.Props{"count": tc.in})
			if got != tc.want || ok != tc.ok {
				t.Errorf("got %d %v", got, ok)
			}
		})
	}
}

func TestBadgesKeyMarkdown(t *testing.T) {
	p := halyard.Props{"badges": []any{"a", 1, "b"}, "key": "T-1", "markdown": "**x**"}
	if b := vocab.Badges(p); len(b) != 2 || b[1] != "b" {
		t.Errorf("badges %v", b)
	}
	if vocab.Key(p) != "T-1" || vocab.Markdown(p) != "**x**" {
		t.Error("key or markdown")
	}
}

func TestSpan(t *testing.T) {
	cases := []struct {
		name string
		in   any
		ok   bool
		date bool
	}{
		{"dates", map[string]any{"start": "2026-12-01", "end": "2026-12-03", "progress": 0.5}, true, true},
		{"same day", map[string]any{"start": "2026-12-01", "end": "2026-12-01"}, true, true},
		{"date-times", map[string]any{"start": "2026-12-01T10:00:00Z", "end": "2026-12-01T12:00:00Z"}, true, false},
		{"reversed", map[string]any{"start": "2026-12-03", "end": "2026-12-01"}, false, false},
		{"bad progress", map[string]any{"start": "2026-12-01", "end": "2026-12-03", "progress": 2}, false, false},
		{"missing end", map[string]any{"start": "2026-12-01"}, false, false},
		{"nil", nil, false, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s, ok := vocab.ParseSpan(tc.in)
			if ok != tc.ok || ok && s.DateOnly != tc.date {
				t.Errorf("got %+v %v", s, ok)
			}
		})
	}
}

func TestSpanRoundTrip(t *testing.T) {
	in := vocab.Span{Start: time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC), End: time.Date(2026, 12, 4, 0, 0, 0, 0, time.UTC),
		Progress: 0.25, HasProgress: true, DateOnly: true}
	b, err := json.Marshal(in)
	if err != nil || string(b) != `{"start":"2026-12-01","end":"2026-12-04","progress":0.25}` {
		t.Fatalf("%s %v", b, err)
	}
	blk := &halyard.Block{Facets: map[string]any{"span": in}}
	if out, ok := vocab.BlockSpan(blk); !ok || !out.End.Equal(in.End) || out.Progress != 0.25 {
		t.Errorf("round trip %+v", out)
	}
	m := &halyard.Markup{Props: halyard.Props{"span": map[string]any{"start": "2026-12-01", "end": "2026-12-02"}}}
	if _, ok := vocab.MarkupSpan(m); !ok {
		t.Error("markup span")
	}
}

func TestCategoryColumnsDrag(t *testing.T) {
	b := &halyard.Block{Facets: map[string]any{"category": map[string]any{"axis": "status", "value": "ready"}}}
	if c, ok := vocab.Category(b); !ok || c.Value != "ready" {
		t.Errorf("category %+v", c)
	}
	if _, ok := vocab.Category(&halyard.Block{}); ok {
		t.Error("absent category")
	}
	p := &halyard.Page{Facets: map[string]any{"columns": []any{map[string]any{"field": "a", "label": "A", "align": "end"}}}}
	if cs, ok := vocab.Columns(p); !ok || cs[0].Align != "end" {
		t.Errorf("columns %+v", cs)
	}
	if _, ok := vocab.Columns(&halyard.Page{Facets: map[string]any{"columns": []any{map[string]any{"label": "A"}}}}); ok {
		t.Error("column without field")
	}
	a := &halyard.Action{Facets: map[string]any{"drag": map[string]any{"axis": "time"}}}
	if d, ok := vocab.Drag(a); !ok || d.Mode != vocab.DragMove {
		t.Errorf("drag %+v", d)
	}
	if _, ok := vocab.Drag(&halyard.Action{Facets: map[string]any{"drag": map[string]any{"mode": "spin"}}}); ok {
		t.Error("unknown mode")
	}
}

func TestEffectiveLens(t *testing.T) {
	uses := []halyard.Use{{Name: vocab.Name, Version: "1.3"}}
	cases := []struct {
		name string
		page halyard.Page
		want string
	}{
		{"no uses", halyard.Page{Lens: "item", Subject: "x", Blocks: []halyard.Block{{ID: "h", Type: "header"}}}, vocab.LensList},
		{"newer major", halyard.Page{Lens: "item", Subject: "x", Uses: []halyard.Use{{Name: vocab.Name, Version: "2.0"}},
			Blocks: []halyard.Block{{ID: "h", Type: "header"}}}, vocab.LensList},
		{"unknown lens", halyard.Page{Lens: "gantt", Uses: uses}, vocab.LensList},
		{"item", halyard.Page{Lens: "item", Subject: "x", Uses: uses, Blocks: []halyard.Block{{ID: "h", Type: "header"}}}, vocab.LensItem},
		{"empty board", halyard.Page{Lens: "board", Uses: uses}, vocab.LensBoard},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got, _ := vocab.EffectiveLens(&tc.page); got != tc.want {
				t.Errorf("got %q", got)
			}
		})
	}
}

func TestCheckLensBoardLaneWithMarkup(t *testing.T) {
	p := &halyard.Page{Lens: "board", Blocks: []halyard.Block{{ID: "a", Type: "card"}},
		Markup: []halyard.Markup{
			{ID: "l", Kind: "lane", Start: "a", End: "a"},
			{ID: "h", Kind: "highlight", Parent: "l", Start: "a", End: "a"},
		}}
	if ok, code := vocab.CheckLens(p); ok || code != vocab.BoardShape {
		t.Errorf("got %v %q", ok, code)
	}
	p.Markup = []halyard.Markup{{ID: "l", Kind: "lane", Start: "a", End: "zz"}}
	if _, code := vocab.CheckLens(p); code != halyard.ErrUnknownBlock {
		t.Errorf("invalid page code %q", code)
	}
}
