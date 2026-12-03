package vocab

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"time"

	halyard "github.com/sourcehaven-bv/halyard/go"
)

// Tone returns props.tone, or ToneNeutral when absent or unknown.
func Tone(p halyard.Props) string {
	s, _ := p[PropTone].(string)
	switch s {
	case ToneAttention, ToneActive, ToneWaiting, ToneDone:
		return s
	}
	return ToneNeutral
}

// Badges returns props.badges, skipping entries that are not strings.
func Badges(p halyard.Props) []string {
	var out []string
	switch v := p[PropBadges].(type) {
	case []string:
		return v
	case []any:
		for _, b := range v {
			if s, ok := b.(string); ok {
				out = append(out, s)
			}
		}
	}
	return out
}

// Key returns props.key.
func Key(p halyard.Props) string { s, _ := p[PropKey].(string); return s }

// Markdown returns props.markdown.
func Markdown(p halyard.Props) string { s, _ := p[PropMarkdown].(string); return s }

// Count returns props.count when it is a non-negative whole number.
func Count(p halyard.Props) (int, bool) {
	switch v := p[PropCount].(type) {
	case int:
		return v, v >= 0
	case int64:
		return int(v), v >= 0
	case float64:
		if v >= 0 && v == math.Trunc(v) && v <= math.MaxInt32 {
			return int(v), true
		}
	case json.Number:
		n, err := v.Int64()
		return int(n), err == nil && n >= 0
	}
	return 0, false
}

// Span is a time span facet (section 3). End is inclusive for dates.
type Span struct {
	Start       time.Time
	End         time.Time
	Progress    float64
	HasProgress bool
	DateOnly    bool
}

type wireSpan struct {
	Start    string   `json:"start"`
	End      string   `json:"end"`
	Progress *float64 `json:"progress,omitempty"`
}

// MarshalJSON writes the wire form, with dates when DateOnly is set.
func (s Span) MarshalJSON() ([]byte, error) {
	layout := time.RFC3339
	if s.DateOnly {
		layout = time.DateOnly
	}
	w := wireSpan{Start: s.Start.Format(layout), End: s.End.Format(layout)}
	if s.HasProgress {
		p := s.Progress
		w.Progress = &p
	}
	return json.Marshal(w)
}

// UnmarshalJSON reads and validates the wire form.
func (s *Span) UnmarshalJSON(b []byte) error {
	var w wireSpan
	if err := json.Unmarshal(b, &w); err != nil {
		return err
	}
	start, d1, err := parseTime(w.Start)
	if err != nil {
		return fmt.Errorf("span start: %w", err)
	}
	end, d2, err := parseTime(w.End)
	if err != nil {
		return fmt.Errorf("span end: %w", err)
	}
	if end.Before(start) {
		return errors.New("span end before start")
	}
	*s = Span{Start: start, End: end, DateOnly: d1 && d2}
	if w.Progress != nil {
		if *w.Progress < 0 || *w.Progress > 1 {
			return errors.New("span progress outside 0..1")
		}
		s.Progress, s.HasProgress = *w.Progress, true
	}
	return nil
}

func parseTime(s string) (time.Time, bool, error) {
	if t, err := time.Parse(time.DateOnly, s); err == nil {
		return t, true, nil
	}
	t, err := time.Parse(time.RFC3339, s)
	return t, false, err
}

// ParseSpan reads a span from a facet or prop value.
func ParseSpan(v any) (Span, bool) {
	var s Span
	return s, v != nil && decode(v, &s)
}

// BlockSpan returns the block's span facet.
func BlockSpan(b *halyard.Block) (Span, bool) { return ParseSpan(b.Facets[FacetSpan]) }

// MarkupSpan returns the span of markup, such as a timeline group's summary.
// Markup has no facets in the core, so the span sits in props.span.
func MarkupSpan(m *halyard.Markup) (Span, bool) { return ParseSpan(m.Props[PropSpan]) }

// CategoryFacet is the category facet of a card.
type CategoryFacet struct {
	Axis  string `json:"axis"`
	Value string `json:"value"`
}

// Category returns the block's category facet.
func Category(b *halyard.Block) (CategoryFacet, bool) {
	var c CategoryFacet
	v, ok := b.Facets[FacetCat]
	return c, ok && decode(v, &c) && c.Axis != ""
}

// Column is one table column.
type Column struct {
	Field string `json:"field"`
	Label string `json:"label"`
	Align string `json:"align,omitempty"`
}

// Columns returns Page.facets.columns. It fails when the list is absent,
// empty or holds a column without a field.
func Columns(p *halyard.Page) ([]Column, bool) {
	var cs []Column
	v, ok := p.Facets[FacetColumns]
	if !ok || !decode(v, &cs) || len(cs) == 0 {
		return nil, false
	}
	for _, c := range cs {
		if c.Field == "" {
			return nil, false
		}
	}
	return cs, true
}

// DragFacet is the drag facet of a drag gesture action.
type DragFacet struct {
	Axis string `json:"axis"`
	Mode string `json:"mode"`
}

// Drag returns the action's drag facet. Mode defaults to DragMove.
func Drag(a *halyard.Action) (DragFacet, bool) {
	var d DragFacet
	v, ok := a.Facets[FacetDrag]
	if !ok || !decode(v, &d) {
		return d, false
	}
	if d.Mode == "" {
		d.Mode = DragMove
	}
	return d, d.Mode == DragMove || d.Mode == DragStart || d.Mode == DragEnd
}

func decode(v, out any) bool {
	b, err := json.Marshal(v)
	if err != nil {
		return false
	}
	return json.Unmarshal(b, out) == nil
}
