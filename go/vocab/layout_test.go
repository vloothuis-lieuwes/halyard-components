package vocab

import (
	"encoding/json"
	"slices"
	"testing"
)

func raw(t *testing.T, s string) any {
	t.Helper()
	var v any
	if err := json.Unmarshal([]byte(s), &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func TestClassOf(t *testing.T) {
	var got []SizeClass
	for _, w := range []int{44, 45, 74, 75, 105, 149, 150, 400} {
		got = append(got, ClassOfColumns(w))
	}
	if want := []SizeClass{Slim, Compact, Compact, Medium, Expanded, Expanded, Wide, Wide}; !slices.Equal(got, want) {
		t.Fatalf("columns %v, want %v", got, want)
	}
	if ClassOfPixels(359) != Slim || ClassOfPixels(720) != Medium || ClassOfPixels(1200) != Wide {
		t.Fatal("pixels")
	}
}

func TestResolveClass(t *testing.T) {
	cols := raw(t, `{"compact": 1, "expanded": 3}`)
	var got []int
	for c := Slim; c <= Wide; c++ {
		got = append(got, CountFor(cols, c))
	}
	if !slices.Equal(got, []int{1, 1, 1, 3, 3}) {
		t.Fatalf("got %v", got)
	}
	cases := []struct {
		raw  string
		c    SizeClass
		want int
	}{
		{`4`, Slim, 4},
		{`{"medium": 2}`, Slim, 2},
		{`{"huge": 9, "compact": 1000000, "slim": 2}`, Wide, 2},
		{`1e308`, Wide, 1},
		{`2.5`, Wide, 1},
		{`{"wide": 0}`, Wide, 1},
		{`"3"`, Wide, 1},
		{`null`, Wide, 1},
		{`[3]`, Wide, 1},
	}
	for _, c := range cases {
		if got := CountFor(raw(t, c.raw), c.c); got != c.want {
			t.Errorf("%s at %d: got %d, want %d", c.raw, c.c, got, c.want)
		}
	}
	axes := raw(t, `{"slim": "column", "medium": "row"}`)
	if a, _ := ResolveClass(axes, Compact, Axis); a != "column" {
		t.Errorf("compact axis %q", a)
	}
	if a, _ := ResolveClass(axes, Wide, Axis); a != "row" {
		t.Errorf("wide axis %q", a)
	}
	if _, ok := ResolveClass(raw(t, `"diagonal"`), Wide, Axis); ok {
		t.Error("diagonal resolved")
	}
}

func TestGridAndSplit(t *testing.T) {
	if n := GridColumns(raw(t, `{"compact": 1, "expanded": 3}`), 130); n != 3 {
		t.Errorf("130 columns: %d", n)
	}
	if n := GridColumns(raw(t, `12`), 70); n != 3 {
		t.Errorf("70 columns of 12: %d", n)
	}
	if n := GridColumns(raw(t, `3`), 10); n != 1 {
		t.Errorf("10 columns: %d", n)
	}
	if n := GridColumnsPixels(raw(t, `{"slim": 1, "compact": 2}`), 350); n != 1 {
		t.Errorf("350 px: %d", n)
	}
	if !SplitSideBySide(ClassOfPixels(1400)) || SplitSideBySide(ClassOfPixels(720)) {
		t.Error("split")
	}
}

func TestSlots(t *testing.T) {
	if got := Slots(1400, []any{3.0, 1.0}); !slices.Equal(got, []int{1050, 350}) {
		t.Errorf("got %v", got)
	}
	if got := Slots(100, []any{1.0, 1.0, 1.0}); !slices.Equal(got, []int{33, 33, 34}) {
		t.Errorf("got %v", got)
	}
	if got := Slots(100, []any{0.0, 1e9}); !slices.Equal(got, []int{50, 50}) {
		t.Errorf("got %v", got)
	}
	if Slots(100, nil) != nil {
		t.Error("empty")
	}
}
