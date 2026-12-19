package tuilens

import (
	"fmt"
	"math"
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// timeline draws timeline@1: a label column and a time axis with a bar
// per row. Groups draw their summary span. + and - zoom, [ and ] pan.
// The dependencies of the selected bar show under the chart.
type timeline struct {
	listLens
	from, to time.Time // the page's range
	start    time.Time // the first day on screen
	perCell  int       // days per cell
	deps     map[string][]string
	names    map[string]string
	notes    map[string]string // plan and marker text per bar, for the footer
	axisKey  string
}

const labelW = 28

func newTimeline(env tui.LensEnv) tui.LensView {
	t := &timeline{perCell: 1}
	t.env = env
	t.build = t.rows
	t.head = t.axis
	return t
}

func parseDay(s string) (time.Time, bool) {
	if d, err := time.Parse(time.DateOnly, s); err == nil {
		return d, true
	}
	if d, err := time.Parse(time.RFC3339, s); err == nil {
		y, m, dd := d.Local().Date()
		return time.Date(y, m, dd, 0, 0, 0, 0, time.UTC), true
	}
	return time.Time{}, false
}

func spanDays(s *vocab.Span) (from, to time.Time, ok bool) {
	if s == nil {
		return
	}
	f, ok1 := parseDay(s.Start)
	t, ok2 := parseDay(s.End)
	return f, t, ok1 && ok2 && !t.Before(f)
}

func (t *timeline) rows() []item {
	t.from, t.to = time.Time{}, time.Time{}
	t.deps = map[string][]string{}
	t.names = map[string]string{}
	t.notes = map[string]string{}
	for i := range t.page().Blocks {
		t.names[t.page().Blocks[i].ID] = itemName(&t.page().Blocks[i])
	}
	for _, l := range t.page().Links {
		if l.Kind == vocab.TypeDependsV1 {
			t.deps[l.To] = append(t.deps[l.To], l.From)
		}
	}
	grow := func(f, to time.Time) {
		if t.from.IsZero() || f.Before(t.from) {
			t.from = f
		}
		if to.After(t.to) {
			t.to = to
		}
	}
	var items []item
	var walk func(n *page.Node, depth int)
	walk = func(n *page.Node, depth int) {
		for _, c := range n.Children {
			if c.Markup != nil {
				gp, _, _ := vocab.DecodeGroupV1(c.Markup.Props)
				span := gp.Span
				if f, to, ok := spanDays(span); ok {
					grow(f, to)
				}
				m := c.Markup
				tone := vocab.DecorTone(m.Decor)
				items = append(items, item{id: m.ID, selectable: true, draw: func(w int, sel, _ bool) []string {
					return []string{t.line(stBold.Render(strings.Repeat(" ", depth)+"▸ ")+groupTone(tone)+stBold.Render(m.Name()), span, tone, nil, true, w, sel)}
				}})
				walk(c, depth+1)
				continue
			}
			blk := c.Block
			var span, plan *vocab.Span
			var marks []vocab.PlacedMarker
			tone, key := "", ""
			var color *vocab.Swatch
			if blk.Type == vocab.TypeRecordV1 {
				p, _, _ := vocab.DecodeRecordV1(blk.Props)
				span, tone, key, color = p.Span, vocab.DecorTone(blk.Decor), recordKey(p.Key), vocab.DecorColor(blk.Decor)
				if f, to, ok := spanDays(span); ok {
					grow(f, to)
					if _, ok := vocab.BarPlan(p); ok {
						plan = p.Plan
						if f, to, ok := spanDays(plan); ok {
							grow(f, to)
						}
					}
					marks = vocab.BarMarkers(p)
					for _, m := range marks {
						if d, ok := parseDay(m.Marker.At); ok {
							grow(d, d)
						}
					}
					t.notes[blk.ID] = planNote(span, plan, marks)
				}
			}
			items = append(items, item{id: blk.ID, selectable: true, draw: func(w int, sel, marked bool) []string {
				label := strings.Repeat(" ", depth+1)
				if marked {
					label = strings.Repeat(" ", depth) + stMarked.Render("◆")
				} else if toneIcon(tone) != "" {
					label = strings.Repeat(" ", depth) + toneDot(tone)
				}
				if key != "" {
					label += stKey.Render(one(key)) + " "
				}
				return []string{t.barLine(label+itemName(blk), span, plan, marks, tone, color, w, sel)}
			}})
		}
	}
	walk(t.root(), 0)
	if t.start.IsZero() || t.start.Before(t.from.AddDate(0, 0, -365)) || t.start.After(t.to) {
		t.start = t.from
	}
	return items
}

// groupTone is the icon of a group's tone and a space, or "" for neutral.
func groupTone(tone string) string {
	if toneIcon(tone) == "" {
		return ""
	}
	return toneDot(tone) + " "
}

func (t *timeline) cells(width int) int { return max(10, width-labelW-3) }

// line draws a row: its label, then its span on the axis.
func (t *timeline) line(label string, span *vocab.Span, tone string, color *vocab.Swatch, group bool, width int, sel bool) string {
	return t.barLine0(label, span, nil, nil, tone, color, group, width, sel)
}

// barLine draws a bar's row: the plan as ░ around the bar, the part of
// the bar outside the plan as ▒ (overrun), and each marker as ▼ in its
// tone's colour (vocabulary 2).
func (t *timeline) barLine(label string, span, plan *vocab.Span, marks []vocab.PlacedMarker, tone string, color *vocab.Swatch, width int, sel bool) string {
	return t.barLine0(label, span, plan, marks, tone, color, false, width, sel)
}

// cell is the axis cell of day d, which may be off screen.
func (t *timeline) cell(d time.Time) int {
	return int(math.Floor(d.Sub(t.start).Hours()/24)) / t.perCell
}

func (t *timeline) barLine0(label string, span, plan *vocab.Span, marks []vocab.PlacedMarker, tone string, color *vocab.Swatch, group bool, width int, sel bool) string {
	n := t.cells(width)
	axis := []rune(strings.Repeat(" ", n))
	// Each cell's style: 0 the bar's colour, 1 dim, 2+i marker i's tone.
	kind := make([]int, n)
	today := int(Now().UTC().Truncate(24*time.Hour).Sub(t.start).Hours()/24) / t.perCell
	if today >= 0 && today < n {
		axis[today] = '┊'
	}
	pa, pb, hasPlan := 0, 0, false
	if f, to, ok := spanDays(plan); ok {
		pa, pb, hasPlan = t.cell(f), t.cell(to), true
		for i := max(pa, 0); i <= pb && i < n; i++ {
			axis[i], kind[i] = '░', 1
		}
	}
	if f, to, ok := spanDays(span); ok {
		a := t.cell(f)
		b := t.cell(to)
		done := -1
		if span.Progress >= 0 {
			done = a + int(float64(b-a+1)*span.Progress) - 1
		}
		for i := max(a, 0); i <= b && i < n; i++ {
			kind[i] = 0
			switch {
			case group:
				axis[i] = '━'
			case hasPlan && (i < pa || i > pb):
				axis[i] = '▒'
			case i <= done:
				axis[i] = '█'
			default:
				axis[i] = '▓'
			}
		}
		if a < 0 && b >= 0 {
			axis[0] = '◂'
		}
		if b >= n && a < n {
			axis[n-1] = '▸'
		}
	}
	for j, m := range marks {
		d, ok := parseDay(m.Marker.At)
		if i := t.cell(d); ok && i >= 0 && i < n {
			axis[i], kind[i] = '▼', 2+j
		}
	}
	var b strings.Builder
	for i := 0; i < n; {
		k := i
		for k < n && kind[k] == kind[i] {
			k++
		}
		st := colorStyle(color, tone)
		switch {
		case kind[i] == 1:
			st = stDim
		case kind[i] >= 2:
			st = toneColor(marks[kind[i]-2].Tone).Bold(true)
		}
		b.WriteString(st.Render(string(axis[i:k])))
		i = k
	}
	s := fit(label, labelW) + " " + b.String()
	return highlight(s, sel, width)
}

// planNote is the footer text of a bar: its plan, the overrun in days,
// and its markers with their dates.
func planNote(span, plan *vocab.Span, marks []vocab.PlacedMarker) string {
	var parts []string
	f, to, _ := spanDays(span)
	if pf, pt, ok := spanDays(plan); ok {
		s := "plan " + plan.Start + " – " + plan.End
		if d := int(pf.Sub(f).Hours() / 24); d > 0 {
			s += fmt.Sprintf(", starts %d days before", d)
		}
		if d := int(to.Sub(pt).Hours() / 24); d > 0 {
			s += fmt.Sprintf(", ends %d days after", d)
		}
		parts = append(parts, s)
	}
	for _, m := range marks {
		l := one(m.Label)
		if l == "" {
			l = "marker"
		}
		if i := toneIcon(m.Marker.Tone); i != "" {
			l = i + " " + l
		}
		parts = append(parts, "▼ "+l+" "+one(m.Marker.At))
	}
	return strings.Join(parts, " · ")
}

// axis draws the month and day ruler over the chart.
func (t *timeline) axis(width int) []string {
	n := t.cells(width)
	key := fmt.Sprint(t.start, t.perCell, width)
	if key != t.axisKey {
		t.axisKey = key
		t.l.cache = map[cacheKey][]string{}
	}
	months := []rune(strings.Repeat(" ", n))
	days := []rune(strings.Repeat(" ", n))
	prev := -1
	for i := 0; i < n; i++ {
		d := t.start.AddDate(0, 0, i*t.perCell)
		if int(d.Month()) != prev {
			prev = int(d.Month())
			for j, r := range []rune(d.Format("Jan 2006")) {
				if i+j < n {
					months[i+j] = r
				}
			}
		}
		if t.perCell == 1 && d.Weekday() == time.Monday {
			days[i] = '|'
		}
	}
	zoom := fmt.Sprintf("%dd/cell · +/- · [ ]", t.perCell)
	return []string{
		fit(stDim.Render(zoom), labelW) + " " + stDim.Render(string(months)),
		strings.Repeat(" ", labelW) + " " + stDim.Render(string(days)),
	}
}

func (t *timeline) Key(k string) (bool, tea.Cmd) {
	switch k {
	case "+", "=":
		t.perCell = max(1, t.perCell/2)
	case "-":
		t.perCell = min(64, t.perCell*2)
	case "[", "left", "h":
		t.start = t.start.AddDate(0, 0, -7*t.perCell)
	case "]", "right", "l":
		t.start = t.start.AddDate(0, 0, 7*t.perCell)
	default:
		return t.listLens.Key(k)
	}
	return true, nil
}

func (t *timeline) View(width, height int, st tui.LensState) string {
	return idle(t.view(width, height, st), st.Focused)
}

func (t *timeline) view(width, height int, st tui.LensState) string {
	out := t.listLens.View(width, height-1, st)
	var foot []string
	if note := t.notes[t.l.selected()]; note != "" {
		foot = append(foot, stDim.Render(note))
	}
	if from := t.deps[t.l.selected()]; len(from) > 0 {
		var names []string
		for _, id := range from {
			if n, ok := t.names[id]; ok {
				names = append(names, n)
			}
		}
		foot = append(foot, stDim.Render("depends on: ")+strings.Join(names, ", "))
	}
	return out + "\n" + cut(strings.Join(foot, stDim.Render(" · ")), width)
}
