package vocab_test

import (
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func row(id, label string, fields ...map[string]any) *halyard.Block {
	fs := make([]any, len(fields))
	for i, f := range fields {
		fs[i] = f
	}
	return &halyard.Block{ID: id, Type: vocab.TypeRecordV1, Label: label, Props: halyard.Props{"fields": fs}}
}

func TestTileColumns(t *testing.T) {
	f := func(key, label, value string) map[string]any {
		return map[string]any{"field": key, "label": label, "value": value}
	}
	blocks := []*halyard.Block{
		row("high", "High", f("title", "Title", "High"), f("ready", "Ready", "3"), f("", "Note", "x")),
		row("low", "Low", f("ready", "Other label", "6"), f("done", "", "2")),
	}
	cols, ok := vocab.TileColumns(blocks)
	if !ok {
		t.Fatal("not a tile table")
	}
	want := []vocab.Column{{Field: "ready", Label: "Ready"}, {Field: "done", Label: "done"}}
	if len(cols) != len(want) {
		t.Fatalf("cols = %+v", cols)
	}
	for i := range want {
		if cols[i] != want[i] {
			t.Errorf("col %d = %+v, want %+v", i, cols[i], want[i])
		}
	}
	if _, ok := vocab.TileColumns(nil); ok {
		t.Error("no blocks is a tile table")
	}
	mixed := append(blocks, &halyard.Block{ID: "m", Type: vocab.TypeMetricV1})
	if _, ok := vocab.TileColumns(mixed); ok {
		t.Error("a metric in the tile makes a tile table")
	}
}
