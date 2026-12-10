package tui

import (
	"strings"

	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// viewItem draws an item page: its parts in page order. No block is
// special by its position (vocabulary 1, Item pages).
func (m *Model) viewItem() ([]string, int) {
	var lines []string
	focus := 0
	root := m.res.Root()
	for _, c := range root.Children {
		id := nodeID(c)
		if id == m.focus {
			focus = len(lines)
		}
		if c.Block != nil {
			lines = append(lines, m.itemBlockLines(c.Block, "")...)
		} else {
			lines = append(lines, m.sectionLines(c, "", &focus, len(lines))...)
		}
	}
	return lines, focus
}

func (m *Model) sectionLines(n *page.Node, ind string, focus *int, base int) []string {
	id := nodeID(n)
	title := markupLabel(n.Markup)
	var head string
	if n.Markup.Kind == vocab.TypeGroupV1 {
		head = ind + "── " + title + countText(n.Markup, -1)
	} else {
		head = ind + "━━ " + strings.ToUpper(title) + " " + strings.Repeat("━", max(m.width-ansi.StringWidth(ind+title)-5, 0))
	}
	head = highlight(stBold.Render(head), id == m.focus, m.width)
	if hints := m.keyHints(m.markupEntries(id)); hints != "" {
		head = ansi.Truncate(head, m.width-ansi.StringWidth(hints)-2, "") + "  " + stDim.Render(hints)
	}
	lines := []string{head}
	if len(n.Children) == 0 {
		lines = append(lines, ind+stDim.Render("   (none)"))
	}
	for _, c := range n.Children {
		if nodeID(c) == m.focus {
			*focus = base + len(lines)
		}
		if c.Markup != nil {
			lines = append(lines, m.sectionLines(c, ind+"  ", focus, base+len(lines))...)
			continue
		}
		lines = append(lines, m.itemBlockLines(c.Block, ind+"  ")...)
	}
	if n.Markup.Kind != vocab.TypeGroupV1 {
		lines = append(lines, "")
	}
	return lines
}

func (m *Model) itemBlockLines(b *halyard.Block, ind string) []string {
	sel := b.ID == m.focus
	if b.Type == vocab.TypeTextV1 {
		out := []string{}
		if t := blockLabel(b); t != "" {
			out = append(out, highlight(ind+stBold.Render(t), sel, m.width))
			sel = false
		}
		for _, l := range wrap(props(b).Text, m.width-len(ind)-2) {
			out = append(out, highlight(ind+l, sel, m.width))
			sel = false
		}
		return out
	}
	line := ind + m.blockTitleLine(b)
	// A record with field actions or field problems lists its fields one
	// per line, so each shows its keys and problems.
	if m.fieldsAct(b) {
		out := append([]string{highlight(line, sel, m.width)}, m.fieldLines(b, ind+"    ")...)
		return append(out, m.textLines(b, ind)...)
	}
	var vals []string
	for _, f := range props(b).Fields {
		if f.Value != "" {
			vals = append(vals, f.Label+": "+f.Value)
		}
	}
	if len(vals) > 0 {
		line += stDim.Render("  · " + strings.Join(vals, " · "))
	}
	return append([]string{highlight(line, sel, m.width)}, m.textLines(b, ind)...)
}

// textLines is the text of block b under its title line.
func (m *Model) textLines(b *halyard.Block, ind string) []string {
	var out []string
	for _, l := range wrap(props(b).Text, m.width-len(ind)-6) {
		if l != "" {
			out = append(out, ind+"    "+stDim.Render(l))
		}
	}
	return out
}

func wrap(s string, w int) []string {
	if w < 10 {
		w = 10
	}
	var out []string
	for _, para := range strings.Split(s, "\n") {
		line := ""
		for _, word := range strings.Fields(para) {
			if line != "" && ansi.StringWidth(line)+1+ansi.StringWidth(word) > w {
				out = append(out, line)
				line = ""
			}
			if line != "" {
				line += " "
			}
			line += word
		}
		out = append(out, line)
	}
	return out
}

// fieldsAct reports whether a field of b has a field action or a problem.
func (m *Model) fieldsAct(b *halyard.Block) bool {
	for _, f := range props(b).Fields {
		if f.Field != "" && (len(m.res.FieldActions(b.ID, f.Field)) > 0 || len(m.problemsFor(b.ID, f.Field)) > 0) {
			return true
		}
	}
	return false
}
