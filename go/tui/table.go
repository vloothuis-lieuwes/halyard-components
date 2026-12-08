package tui

import (
	"strings"

	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func (m *Model) columnKey(field string) string {
	for _, a := range m.view.Actions {
		if a.Scope.Level == halyard.LevelField && a.Scope.Field == field && a.Key != "" {
			return " [" + a.Key + "]"
		}
	}
	return ""
}

func (m *Model) viewTable() ([]string, int) {
	cols, _ := vocab.PageColumns(m.view)
	cw := make([]int, len(cols))
	rest := m.width - 4
	for i, c := range cols {
		cw[i] = max(len(c.Label)+len(m.columnKey(c.Field))+2, 12)
		rest -= cw[i] + 1
	}
	tw := max(rest, 16)
	cell := func(i int, s string) string {
		if cols[i].Align == "end" {
			return padLeft(s, cw[i]-1) + " "
		}
		return pad(s, cw[i])
	}
	head := "    " + pad("Title", tw)
	for i, c := range cols {
		head += " " + cell(i, c.Label+m.columnKey(c.Field))
	}
	lines := []string{stBold.Render(head), stDim.Render(strings.Repeat("─", min(ansi.StringWidth(head), m.width)))}
	focus := 0
	var walk func(n *page.Node, ind string)
	walk = func(n *page.Node, ind string) {
		for _, c := range n.Children {
			id := nodeID(c)
			if id == m.focus {
				focus = len(lines)
			}
			if c.Markup != nil {
				t := ind + "▾ " + markupLabel(c.Markup) + countText(c.Markup, -1)
				line := highlight(stBold.Render(t), id == m.focus, ansi.StringWidth(t)+1)
				if hints := m.keyHints(m.markupEntries(id)); hints != "" {
					line += "  " + stDim.Render(hints)
				}
				lines = append(lines, line)
				walk(c, ind+"  ")
				continue
			}
			b := c.Block
			vals := map[string]string{}
			for _, f := range props(b).Fields {
				vals[f.Field] = f.Value
			}
			mark := toneDot(props(b).Tone) + " "
			if m.isPending(b.ID) {
				mark = stPending.Render("⋯ ")
			}
			if len(m.problemsFor(b.ID, "")) > 0 {
				mark = stWarn.Render("! ")
			}
			line := "  " + mark + pad(ind+blockLabel(b), tw)
			for i, col := range cols {
				line += " " + cell(i, vals[col.Field])
			}
			lines = append(lines, highlight(line, id == m.focus, m.width))
		}
	}
	walk(m.res.Root(), "")
	if b := m.block(m.focus); b != nil {
		for _, p := range m.problemsFor(b.ID, "") {
			lines = append(lines, stWarn.Render("! "+problemText(p)))
		}
	}
	return lines, focus
}
