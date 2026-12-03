package tui

import (
	"fmt"
	"strings"
	"time"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

const labelWidth = 34

type axis struct {
	lo    time.Time
	days  float64
	width int
}

func (a axis) x(t time.Time) int {
	return int(t.Sub(a.lo).Hours() / 24 * float64(a.width) / a.days)
}

// bar draws a span; date spans include their end day.
func (a axis) bar(s vocab.Period, full, rest rune) string {
	end := s.End
	if s.DateOnly {
		end = end.Add(24 * time.Hour)
	}
	from, to := a.x(s.Start), max(a.x(end), a.x(s.Start)+1)
	done := from + int(float64(to-from)*s.Progress)
	var sb strings.Builder
	for i := range a.width {
		switch {
		case i >= from && i < done:
			sb.WriteRune(full)
		case i >= from && i < to:
			sb.WriteRune(rest)
		default:
			sb.WriteRune(' ')
		}
	}
	return sb.String()
}

func (m *Model) timeAxis() (axis, bool) {
	var lo, hi time.Time
	grow := func(s vocab.Period) {
		end := s.End
		if s.DateOnly {
			end = end.Add(24 * time.Hour)
		}
		if lo.IsZero() || s.Start.Before(lo) {
			lo = s.Start
		}
		if end.After(hi) {
			hi = end
		}
	}
	for i := range m.view.Blocks {
		if s, ok := vocab.BlockPeriod(&m.view.Blocks[i]); ok {
			grow(s)
		}
	}
	for i := range m.view.Markup {
		if s, ok := vocab.MarkupPeriod(&m.view.Markup[i]); ok {
			grow(s)
		}
	}
	days := hi.Sub(lo).Hours() / 24
	return axis{lo: lo, days: days, width: max(m.width-labelWidth-1, 10)}, days > 0
}

func (m *Model) viewTimeline() ([]string, int) {
	ax, ok := m.timeAxis()
	if !ok {
		return m.viewList()
	}
	scale := []rune(strings.Repeat(" ", ax.width))
	step := 7 * max(1, int(10*ax.days/float64(ax.width)/7)+1)
	for d := ax.lo; d.Before(ax.lo.Add(time.Duration(ax.days*24) * time.Hour)); d = d.AddDate(0, 0, step) {
		for i, r := range d.Format("Jan 2") {
			if p := ax.x(d) + i; p < ax.width {
				scale[p] = r
			}
		}
	}
	waits := map[string]bool{}
	for _, l := range m.view.Links {
		if manifest.SameType(l.Kind, vocab.TypeDependsV1) {
			waits[l.To] = true
		}
	}
	lines := []string{stDim.Render(strings.Repeat(" ", labelWidth+1) + string(scale))}
	focus := 0
	var walk func(n *halyard.Node, depth int)
	walk = func(n *halyard.Node, depth int) {
		ind := strings.Repeat(" ", depth)
		for _, c := range n.Children {
			id := nodeID(c)
			if id == m.focus {
				focus = len(lines)
			}
			if c.Markup != nil {
				label := pad(ind+"▾ "+markupLabel(c.Markup)+countText(c.Markup, -1), labelWidth)
				line := stBold.Render(label)
				if s, ok := vocab.MarkupPeriod(c.Markup); ok {
					line += " " + stBold.Render(ax.bar(s, '━', '─'))
				}
				lines = append(lines, highlight(line, id == m.focus, m.width))
				walk(c, depth+1)
				continue
			}
			lines = append(lines, m.barLine(c.Block, ind, waits[id], ax))
		}
	}
	walk(m.res.Root(), 0)
	return append(lines, m.timelineDetail()...), focus
}

func (m *Model) barLine(b *halyard.Block, ind string, waits bool, ax axis) string {
	mark := "  "
	if waits {
		mark = "↳ "
	}
	dot := toneDot(props(b).Tone)
	if len(m.problemsFor(b.ID, "")) > 0 {
		dot = stWarn.Render("!")
	}
	line := dot + " " + pad(ind+mark+blockLabel(b), labelWidth-2)
	if s, ok := vocab.BlockPeriod(b); ok {
		rest := '▒'
		if m.isPending(b.ID) {
			rest = '⋯'
		}
		line += " " + ax.bar(s, '█', rest)
	}
	return highlight(line, b.ID == m.focus, m.width)
}

func (m *Model) timelineDetail() []string {
	b := m.block(m.focus)
	if b == nil {
		return nil
	}
	var waits, blocks []string
	for _, l := range m.view.Links {
		if m.block(l.From) == nil || m.block(l.To) == nil {
			continue
		}
		if l.To == b.ID {
			waits = append(waits, m.title(l.From))
		}
		if l.From == b.ID {
			blocks = append(blocks, m.title(l.To))
		}
	}
	s, _ := vocab.BlockPeriod(b)
	out := []string{"", stBold.Render(blockLabel(b)) + fmt.Sprintf("  %s to %s  %.0f%%",
		s.Start.Format("Jan 2"), s.End.Format("Jan 2"), s.Progress*100)}
	out = append(out, "  waits for: "+orNone(waits), "  blocks: "+orNone(blocks))
	var drags []string
	for _, a := range m.res.BlockActions(b.ID) {
		if d, ok := vocab.ActionDrag(a); ok {
			drags = append(drags, dragHint(d.Mode)+" "+a.Label)
		}
	}
	if len(drags) > 0 {
		out = append(out, "  "+stDim.Render(strings.Join(drags, "  ")))
	}
	return out
}

func dragHint(mode string) string {
	switch mode {
	case vocab.DragModeStart:
		return "[{ }]"
	case vocab.DragModeEnd:
		return "[[ ]]"
	}
	return "[< >]"
}

func orNone(xs []string) string {
	if len(xs) == 0 {
		return "none"
	}
	return strings.Join(xs, ", ")
}
