package tui

import (
	"fmt"
	"slices"
	"strings"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

type bcol struct {
	id    string
	cards []string
}

type brow struct {
	id   string
	cols []bcol
}

// grid reads the board's tree: one row per group, or one row of lanes.
func (m *Model) grid() []brow {
	if m.res == nil {
		return nil
	}
	lanes := func(n *halyard.Node) []bcol {
		var cols []bcol
		for _, l := range n.Children {
			c := bcol{id: nodeID(l)}
			for _, b := range l.Children {
				c.cards = append(c.cards, nodeID(b))
			}
			cols = append(cols, c)
		}
		return cols
	}
	root := m.res.Root()
	if len(root.Children) > 0 && manifest.SameType(root.Children[0].Markup.Kind, vocab.TypeGroupV1) {
		var rows []brow
		for _, g := range root.Children {
			rows = append(rows, brow{id: nodeID(g), cols: lanes(g)})
		}
		return rows
	}
	return []brow{{cols: lanes(root)}}
}

func (m *Model) boardFirst() string {
	for _, r := range m.grid() {
		for _, c := range r.cols {
			if len(c.cards) > 0 {
				return c.cards[0]
			}
		}
		if len(r.cols) > 0 {
			return r.cols[0].id
		}
	}
	return ""
}

// boardPos finds the focus: row, column and card index (-1 for the lane).
func (m *Model) boardPos(g []brow) (r, c, i int) {
	for r, row := range g {
		for c, col := range row.cols {
			if col.id == m.focus {
				return r, c, -1
			}
			for i, id := range col.cards {
				if id == m.focus {
					return r, c, i
				}
			}
		}
	}
	return 0, 0, -1
}

func (m *Model) boardMove(k string) {
	g := m.grid()
	if len(g) == 0 || len(g[0].cols) == 0 {
		return
	}
	r, c, i := m.boardPos(g)
	switch k {
	case "left":
		c = max(c-1, 0)
		i = min(i, len(g[r].cols[c].cards)-1)
	case "right":
		c = min(c+1, len(g[r].cols)-1)
		i = min(i, len(g[r].cols[c].cards)-1)
	case "up":
		switch {
		case i >= 0:
			i--
		case r > 0:
			r--
			c = min(c, len(g[r].cols)-1)
			i = len(g[r].cols[c].cards) - 1
		}
	case "down":
		switch {
		case i < len(g[r].cols[c].cards)-1:
			i++
		case r < len(g)-1:
			r++
			c = min(c, len(g[r].cols)-1)
			i = -1
		}
	case "home":
		i = -1
	case "end":
		i = len(g[r].cols[c].cards) - 1
	}
	if len(g[r].cols) == 0 {
		return
	}
	col := g[r].cols[c]
	if i < 0 || len(col.cards) == 0 {
		m.focus = col.id
		return
	}
	m.focus = col.cards[i]
}

func (m *Model) isPending(id string) bool {
	return slices.ContainsFunc(m.pending, func(p inFlight) bool { return p.submit.Subject == id })
}

func (m *Model) viewBoard(h int) []string {
	g := m.grid()
	var out []string
	rowH := h
	if len(g) > 1 {
		rowH = max(h/len(g), 6)
	}
	focusRow, fc, _ := m.boardPos(g)
	for r, row := range g {
		if len(row.cols) == 0 {
			out = append(out, stBold.Render("▸ "+m.title(row.id)), stDim.Render("  (no lanes)"))
			continue
		}
		lines := m.boardRow(row, rowH, r == focusRow, fc)
		out = append(out, lines...)
	}
	return out
}

func (m *Model) boardRow(row brow, h int, focused bool, fc int) []string {
	var head []string
	if row.id != "" {
		t := "▸ " + m.title(row.id) + countText(m.markup(row.id), -1)
		hints := m.keyHints(m.markupEntries(row.id))
		head = append(head, highlight(stBold.Render(t), m.focus == row.id, len(t)+1)+"  "+stDim.Render(hints))
	}
	n := len(row.cols)
	visible := n
	cw := (m.width - (n - 1)) / n
	first := 0
	if cw < 16 {
		visible = max(m.width/17, 1)
		cw = (m.width - (visible - 1)) / visible
		if focused {
			first = min(max(fc-visible/2, 0), n-visible)
		}
	}
	slots := max((h-len(head)-3)/2, 1)
	cells := make([][]string, 0, visible)
	for c := first; c < first+visible && c < n; c++ {
		cells = append(cells, m.laneCells(row.cols[c], cw, slots))
	}
	height := 0
	for _, cl := range cells {
		height = max(height, len(cl))
	}
	lines := head
	for i := range height {
		var parts []string
		for _, cl := range cells {
			cell := strings.Repeat(" ", cw)
			if i < len(cl) {
				cell = pad(cl[i], cw)
			}
			parts = append(parts, cell)
		}
		lines = append(lines, strings.Join(parts, " "))
	}
	if first > 0 || first+visible < n {
		lines = append(lines, stDim.Render(fmt.Sprintf("  lanes %d-%d of %d", first+1, min(first+visible, n), n)))
	}
	return lines
}

func countText(mk *halyard.Markup, shown int) string {
	cnt := vocab.DecodeMarkup(mk).Count
	if cnt < 0 {
		if shown >= 0 {
			return fmt.Sprintf(" (%d)", shown)
		}
		return ""
	}
	return fmt.Sprintf(" (%d)", cnt)
}

func (m *Model) laneCells(col bcol, w, slots int) []string {
	mk := m.markup(col.id)
	title := markupLabel(mk) + countText(mk, len(col.cards))
	switch {
	case m.pick != nil && m.pick.targets[m.pick.idx] == col.id:
		title = stTarget.Render(pad("▼ "+title, w))
	case m.pick != nil && slices.Contains(m.pick.targets, col.id):
		title = stPending.Render(pad("· "+title, w))
	case m.focus == col.id:
		title = stSel.Render(pad(title, w))
	default:
		title = stBold.Render(pad(title, w))
	}
	sf, ok := surfaceOf(manifest.KindMarkup, mk.Kind, mk.Decor)
	out := []string{title, surfaceRule(sf, ok, w)}
	if len(col.cards) == 0 {
		out = append(out, stDim.Render("(empty)"))
	}
	off := 0
	for i, id := range col.cards {
		if id == m.focus && i >= slots {
			off = i - slots + 1
		}
	}
	if off > 0 {
		out = append(out, stDim.Render(fmt.Sprintf("  ↑ %d", off)))
	}
	for i := off; i < len(col.cards) && i < off+slots; i++ {
		out = append(out, m.cardLines(col.cards[i], w)...)
	}
	rest := len(col.cards) - off - slots
	if rest > 0 {
		out = append(out, stDim.Render(fmt.Sprintf("  ↓ %d", rest)))
	}
	if cnt := vocab.DecodeMarkup(mk).Count; cnt > int64(len(col.cards)) {
		out = append(out, stDim.Render(fmt.Sprintf("  +%d more", cnt-int64(len(col.cards)))))
	}
	return out
}

func (m *Model) cardLines(id string, w int) []string {
	b := m.block(id)
	bp := props(b)
	key := bp.Key
	if key == "" {
		key = id
	}
	l1 := toneDot(bp.Tone) + " " + key
	if bs := bp.Badges; len(bs) > 0 {
		l1 += stDim.Render(" " + strings.Join(bs, " "))
	}
	var fields []string
	for _, f := range bp.Fields {
		if f.Value != "" {
			fields = append(fields, f.Value)
		}
	}
	if len(fields) > 0 {
		l1 += stDim.Render(" · " + strings.Join(fields, " "))
	}
	if m.isPending(id) {
		l1 = stPending.Render("⋯ ") + l1
	}
	if len(m.problemsFor(id, "")) > 0 {
		l1 = stWarn.Render("! ") + l1
	}
	l2 := "  " + blockLabel(b)
	sel := id == m.focus
	if m.pick != nil && m.pick.block == id {
		l1 = stTarget.Render("✋ ") + l1
	}
	return []string{highlight(l1, sel, w), highlight(l2, sel, w)}
}
