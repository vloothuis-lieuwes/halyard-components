package vocab_test

import (
	"fmt"
	"testing"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func TestBarPlan(t *testing.T) {
	dates := vocab.Span{Start: "2026-12-04", End: "2026-12-10", Progress: -1}
	times := vocab.Span{Start: "2026-12-04T09:00:00Z", End: "2026-12-04T17:00:00Z", Progress: -1}
	for _, tc := range []struct {
		name string
		span vocab.Span
		plan *vocab.Span
		ok   bool
	}{
		{"none", dates, nil, false},
		{"dates", dates, &vocab.Span{Start: "2026-12-04", End: "2026-12-08", Progress: -1}, true},
		{"progress ignored", dates, &vocab.Span{Start: "2026-12-04", End: "2026-12-08", Progress: 7}, true},
		{"end before start", dates, &vocab.Span{Start: "2026-12-08", End: "2026-12-04", Progress: -1}, false},
		{"not a date", dates, &vocab.Span{Start: "soon", End: "2026-12-08", Progress: -1}, false},
		{"bad day", dates, &vocab.Span{Start: "2026-02-30", End: "2026-03-08", Progress: -1}, false},
		{"times on a bar of dates", dates, &times, false},
		{"dates on a bar of times", times, &vocab.Span{Start: "2026-12-04", End: "2026-12-08", Progress: -1}, false},
		{"times", times, &vocab.Span{Start: "2026-12-04T08:00:00Z", End: "2026-12-04T12:00:00Z", Progress: -1}, true},
		{"bad bar span", vocab.Span{Start: "x", End: "y", Progress: -1}, &vocab.Span{Start: "2026-12-04", End: "2026-12-08", Progress: -1}, false},
	} {
		if _, ok := vocab.BarPlan(vocab.RecordV1{Span: &tc.span, Plan: tc.plan}); ok != tc.ok {
			t.Errorf("%s: ok = %v, want %v", tc.name, ok, tc.ok)
		}
	}
}

func TestBarMarkers(t *testing.T) {
	ms := []vocab.Marker{
		{At: "2026-12-09", Label: "Commit"},
		{At: "2026-12-09T15:30:00+01:00", Label: "Demo"},
		{At: "javascript:alert(1)", Label: "bad"},
		{At: "2026-13-01", Label: "bad month"},
		{At: "", Label: "empty"},
	}
	got := vocab.BarMarkers(vocab.RecordV1{Markers: ms})
	if len(got) != 2 || got[0].Label != "Commit" || got[1].Label != "Demo" {
		t.Fatalf("got %+v", got)
	}
	if !got[0].DateOnly || got[0].At.Format("2006-01-02") != "2026-12-10" || got[0].Day.Format("2006-01-02") != "2026-12-09" {
		t.Errorf("date marker = %+v, want the end of Dec 9", got[0])
	}
	if got[1].DateOnly || got[1].At.UTC().Format("15:04") != "14:30" {
		t.Errorf("date-time marker = %+v", got[1])
	}
	var many []vocab.Marker
	for i := range 30 {
		many = append(many, vocab.Marker{At: fmt.Sprintf("2026-12-%02d", i%28+1)})
	}
	if n := len(vocab.BarMarkers(vocab.RecordV1{Markers: many})); n != vocab.MaxMarkers {
		t.Errorf("drew %d markers, want %d", n, vocab.MaxMarkers)
	}
}
