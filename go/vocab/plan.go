package vocab

import "time"

// MaxMarkers is the number of markers a client draws per bar (vocabulary
// section 13).
const MaxMarkers = 20

// BarPlan returns the plan of a record as a period, or false when the
// record has no valid span, the plan is not a valid span, or one has dates and
// the other date-times (vocabulary section 2). The plan's progress is
// ignored.
func BarPlan(b RecordV1) (Period, bool) {
	if b.Plan == nil || b.Span == nil {
		return Period{}, false
	}
	bp, err := b.Span.Period()
	if err != nil {
		return Period{}, false
	}
	s := *b.Plan
	s.Progress = -1
	p, err := s.Period()
	if err != nil || p.DateOnly != bp.DateOnly {
		return Period{}, false
	}
	return p, true
}

// PlacedMarker is a marker with its moment read.
type PlacedMarker struct {
	Marker
	// At is the moment the marker stands at: the end of the day for a
	// date, else the date-time.
	At time.Time
	// Day is the day of a date marker, or the date-time.
	Day time.Time
	// DateOnly is set when at is a date.
	DateOnly bool
}

// BarMarkers returns the markers of a record that a client draws: of the
// first MaxMarkers, those whose at is an ISO 8601 date or date-time.
func BarMarkers(b RecordV1) []PlacedMarker {
	ms := b.Markers
	if len(ms) > MaxMarkers {
		ms = ms[:MaxMarkers]
	}
	var out []PlacedMarker
	for _, m := range ms {
		t, dateOnly, err := parseTime(m.At)
		if err != nil {
			continue
		}
		at := t
		if dateOnly {
			at = t.AddDate(0, 0, 1)
		}
		out = append(out, PlacedMarker{Marker: m, At: at, Day: t, DateOnly: dateOnly})
	}
	return out
}
