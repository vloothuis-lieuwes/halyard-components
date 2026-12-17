package vocab

import (
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// App input types of this vocabulary (vocabulary 18, core 6.5).
const (
	// InputColor holds a colour as #rrggbb.
	InputColor = Name + ".color"
	// InputDatetime holds a wall-clock time YYYY-MM-DDTHH:MM in the
	// user's time zone.
	InputDatetime = Name + ".datetime"
	// InputLayout describes a group of ordered areas with responsive spans.
	InputLayout = Name + ".layout"
	// InputOrder holds choice values in an order, joined by commas.
	InputOrder = Name + ".order"
	// InputRadio holds one choice value, with every choice in view.
	InputRadio = Name + ".radio"
	// InputKeys holds one line of text. Its choices are characters that a
	// client can insert with a button.
	InputKeys = Name + ".keys"
)

// Patterns a server sends as the pattern hint of the app input types, so
// a client that draws them as text can check them (vocabulary 18).
const (
	ColorPattern    = "#[0-9a-fA-F]{6}"
	DatetimePattern = "[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}"
)

// LocalLayout is the time layout of an InputDatetime value.
const LocalLayout = "2006-01-02T15:04"

var colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// ErrColor is returned for a value that is not #rrggbb.
var ErrColor = errors.New("vocab: not a colour #rrggbb")

// ParseColor checks an InputColor value and returns it in lower case.
func ParseColor(v string) (string, error) {
	if !colorRe.MatchString(v) {
		return "", ErrColor
	}
	return strings.ToLower(v), nil
}

// Errors of ParseLocal.
var (
	// ErrLocal is returned for a value that is not YYYY-MM-DDTHH:MM.
	ErrLocal = errors.New("vocab: not a date and time YYYY-MM-DDTHH:MM")
	// ErrGap is returned for a time the clocks skip in the zone, such as
	// 02:30 on the night they go forward.
	ErrGap = errors.New("vocab: the time does not exist in the time zone")
	// ErrZone is returned when the location is nil.
	ErrZone = errors.New("vocab: no time zone")
)

// FormatLocal returns t as an InputDatetime value: its wall-clock time in
// loc, to the minute. loc must not be nil.
func FormatLocal(t time.Time, loc *time.Location) string {
	return t.In(loc).Format(LocalLayout)
}

// ParseLocal reads an InputDatetime value as a time in loc.
//
// When prev is not zero and v equals FormatLocal(prev, loc), it returns
// prev, so a value the user left alone keeps its seconds and the instant
// of a repeated hour. A time the clocks skip gives ErrGap; the server
// refuses it rather than move it. A time that occurs twice, when the
// clocks go back, gives the earlier instant. Any year 0000 to 9999 is
// read, in the offsets the zone database gives it; a server that needs a
// narrower range checks it itself.
func ParseLocal(v string, loc *time.Location, prev time.Time) (time.Time, error) {
	if loc == nil {
		return time.Time{}, ErrZone
	}
	if len(v) != len(LocalLayout) {
		return time.Time{}, ErrLocal
	}
	wall, err := time.ParseInLocation(LocalLayout, v, time.UTC)
	if err != nil || wall.Format(LocalLayout) != v {
		return time.Time{}, ErrLocal
	}
	if !prev.IsZero() && FormatLocal(prev, loc) == v {
		return prev, nil
	}
	// The offsets a day before and after cover one transition within a
	// day of the time. Each gives a candidate instant; it counts when the
	// zone has that offset at that instant. A zone with two transitions
	// within a day of each other, which the database does not hold today,
	// could give a wrong gap.
	offset := func(t time.Time) time.Duration {
		_, s := t.In(loc).Zone()
		return time.Duration(s) * time.Second
	}
	var found []time.Time
	for _, o := range []time.Duration{offset(wall.Add(-24 * time.Hour)), offset(wall.Add(24 * time.Hour))} {
		t := wall.Add(-o)
		if offset(t) == o && !containsTime(found, t) {
			found = append(found, t)
		}
	}
	switch len(found) {
	case 0:
		return time.Time{}, ErrGap
	case 2:
		if found[1].Before(found[0]) {
			found[0] = found[1]
		}
	}
	return found[0].In(loc), nil
}

func containsTime(ts []time.Time, t time.Time) bool {
	for _, x := range ts {
		if x.Equal(t) {
			return true
		}
	}
	return false
}

// ErrOrder is returned for an InputOrder value that names a value that is
// not a choice, names one twice, or has an empty entry.
var ErrOrder = errors.New("vocab: not an order of the choices")

// ParseOrder reads an InputOrder value: choice values joined by ",", in
// the order the user placed them. Spaces around each value are ignored. An
// empty or blank value gives no values. It returns ErrOrder when a value
// is not in choices, appears twice, or is empty, as in "a,,b". It allows
// a value that places only some of the choices; a server that needs all
// of them checks the length.
func ParseOrder(v string, choices []string) ([]string, error) {
	if strings.TrimSpace(v) == "" {
		return []string{}, nil
	}
	// More entries than choices cannot be an order; refuse before splitting.
	if strings.Count(v, ",") >= len(choices) {
		return nil, ErrOrder
	}
	known := make(map[string]bool, len(choices))
	for _, c := range choices {
		known[c] = true
	}
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	seen := make(map[string]bool, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" || !known[p] || seen[p] {
			return nil, ErrOrder
		}
		seen[p] = true
		out = append(out, p)
	}
	return out, nil
}

// FormatOrder returns values as an InputOrder value.
func FormatOrder(values []string) string {
	return strings.Join(values, ",")
}

// ErrRadio is returned for an InputRadio value that is not a choice value.
var ErrRadio = errors.New("vocab: not one of the choices")

// ParseRadio reads an InputRadio value: one choice value, spaces around it
// ignored. An empty or blank value gives "" and no error; a server that
// needs a choice checks for it. A value that is not in choices gives
// ErrRadio.
func ParseRadio(v string, choices []string) (string, error) {
	v = strings.TrimSpace(v)
	if v == "" {
		return "", nil
	}
	for _, c := range choices {
		if c == v {
			return v, nil
		}
	}
	return "", ErrRadio
}

// Limits of the choices of an InputKeys input (vocabulary 13).
const (
	// MaxKeys is the most entries.
	MaxKeys = 40
	// MaxKeyLength is the most code points of one entry.
	MaxKeyLength = 8
)

// ErrKeys is returned for entries that an InputKeys input may not have.
var ErrKeys = errors.New("vocab: not the entries of a keys input")

// CheckKeys checks the choice values of an InputKeys input: at most MaxKeys
// entries, each of 1 to MaxKeyLength code points without white space,
// control or format characters. It returns ErrKeys when one breaks a limit;
// a client leaves such an entry out. The value the user sends is free text:
// the server checks it as it checks any text.
func CheckKeys(values []string) error {
	if len(values) > MaxKeys {
		return ErrKeys
	}
	for _, v := range values {
		if v == "" || !utf8.ValidString(v) || utf8.RuneCountInString(v) > MaxKeyLength ||
			strings.ContainsFunc(v, func(r rune) bool {
				return unicode.IsSpace(r) || unicode.In(r, unicode.Cc, unicode.Cf)
			}) {
			return ErrKeys
		}
	}
	return nil
}
