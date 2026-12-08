package vocab_test

import (
	"encoding/json"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func spanPage() *halyard.Page {
	return &halyard.Page{Halyard: "2.0", Path: "/t", Title: "T", Position: "p1",
		Blocks: []halyard.Block{
			{ID: "A", Type: vocab.TypeRecordV1, Props: halyard.Props{"fields": []any{
				map[string]any{"field": "priority", "label": "Priority", "value": "high"}},
				"span": map[string]any{"start": "2026-12-01", "end": "2026-12-04", "progress": 0.5}}},
			{ID: "N", Type: vocab.TypeRecordV1},
		},
		Actions: []halyard.Action{
			{ID: "drag", Label: "Drag", Kind: halyard.KindSubmit, Optimistic: vocab.OptimisticSpan,
				Scope: halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrag}},
			{ID: "plain", Label: "Plain", Kind: halyard.KindSubmit, Scope: halyard.Scope{Level: halyard.LevelGesture, Gesture: halyard.GestureDrag}},
			{ID: "edit", Label: "Edit", Kind: halyard.KindSubmit, Optimistic: "set", Scope: halyard.Scope{Level: halyard.LevelBlock}},
		},
	}
}

func spanOf(t *testing.T, p *halyard.Page, id string) map[string]any {
	t.Helper()
	for _, b := range p.Blocks {
		if b.ID == id {
			var m map[string]any
			raw, _ := json.Marshal(b.Props["span"])
			if err := json.Unmarshal(raw, &m); err != nil {
				t.Fatal(err)
			}
			return m
		}
	}
	t.Fatalf("no block %s", id)
	return nil
}

func TestOptimisticSpan(t *testing.T) {
	cases := []struct {
		name   string
		action string
		subj   string
		values map[string]any
		want   map[string]any
	}{
		{"both ends", "drag", "A", map[string]any{"start": "2026-12-03", "end": "2026-12-06"},
			map[string]any{"start": "2026-12-03", "end": "2026-12-06", "progress": 0.5}},
		{"end only", "drag", "A", map[string]any{"end": "2026-12-09"},
			map[string]any{"start": "2026-12-01", "end": "2026-12-09", "progress": 0.5}},
		{"non-string ignored", "drag", "A", map[string]any{"start": 3, "end": "2026-12-05"},
			map[string]any{"start": "2026-12-01", "end": "2026-12-05", "progress": 0.5}},
		{"neither value", "drag", "A", map[string]any{"start": 3}, nil},
		{"end before start", "drag", "A", map[string]any{"end": "2026-11-01"}, nil},
		{"not a date", "drag", "A", map[string]any{"start": "soon"}, nil},
		{"missing block", "drag", "Z", map[string]any{"start": "2026-12-02"}, nil},
		{"no span", "drag", "N", map[string]any{"start": "2026-12-02"}, nil},
		{"no kind", "plain", "A", map[string]any{"start": "2026-12-02"}, nil},
		{"unknown action", "nope", "A", map[string]any{"start": "2026-12-02"}, nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			in := spanPage()
			out, ok := vocab.Optimistic(in, &halyard.Submit{Action: tc.action, Subject: tc.subj, Values: tc.values})
			if tc.want == nil {
				if ok {
					t.Fatalf("applied: %v", spanOf(t, out, tc.subj))
				}
				return
			}
			if !ok {
				t.Fatal("not applied")
			}
			got, _ := json.Marshal(spanOf(t, out, "A"))
			want, _ := json.Marshal(tc.want)
			if string(got) != string(want) {
				t.Errorf("got %s want %s", got, want)
			}
			if orig, _ := json.Marshal(spanOf(t, in, "A")); string(orig) == string(got) {
				t.Error("input page changed")
			}
		})
	}
}

func TestOptimisticFallsBackToCore(t *testing.T) {
	out, ok := vocab.Optimistic(spanPage(), &halyard.Submit{Action: "edit", Subject: "A", Values: map[string]any{"priority": "low"}})
	if !ok || vocab.DecodeBlock(&out.Blocks[0]).Fields[0].Value != "low" {
		t.Fatalf("core set not applied: %v", ok)
	}
}

func TestDisplay(t *testing.T) {
	cases := []struct {
		name    string
		pending []halyard.Submit
		start   string
		end     string
	}{
		{"none", nil, "2026-12-01", "2026-12-04"},
		{"in order", []halyard.Submit{
			{Action: "drag", Subject: "A", Values: map[string]any{"start": "2026-12-02", "end": "2026-12-05"}},
			{Action: "drag", Subject: "A", Values: map[string]any{"start": "2026-12-03", "end": "2026-12-06"}},
		}, "2026-12-03", "2026-12-06"},
		{"skips one that does not apply", []halyard.Submit{
			{Action: "drag", Subject: "Z", Values: map[string]any{"start": "2026-12-09"}},
			{Action: "drag", Subject: "A", Values: map[string]any{"end": "2026-12-08"}},
		}, "2026-12-01", "2026-12-08"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			in := spanPage()
			got := spanOf(t, vocab.Display(in, tc.pending), "A")
			if got["start"] != tc.start || got["end"] != tc.end {
				t.Errorf("got %v", got)
			}
			if spanOf(t, in, "A")["start"] != "2026-12-01" {
				t.Error("confirmed page changed")
			}
		})
	}
}

func TestOptimisticSpanKeepsPlanAndMarkers(t *testing.T) {
	in := spanPage()
	in.Blocks[0].Props["plan"] = map[string]any{"start": "2026-12-01", "end": "2026-12-03"}
	in.Blocks[0].Props["markers"] = []any{map[string]any{"at": "2026-12-03", "label": "Commit"}}
	out, ok := vocab.Optimistic(in, &halyard.Submit{Action: "drag", Subject: "A", Values: map[string]any{"start": "2026-12-05", "end": "2026-12-08"}})
	if !ok {
		t.Fatal("not applied")
	}
	got, _ := json.Marshal([]any{out.Blocks[0].Props["plan"], out.Blocks[0].Props["markers"]})
	want := `[{"end":"2026-12-03","start":"2026-12-01"},[{"at":"2026-12-03","label":"Commit"}]]`
	if string(got) != want {
		t.Errorf("plan and markers = %s, want %s", got, want)
	}
}
