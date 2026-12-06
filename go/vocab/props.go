package vocab

import (
	"errors"
	"time"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
)

// BlockProps is what a client draws of a block of this vocabulary or the
// baseline. It merges the props of every block type, so a lens can draw
// any of them the same way.
type BlockProps struct {
	// Type is the canonical type name.
	Type string
	// Known is false for a type outside this vocabulary and the baseline,
	// and for props that fail to decode. Draw the block as unsupported.
	Known    bool
	Key      string
	Tone     string
	Badges   []string
	Fields   []baseline.Field
	Text     string
	Markdown string
	// Span is set for a bar.
	Span *Span
	// Category is set for a card that has one.
	Category *Category
	Problems []manifest.Problem
}

// DecodeBlock decodes the props of b against its type.
func DecodeBlock(b *halyard.Block) BlockProps {
	out := BlockProps{Type: b.Type, Tone: ToneNeutral}
	props := map[string]any(b.Props)
	switch out.Type {
	case TypeEntry:
		v, ps, ok := baseline.DecodeEntryV1(props)
		out.Fields, out.Text, out.Problems, out.Known = v.Fields, v.Text, ps, ok
	case TypeCardV1:
		v, ps, ok := DecodeCardV1(props)
		out.Key, out.Tone, out.Badges, out.Fields, out.Text, out.Category = v.Key, v.Tone, v.Badges, v.Fields, v.Text, v.Category
		out.Problems, out.Known = ps, ok
	case TypeBarV1:
		v, ps, ok := DecodeBarV1(props)
		out.Key, out.Tone, out.Fields, out.Text, out.Problems, out.Known = v.Key, v.Tone, v.Fields, v.Text, ps, ok
		if ok {
			out.Span = &v.Span
		}
	case TypeRowV1:
		v, ps, ok := DecodeRowV1(props)
		out.Key, out.Tone, out.Badges, out.Fields, out.Text = v.Key, v.Tone, v.Badges, v.Fields, v.Text
		out.Problems, out.Known = ps, ok
	case TypeHeaderV1:
		v, ps, ok := DecodeHeaderV1(props)
		out.Key, out.Tone, out.Badges, out.Fields, out.Text = v.Key, v.Tone, v.Badges, v.Fields, v.Text
		out.Problems, out.Known = ps, ok
	case TypeTextV1:
		v, ps, ok := DecodeTextV1(props)
		out.Text, out.Markdown, out.Problems, out.Known = v.Text, v.Markdown, ps, ok
	}
	return out
}

// MarkupProps is what a client draws of markup of this vocabulary or the
// baseline.
type MarkupProps struct {
	// Type is the canonical kind.
	Type string
	// Known is false for a kind outside this vocabulary and the baseline,
	// and for props that fail to decode.
	Known bool
	Tone  string
	// Count is the number of items the user may see, or -1 when unknown.
	Count int64
	// Span is a group's summary span, when it has one.
	Span     *Span
	Problems []manifest.Problem
}

// DecodeMarkup decodes the props of m against its kind.
func DecodeMarkup(m *halyard.Markup) MarkupProps {
	out := MarkupProps{Type: m.Kind, Tone: ToneNeutral, Count: -1}
	props := map[string]any(m.Props)
	switch out.Type {
	case TypeSection:
		_, out.Problems, out.Known = baseline.DecodeSectionV1(props)
	case TypeLaneV1:
		v, ps, ok := DecodeLaneV1(props)
		out.Tone, out.Count, out.Problems, out.Known = v.Tone, v.Count, ps, ok
	case TypeGroupV1:
		v, ps, ok := DecodeGroupV1(props)
		out.Tone, out.Count, out.Span, out.Problems, out.Known = v.Tone, v.Count, v.Span, ps, ok
	case TypePartV1:
		v, ps, ok := DecodePartV1(props)
		out.Count, out.Problems, out.Known = v.Count, ps, ok
	}
	return out
}

// Period is a span read as times.
type Period struct {
	Start, End  time.Time
	Progress    float64
	HasProgress bool
	// DateOnly is set when both ends are dates. Then End is inclusive.
	DateOnly bool
}

// Period reads the span. It fails when an end is not an ISO 8601 date or
// date-time, the end is before the start, or progress is neither -1 nor
// within 0 to 1.
func (s Span) Period() (Period, error) {
	start, d1, err := parseTime(s.Start)
	if err != nil {
		return Period{}, err
	}
	end, d2, err := parseTime(s.End)
	if err != nil {
		return Period{}, err
	}
	if end.Before(start) {
		return Period{}, errors.New("span end before start")
	}
	p := Period{Start: start, End: end, DateOnly: d1 && d2}
	switch {
	case s.Progress == -1:
	case s.Progress >= 0 && s.Progress <= 1:
		p.Progress, p.HasProgress = s.Progress, true
	default:
		return Period{}, errors.New("span progress outside 0..1")
	}
	return p, nil
}

// Span returns the span of the period, with dates when DateOnly is set.
func (p Period) Span() Span {
	layout := time.RFC3339
	if p.DateOnly {
		layout = time.DateOnly
	}
	s := Span{Start: p.Start.Format(layout), End: p.End.Format(layout), Progress: -1}
	if p.HasProgress {
		s.Progress = p.Progress
	}
	return s
}

func parseTime(s string) (time.Time, bool, error) {
	if t, err := time.Parse(time.DateOnly, s); err == nil {
		return t, true, nil
	}
	t, err := time.Parse(time.RFC3339, s)
	return t, false, err
}

// BlockPeriod returns the period of a bar, or false when the block has no
// valid span.
func BlockPeriod(b *halyard.Block) (Period, bool) {
	bp := DecodeBlock(b)
	if bp.Span == nil {
		return Period{}, false
	}
	p, err := bp.Span.Period()
	return p, err == nil
}

// MarkupPeriod returns the summary period of a group, or false when it has
// no valid span.
func MarkupPeriod(m *halyard.Markup) (Period, bool) {
	mp := DecodeMarkup(m)
	if mp.Span == nil {
		return Period{}, false
	}
	p, err := mp.Span.Period()
	return p, err == nil
}

// PageColumns returns the columns of a table page. It fails when there are
// none.
func PageColumns(p *halyard.Page) ([]Column, bool) {
	v, _, _ := DecodeTableV1(map[string]any(p.Props))
	return v.Columns, len(v.Columns) > 0
}

// ActionDrag returns the drag data of a drag gesture action, from
// Action.props.drag. A missing axis or mode takes its default. It fails when
// there is no drag object or the mode is unknown.
func ActionDrag(a *halyard.Action) (Drag, bool) {
	raw, ok := a.Props["drag"].(map[string]any)
	if !ok {
		return Drag{}, false
	}
	d := DragFromValue(raw)
	if _, has := raw["axis"]; !has {
		d.Axis = "time"
	}
	if _, has := raw["mode"]; !has {
		d.Mode = DragModeMove
	}
	switch d.Mode {
	case DragModeMove, DragModeStart, DragModeEnd:
		return d, true
	}
	return Drag{}, false
}

// OrderManual is the props.order value of a drop action that orders blocks
// by hand (vocabulary 3).
const OrderManual = "manual"

// ManualOrder reports whether a is a drop gesture action that orders blocks
// by hand: its props.order is "manual" (vocabulary 3). The client sends the
// value before with the drop.
func ManualOrder(a *halyard.Action) bool {
	o, _ := a.Props["order"].(string)
	return a.Scope.Level == halyard.LevelGesture && a.Scope.Gesture == halyard.GestureDrop && o == OrderManual
}
