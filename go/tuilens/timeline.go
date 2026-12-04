package tuilens

import (
	"fmt"
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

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
	for i := range t.page().Blocks {
		t.names[t.page().Blocks[i].ID] = t.page().Blocks[i].Name()
	}
	for _, l := range t.page().Links {
		if manifest.SameType(l.Kind, vocab.TypeDependsV1) {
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
	var walk func(n *halyard.Node, depth int)
	walk = func(n *halyard.Node, depth int) {
		for _, c := range n.Children {
			if c.Markup != nil {
				gp, _, _ := vocab.DecodeGroupV1(c.Markup.Props)
				span := gp.Span
				if f, to, ok := spanDays(span); ok {
					grow(f, to)
				}
				m := c.Markup
				items = append(items, item{id: m.ID, selectable: true, draw: func(w int, sel, _ bool) []string {
					return []string{t.line(stBold.Render(strings.Repeat(" ", depth)+"▸ "+m.Name()), span, gp.Tone, "", true, w, sel)}
				}})
				walk(c, depth+1)
				continue
			}
			blk := c.Block
			var span *vocab.Span
			tone, key, color := "", "", ""
			if manifest.SameType(blk.Type, vocab.TypeBarV1) {
				p, _, _ := vocab.DecodeBarV1(blk.Props)
				span, tone, key, color = &p.Span, p.Tone, p.Key, p.Color
				if f, to, ok := spanDays(span); ok {
					grow(f, to)
				}
			}
			items = append(items, item{id: blk.ID, selectable: true, draw: func(w int, sel, marked bool) []string {
				label := strings.Repeat(" ", depth+1)
				if marked {
					label = strings.Repeat(" ", depth) + stMarked.Render("◆")
				}
				if key != "" {
					label += stKey.Render(one(key)) + " "
				}
				return []string{t.line(label+blk.Name(), span, tone, color, false, w, sel)}
			}})
		}
	}
	walk(t.root(), 0)
	if t.start.IsZero() || t.start.Before(t.from.AddDate(0, 0, -365)) || t.start.After(t.to) {
		t.start = t.from
	}
	return items
}

func (t *timeline) cells(width int) int { return max(10, width-labelW-3) }

// line draws a row: its label, then its span on the axis.
func (t *timeline) line(label string, span *vocab.Span, tone, color string, group bool, width int, sel bool) string {
	n := t.cells(width)
	axis := []rune(strings.Repeat(" ", n))
	today := int(time.Now().UTC().Truncate(24*time.Hour).Sub(t.start).Hours()/24) / t.perCell
	if today >= 0 && today < n {
		axis[today] = '┊'
	}
	if f, to, ok := spanDays(span); ok {
		a := int(f.Sub(t.start).Hours()/24) / t.perCell
		b := int(to.Sub(t.start).Hours()/24) / t.perCell
		done := -1
		if span.Progress >= 0 {
			done = a + int(float64(b-a+1)*span.Progress) - 1
		}
		for i := max(a, 0); i <= b && i < n; i++ {
			switch {
			case group:
				axis[i] = '━'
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
	s := fit(label, labelW) + " " + colorStyle(color, tone).Render(string(axis))
	return highlight(s, sel, width)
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
	out := t.listLens.View(width, height-1, st)
	foot := ""
	if from := t.deps[t.l.selected()]; len(from) > 0 {
		var names []string
		for _, id := range from {
			if n, ok := t.names[id]; ok {
				names = append(names, n)
			}
		}
		foot = stDim.Render("depends on: ") + cut(strings.Join(names, ", "), width-12)
	}
	return out + "\n" + foot
}
