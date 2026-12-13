package vocab

import (
	"errors"
	"strings"
	"testing"
	"time"
)

func zone(t *testing.T, name string) *time.Location {
	t.Helper()
	loc, err := time.LoadLocation(name)
	if err != nil {
		t.Skipf("no zone %s: %v", name, err)
	}
	return loc
}

func TestParseLocal(t *testing.T) {
	ams := zone(t, "Europe/Amsterdam")
	ktm := zone(t, "Asia/Kathmandu")
	lhw := zone(t, "Australia/Lord_Howe")
	cases := []struct {
		name, v string
		loc     *time.Location
		want    string // UTC, or "" for an error
		err     error
	}{
		{"winter", "2026-12-03T15:00", ams, "2026-12-03T14:00:00Z", nil},
		{"summer", "2026-07-01T09:30", ams, "2026-07-01T07:30:00Z", nil},
		{"before the gap", "2026-03-29T01:59", ams, "2026-03-29T00:59:00Z", nil},
		{"in the gap", "2026-03-29T02:30", ams, "", ErrGap},
		{"after the gap", "2026-03-29T03:00", ams, "2026-03-29T01:00:00Z", nil},
		{"a repeated time is the earlier", "2026-10-25T02:30", ams, "2026-10-25T00:30:00Z", nil},
		{"after the overlap", "2026-10-25T03:00", ams, "2026-10-25T02:00:00Z", nil},
		{"quarter-hour offset", "2026-12-03T12:00", ktm, "2026-12-03T06:15:00Z", nil},
		{"half-hour gap", "2026-10-04T02:15", lhw, "", ErrGap},
		{"half-hour overlap", "2026-04-05T01:45", lhw, "2026-04-04T14:45:00Z", nil},
		{"UTC", "2026-12-03T15:00", time.UTC, "2026-12-03T15:00:00Z", nil},
		{"seconds", "2026-12-03T15:00:00", ams, "", ErrLocal},
		{"space", "2026-12-03 15:00", ams, "", ErrLocal},
		{"offset", "2026-12-03T15:00Z", ams, "", ErrLocal},
		{"no such day", "2026-02-30T15:00", ams, "", ErrLocal},
		{"hour 24", "2026-12-03T24:00", ams, "", ErrLocal},
		{"empty", "", ams, "", ErrLocal},
		{"padded", " 2026-12-03T15:0", ams, "", ErrLocal},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := ParseLocal(c.v, c.loc, time.Time{})
			if c.err != nil {
				if !errors.Is(err, c.err) {
					t.Fatalf("err %v, want %v", err, c.err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if s := got.UTC().Format(time.RFC3339); s != c.want {
				t.Errorf("got %s, want %s", s, c.want)
			}
			if c.loc != time.UTC && FormatLocal(got, c.loc) != c.v {
				t.Errorf("FormatLocal gives %s", FormatLocal(got, c.loc))
			}
		})
	}
}

// A value the user left alone keeps the stored instant: its seconds, and
// the later of a repeated hour.
func TestParseLocalKeepsPrev(t *testing.T) {
	ams := zone(t, "Europe/Amsterdam")
	later := time.Date(2026, 10, 25, 1, 30, 15, 0, time.UTC) // 02:30:15 CET, the second 02:30
	v := FormatLocal(later, ams)
	if v != "2026-10-25T02:30" {
		t.Fatalf("FormatLocal = %s", v)
	}
	got, err := ParseLocal(v, ams, later)
	if err != nil || !got.Equal(later) {
		t.Errorf("got %v %v, want %v", got, err, later)
	}
	got, err = ParseLocal("2026-10-25T02:31", ams, later)
	if err != nil || !got.Equal(time.Date(2026, 10, 25, 0, 31, 0, 0, time.UTC)) {
		t.Errorf("an edited value: got %v %v", got, err)
	}
}

func TestParseColor(t *testing.T) {
	for in, want := range map[string]string{"#3366CC": "#3366cc", "#abcdef": "#abcdef"} {
		if got, err := ParseColor(in); err != nil || got != want {
			t.Errorf("%s: got %q %v", in, got, err)
		}
	}
	for _, in := range []string{"", "#fff", "3366cc", "#3366cc ", "#3366cg", "red", "#3366cc\n"} {
		if _, err := ParseColor(in); !errors.Is(err, ErrColor) {
			t.Errorf("%q: no error", in)
		}
	}
}

func TestParseHostile(t *testing.T) {
	ams := zone(t, "Europe/Amsterdam")
	big := strings.Repeat("2026-12-03T15:00", 1<<16)
	for _, v := range []string{"2026-12-03T15:0\u2028", "2026-12-03\u0085T15:00", "２026-12-03T15:00", big, "2026-12-03T15:00\n"} {
		if _, err := ParseLocal(v, ams, time.Time{}); !errors.Is(err, ErrLocal) {
			t.Errorf("%.20q: err %v", v, err)
		}
		if _, err := ParseColor(v); !errors.Is(err, ErrColor) {
			t.Errorf("%.20q: colour accepted", v)
		}
	}
	for _, v := range []string{"#2f6fe\u2028", "#2f6feb\u0085", "#２f6feb", "#" + strings.Repeat("a", 1<<20)} {
		if _, err := ParseColor(v); !errors.Is(err, ErrColor) {
			t.Errorf("%.20q: colour accepted", v)
		}
	}
	if _, err := ParseLocal("2026-12-03T15:00", nil, time.Time{}); !errors.Is(err, ErrZone) {
		t.Errorf("nil zone: err %v", err)
	}
	// Samoa skipped 30 December 2011.
	if _, err := ParseLocal("2011-12-30T12:00", zone(t, "Pacific/Apia"), time.Time{}); !errors.Is(err, ErrGap) {
		t.Errorf("skipped day: err %v", err)
	}
}

func TestParseOrder(t *testing.T) {
	choices := []string{"a", "b", "c"}
	for in, want := range map[string][]string{
		"":        {},
		"  ":      {},
		"c,a,b":   {"c", "a", "b"},
		" b , a ": {"b", "a"},
		"a":       {"a"},
		"b,c":     {"b", "c"},
	} {
		got, err := ParseOrder(in, choices)
		if err != nil || strings.Join(got, "|") != strings.Join(want, "|") || got == nil {
			t.Errorf("%q: got %q %v", in, got, err)
		}
		if err == nil && FormatOrder(got) != strings.Join(want, ",") {
			t.Errorf("%q: format %q", in, FormatOrder(got))
		}
	}
	for _, in := range []string{"a,a", "a,d", "a,,b", ",", "a,b,c,", "A", "a;b", "a,b,c,a", strings.Repeat("a,", 1<<20)} {
		if _, err := ParseOrder(in, choices); !errors.Is(err, ErrOrder) {
			t.Errorf("%.20q: no error", in)
		}
	}
	if _, err := ParseOrder("a", nil); !errors.Is(err, ErrOrder) {
		t.Error("no choices: a value accepted")
	}
}

func TestParseRadio(t *testing.T) {
	choices := []string{"a", "b"}
	// Unicode white space around the value, U+2028 included, is dropped.
	for in, want := range map[string]string{"": "", "  ": "", "a": "a", " b ": "b", "\u2028a": "a"} {
		if got, err := ParseRadio(in, choices); err != nil || got != want {
			t.Errorf("%q: got %q %v", in, got, err)
		}
	}
	for _, in := range []string{"c", "a,b", "A", "a\u0000", strings.Repeat("a", 100000)} {
		if _, err := ParseRadio(in, choices); !errors.Is(err, ErrRadio) {
			t.Errorf("%q: got %v, want ErrRadio", in, err)
		}
	}
	if _, err := ParseRadio("a", nil); !errors.Is(err, ErrRadio) {
		t.Errorf("nil choices: got %v", err)
	}
}

func TestCheckKeys(t *testing.T) {
	many := strings.Split(strings.Repeat("é", MaxKeys), "")
	long := strings.Repeat("😀", MaxKeyLength)
	for _, in := range [][]string{nil, {"é", "ç", "qu", "<b>"}, {long}, many} {
		if err := CheckKeys(in); err != nil {
			t.Errorf("%q: %v", in, err)
		}
	}
	for _, v := range []string{"", " ", "a b", "\u00a0", "\n", "\x00", "\x1b[m", "\u200b", "\u202e", "\u00ad", "\u2028", "\xff", long + "a"} {
		if err := CheckKeys([]string{"a", v}); !errors.Is(err, ErrKeys) {
			t.Errorf("%q: got %v, want ErrKeys", v, err)
		}
	}
	if err := CheckKeys(append(many, "a")); !errors.Is(err, ErrKeys) {
		t.Errorf("too many: got %v", err)
	}
}
